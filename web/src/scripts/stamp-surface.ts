// Board coordinates run along the two circles. First close the top and
// bottom into a tube, then bend the tube until its two open ends meet.
const tau = Math.PI * 2;
function ease(t: number) {
  t = Math.max(0, Math.min(t, 1));
  return t * t * (3 - 2 * t);
}

export function sheet(wrap: number, yaw: number, tilt: number) {
  const tube = ease(wrap / .47);
  const ring = ease((wrap - .46) / .54);
  const arc = tau * ring;
  const length = 2.9 + (tau - 2.9) * ring;
  const radius = arc ? length / arc : 0;
  const pitch = tilt * ease((wrap - .15) / .85);
  const ct = Math.cos(pitch), st = Math.sin(pitch);
  return (u: number, v: number) => {
    const a = (u - .5) * arc + yaw * ring;
    const b = (v - .5) * tau * tube;
    const sa = Math.sin(a), ca = Math.cos(a), sb = Math.sin(b), cb = Math.cos(b);
    const y = tube ? .46 * sb / tube : 2.9 * (v - .5);
    const h = tube ? .46 * ((cb - 1) / tube + tube) : 0;
    const x = arc ? (radius + h) * sa : length * (u - .5);
    const z = arc ? radius * (ca - 1) + ca * h + ring : h;
    const ny = ct * sb - st * ca * cb;
    const nz = st * sb + ct * ca * cb;
    const sun = -.44 * sa * cb - .56 * ny + .7 * nz;
    // Illuminate both faces while the sheet is open.
    const shade = 1 + tube * (.32 * Math.max(0, sun * Math.sign(nz)) - .34 + .06 * Math.abs(nz));
    return [x, ct * y - st * z, st * y + ct * z, Math.min(1, shade), u, v];
  };
}

// Rasterize a fixed-size mesh with a depth buffer. Even a 1023² board
// needs only one texture, and this also works without a GPU context.
type Vertex = number[];
export function surfaceRenderer(canvas: HTMLCanvasElement, pixels: ImageData) {
  const ctx = canvas.getContext("2d")!;
  const n = pixels.width;
  const cols = 96, rows = 48;
  let width = 0;
  let image: ImageData;
  let depth: Float32Array;
  const ink = pixels.data;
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
        const light = i * a[3] + j * b[3] + k * c[3];
        const u = Math.min(n - 1, n * (i * a[4] + j * b[4] + k * c[4]) | 0);
        const v = Math.min(n - 1, n * (i * a[5] + j * b[5] + k * c[5]) | 0);
        const src = (v * n + u) * 4;
        data[4*p] = ink[src] * light;
        data[4*p+1] = ink[src+1] * light;
        data[4*p+2] = ink[src+2] * light;
        data[4*p+3] = 255;
      }
    }
  }

  return (wrap: number, yaw: number, tilt: number, moving: boolean) => {
    const target = Math.min(moving ? 420 : 1280, Math.ceil(canvas.clientWidth * (moving ? 1.15 : 2.6)));
    if (!target) return;
    if (width !== target) {
      canvas.width = canvas.height = width = target;
      image = ctx.createImageData(width, width);
      depth = new Float32Array(width * width);
    }
    depth.fill(-Infinity);
    image.data.fill(0);
    const point = sheet(wrap, yaw, tilt);
    const vertices: Vertex[] = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const p = point(i / cols, j / rows);
        minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]);
        minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]);
        vertices.push(p);
      }
    }
    const scale = width * .96 / Math.max(maxX - minX, maxY - minY);
    for (const p of vertices) {
      p[0] = (width - 1) / 2 + scale * (p[0] - (minX + maxX) / 2);
      p[1] = (width - 1) / 2 + scale * (p[1] - (minY + maxY) / 2);
    }
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const a = y * (cols + 1) + x, b = a + cols + 1;
        triangle(vertices[a], vertices[b], vertices[a + 1]);
        triangle(vertices[b + 1], vertices[b], vertices[a + 1]);
      }
    }
    ctx.putImageData(image, 0, 0);
  };
}
