// Board coordinates run along the two circles. First close the top and
// bottom into a tube, then bend the tube until its two open ends meet.
const tau = Math.PI * 2;
export function ease(t: number) {
  t = Math.max(0, Math.min(t, 1));
  return t * t * (3 - 2 * t);
}

export function sheet(wrap: number, yaw: number, tilt: number) {
  const tube = ease(wrap / .47);
  const ring = ease((wrap - .52) / .48);
  const arc = tau * ring;
  const length = 2.9 + (tau - 2.9) * ring;
  const radius = arc ? length / arc : 0;
  const pitch = tilt * ease((wrap - .15) / .85);
  const ct = Math.cos(pitch), st = Math.sin(pitch);
  // Look slightly into the open end as the cylinder straightens.
  const side = .5 * tube * (1 - ring);
  const cs = Math.cos(side), ss = Math.sin(side);
  return (u: number, v: number) => {
    const a = (u - .5) * arc + yaw * ring;
    const b = (v - .5) * tau * tube;
    const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    const y = tube ? (2.9 / tau) * sb / tube : 2.9 * (v - .5);
    const h = tube ? .46 * ((cb - 1) / tube + tube) : 0;
    const px = arc ? (radius + h) * sa : length * (u - .5);
    const pz = arc ? radius * (ca - 1) + ca * h + ring : h;
    const x = cs * px + ss * pz, z = cs * pz - ss * px;
    const front = (cs * ca - ss * sa) * cb;
    const ny = ct * sb - st * front;
    const nz = st * sb + ct * front;
    const sun = -.44 * (cs * sa + ss * ca) * cb - .56 * ny + .7 * nz;
    // Illuminate both faces while the sheet is open.
    const shade = 1 + tube * (.32 * Math.max(0, sun * Math.sign(nz)) - .34 + .06 * Math.abs(nz));
    return [x, ct * y - st * z, st * y + ct * z, Math.min(1, shade), u, v];
  };
}

// Rasterize a fixed-size mesh with a depth buffer, independent of board size.
type Vertex = number[];
export type SurfaceOverlay = (ctx: CanvasRenderingContext2D,
  project: (x: number, y: number) => [number, number]) => void;

// Leave room for the outer rim as the ring opens and for the near end
// of the tube as it flattens. Both motions finish at zero camera speed.
export function span(wrap: number) {
  const tube = Math.sin(Math.PI * ease(wrap / .47));
  const bend = Math.sin(Math.PI * ease((wrap - .50) / .48));
  return 2.9 + .13 * ease(wrap / .16) + .35 * tube + 1.43 * bend;
}

export function surfaceRenderer(canvas: HTMLCanvasElement, n: number) {
  const ctx = canvas.getContext("2d")!;
  const cols = 96, rows = 48;
  let width = 0;
  let image: ImageData;
  let depth: Float32Array;
  let ink: Uint8ClampedArray;
  let prior: Uint8ClampedArray;
  let blend = 1, grid = 0;
  function triangle(a: Vertex, b: Vertex, c: Vertex) {
    const ax = a[0], ay = a[1];
    const bx = b[0] - ax, by = b[1] - ay, cx = c[0] - ax, cy = c[1] - ay;
    const area = bx * cy - cx * by;
    if (Math.abs(area) < 1e-7) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, b[0], c[0])));
    const x1 = Math.min(width - 1, Math.floor(Math.max(ax, b[0], c[0])));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, b[1], c[1])));
    const y1 = Math.min(width - 1, Math.floor(Math.max(ay, b[1], c[1])));
    const data = image.data;
    for (let y = y0; y <= y1; y++) {
      let p = y * width + x0;
      for (let x = x0; x <= x1; x++, p++) {
        const j = ((x - ax) * cy - (y - ay) * cx) / area;
        const k = ((y - ay) * bx - (x - ax) * by) / area;
        const i = 1 - j - k;
        if (i < -1e-6 || j < -1e-6 || k < -1e-6) continue;
        const z = i * a[2] + j * b[2] + k * c[2];
        if (depth[p] >= z) continue;
        depth[p] = z;
        let light = i * a[3] + j * b[3] + k * c[3];
        const u = n * (i * a[4] + j * b[4] + k * c[4]);
        const v = n * (i * a[5] + j * b[5] + k * c[5]);
        const src = (Math.min(n - 1, v | 0) * n + Math.min(n - 1, u | 0)) * 4;
        if (grid) {
          const edge = Math.min(Math.abs(u - Math.round(u)), Math.abs(v - Math.round(v)));
          light *= 1 - grid * Math.max(0, 1 - edge * 28);
        }
        for (let channel = 0; channel < 3; channel++) {
          const q = src + channel;
          data[4 * p + channel] = (ink[q] * blend + prior[q] * (1 - blend)) * light;
        }
        data[4*p+3] = 255;
      }
    }
  }

  return (pixels: Uint8ClampedArray, previous: Uint8ClampedArray, mix: number,
          wrap: number, yaw: number, tilt: number, zoom: number, overlay?: SurfaceOverlay) => {
    ink = pixels;
    prior = previous;
    blend = mix;
    grid = .27 * ease((zoom - 1) / 1.2);
    const target = Math.min(560, Math.ceil(canvas.clientWidth * 1.5));
    if (!target) return;
    if (width !== target || canvas.width !== target) {
      canvas.width = canvas.height = width = target;
      image = ctx.createImageData(width, width);
      depth = new Float32Array(width * width);
    }
    depth.fill(-Infinity);
    image.data.fill(0);
    const point = sheet(wrap, yaw, tilt);
    const vertices: Vertex[] = [];
    // Start close to the single marked square at the front of the torus.
    // Pull back as the pattern spreads. The framing follows the camera
    // path, independently of how many squares happen to be marked.
    const center = point(.5,.5);
    const follow = ease((zoom - 1) / 1.1);
    const mid = (width - 1) / 2;
    const scale = width * zoom / span(wrap);
    const sx = scale / (1 + 2.15 * follow);
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const p = point(i / cols, j / rows);
        p[0] = mid + sx * (p[0] - follow * center[0]);
        p[1] = mid + scale * (p[1] - follow * center[1]);
        vertices.push(p);
      }
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const a = y * (cols + 1) + x, b = a + cols + 1;
        triangle(vertices[a], vertices[b], vertices[a + 1]);
        triangle(vertices[b + 1], vertices[b], vertices[a + 1]);
      }
    }
    ctx.putImageData(image, 0, 0);
    // The close-up stamp uses the same curved surface and camera as the ink.
    overlay?.(ctx, (x, y) => {
      const p = point(.5 + x / n, .5 + y / n);
      return [mid + sx * (p[0] - follow * center[0]), mid + scale * (p[1] - follow * center[1])];
    });
  };
}
