import { raster } from "./sandpile-raster.ts";
import type { Surface } from "./sandpile-wrapped.ts";

// Column and row are fractions of the unrolled board. In particular, on
// the Möbius strip (1,v) meets (0,1-v), just as it does in the simulation.
export function point(surface: Surface, u: number, v: number) {
  if (surface === "plane") return [2 * u - 1, 2 * v - 1, 0];
  const angle = (u - .5) * 2 * Math.PI;
  let radius = 1, z = 1.55 * (.5 - v);
  if (surface === "torus") {
    const around = (v - .5) * 2 * Math.PI;
    radius += .44 * Math.cos(around);
    z = -.44 * Math.sin(around);
  } else if (surface === "mobius") {
    const width = 1.15 * (v - .5);
    radius += width * Math.cos(u * Math.PI);
    z = -width * Math.sin(u * Math.PI);
  }
  return [radius * Math.sin(angle), radius * Math.cos(angle), z];
}

type Board = { surface: Surface; mask: Uint8Array };

// Each directed side is a place where one grain can leave the graph.
// At a joined edge, check the site on the other side before marking a rim.
export function drainEdges({ surface, mask }: Board) {
  const n = Math.sqrt(mask.length), stride = n + 1;
  const edges: [number, number][] = [];
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const x = i % n, y = Math.floor(i / n);
    const a = y * stride + x, b = a + 1, c = b + stride, d = a + stride;
    const row = surface === "mobius" ? n - 1 - y : y;
    const wraps = surface !== "plane";
    if (!(y ? mask[i - n] : surface === "torus" && mask[mask.length - n + x])) edges.push([a, b]);
    if (!(x < n - 1 ? mask[i + 1] : wraps && mask[row * n])) edges.push([b, c]);
    if (!(y < n - 1 ? mask[i + n] : surface === "torus" && mask[x])) edges.push([c, d]);
    if (!(x ? mask[i - 1] : wraps && mask[row * n + n - 1])) edges.push([d, a]);
  }
  return edges;
}

function unit(x: number, y: number, z: number) {
  const length = Math.sqrt(x*x + y*y + z*z) || 1;
  return [x / length, y / length, z / length];
}

function cross(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  return unit(ay*bz - az*by, az*bx - ax*bz, ax*by - ay*bx);
}

// Keep the exact lattice in the flat view. In 3D the surface has a smooth
// glaze and a rounded gold rim following each chain of exposed cell edges.
function mesh(board: Board) {
  const { surface, mask } = board;
  const n = Math.sqrt(mask.length), stride = n + 1;
  const edges = drainEdges(board);
  const vertices: number[] = [], indices: number[] = [];
  const pointCount = stride * stride;
  const prev = new Int32Array(pointCount).fill(-1), next = prev.slice();
  for (const [a, b] of edges) { next[a] = b; prev[b] = a; }

  function quad(a: number, b: number, c: number, d: number) {
    indices.push(a, b, c, a, c, d);
  }
  // Low-pass the boundary alone so lattice steps don't shimmer as the
  // model turns. Keep seam endpoints and single-square holes fixed.
  const pins = new Set<number>();
  const path = new Set(edges.flat());
  const x = new Float32Array(pointCount), y = x.slice();
  for (const j of path) {
    if (prev[j] !== -1 && next[j] !== -1 && prev[prev[j]] === next[next[j]]) pins.add(j);
    x[j] = j % stride;
    y[j] = Math.floor(j / stride);
  }
  for (let pass = 0; pass < 6; pass++) {
    const X = x.slice(), Y = y.slice();
    for (const j of path) {
      const a = prev[j], b = next[j];
      if (a === -1 || b === -1 || pins.has(j)) continue;
      x[j] = .25 * (X[a] + 2*X[j] + X[b]);
      y[j] = .25 * (Y[a] + 2*Y[j] + Y[b]);
    }
  }
  for (let j = 0; j < pointCount; j++) {
    const u = (path.has(j) ? x[j] : j % stride) / n;
    const v = (path.has(j) ? y[j] : Math.floor(j / stride)) / n;
    const [X,Y,Z] = point(surface, u, v);
    let normal = [0,0,1];
    if (surface !== "plane") {
      const [s,t,h] = point(surface, u + .00001, v);
      const [p,q,r] = point(surface, u, v + .00001);
      normal = cross(s-X,t-Y,h-Z,p-X,q-Y,r-Z);
    }
    vertices.push(X,Y,Z, ...normal, 0);
  }
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    const a = i + Math.floor(i / n);
    quad(a, a + 1, a + stride + 1, a + stride);
  }

  const rim = new Int32Array(pointCount);
  const steps = 8;
  for (const j of path) {
    const a = (prev[j] === -1 ? j : prev[j]) * 7;
    const b = (next[j] === -1 ? j : next[j]) * 7;
    const [x,y,z,nx,ny,nz] = vertices.slice(j * 7, j * 7 + 6);
    const [dx,dy,dz] = cross(vertices[b]-vertices[a], vertices[b+1]-vertices[a+1],
      vertices[b+2]-vertices[a+2], nx,ny,nz);
    rim[j] = vertices.length / 7;
    const radius = surface === "plane" ? .014 : .019;
    // Keep the lip of a pinhole on the surrounding board, or the
    // highlighting itself would hide the opening.
    const offset = pins.has(j) ? .022 : 0;
    for (let k = 0; k < steps; k++) {
      const angle = Math.PI * 2 * k / steps;
      const along = Math.cos(angle), up = Math.sin(angle);
      const sx = dx*along + nx*up, sy = dy*along + ny*up, sz = dz*along + nz*up;
      vertices.push(x + radius*sx - offset*dx, y + radius*sy - offset*dy, z + radius*sz, sx,sy,sz, 1);
    }
    if (surface === "plane") vertices.push(x,y,z,dx,dy,dz,2, x,y,z-.071,dx,dy,dz,2);
  }
  for (const [a,b] of edges) {
    const i = rim[a], j = rim[b];
    for (let k = 0; k < steps; k++) {
      const k1 = (k + 1) % steps;
      quad(i+k, j+k, j+k1, i+k1);
    }
    if (surface === "plane") quad(i+steps, j+steps, j+steps+1, i+steps+1);
  }
  return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
}

// Light at the vertices and interpolate across each face. On a Möbius
// strip the shading has to agree even as the normal flips at the seam.
export function surfacePainter(canvas: HTMLCanvasElement, board: Board) {
  const { surface } = board;
  const { vertices: v, indices } = mesh(board);
  const p = new Float32Array(v.length / 7 * 6);
  const paint = raster(canvas);
  const { width, height } = canvas;
  const span = { plane: 2.89, torus: 3.13, cylinder: 2.52, mobius: 3.21 }[surface];
  const scale = Math.min(width / span, height / (surface === "plane" ? 2.11 : 2.55));

  return (yaw: number, tilt: number) => {
    const sin = Math.sin(tilt), cos = Math.cos(tilt);
    const ca = Math.cos(yaw), sa = Math.sin(yaw);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let i = 0, j = 0; i < v.length; i += 7, j += 6) {
      const x = v[i], y = v[i+1], z = v[i+2];
      const forward = y*ca - x*sa;
      const u = x*ca + y*sa, down = forward*sin - z*cos;
      p[j] = width/2 + scale * u;
      p[j+1] = height/2 + scale * down;
      p[j+2] = scale * (forward*cos + z*sin);
      if (surface === "mobius") {
        left = Math.min(left, p[j]); right = Math.max(right, p[j]);
        top = Math.min(top, p[j+1]); bottom = Math.max(bottom, p[j+1]);
      }
      const side = v[i+4]*ca - v[i+3]*sa;
      let nx = v[i+3]*ca + v[i+4]*sa, ny = side*sin - v[i+5]*cos, nz = side*cos + v[i+5]*sin;
      const gold = v[i+6] === 1;
      const back = nz < 0 && surface !== "mobius" && !gold;
      if (!gold && nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const key = Math.max(0, -.47*nx - .73*ny + .49*nz);
      const shine = Math.max(0, -.27*nx - .42*ny + .865*nz);
      const spec = shine**2 * shine**2;
      if (gold) {
        const glow = spec**4 * 119;
        p[j+3] = 198 + 72*key + glow;
        p[j+4] = 106 + 92*key + glow;
        p[j+5] = 24 + 43*key + glow;
      } else {
        const falloff = back ? .46 : v[i+6] === 2 ? .68 : 1;
        const light = (.38 + .62*key - .073*(u+down)) * falloff;
        const gloss = (spec * 10 + spec**4 * 66 + 28 * (1-nz)**4) * falloff;
        p[j+3] = 5 + 43*light + gloss;
        p[j+4] = 17 + 126*light + gloss;
        p[j+5] = 38 + 133*light + gloss;
      }
    }
    if (surface === "mobius") {
      for (let i = 0; i < p.length; i += 6) {
        p[i] += (width - left - right) / 2;
        p[i+1] += (height - top - bottom) / 2;
      }
    }
    paint(p, indices);
  };
}

export function surfaceView(canvas: HTMLCanvasElement, board: Board) {
  const draw = surfacePainter(canvas, board);
  const { surface } = board;
  const [startAngle, endAngle, startTilt, endTilt] = {
    plane: [-.47, -.25, .5, .81], cylinder: [-.62, .32, .24, .5],
    mobius: [1.48, .48, .43, .64], torus: [-.74, .32, .42, .73],
  }[surface];
  let yaw = endAngle, tilt = endTilt;
  let frame = 0, lastX = 0, lastY = 0;
  const start = performance.now();
  function turn(now: number) {
    const t = Math.max(0, Math.min(1, (now - start) / 2450));
    const progress = t*t*(3-2*t);
    yaw = startAngle + (endAngle - startAngle) * progress;
    tilt = startTilt + (endTilt - startTilt) * progress;
    draw(yaw, tilt);
    if (t < 1) frame = requestAnimationFrame(turn);
  }
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) draw(yaw, tilt);
  else turn(start);
  function rotate(horizontal: number, vertical: number) {
    yaw += horizontal;
    tilt = Math.max(surface === "plane" ? .18 : -1.5, Math.min(1.5, tilt + vertical));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => draw(yaw, tilt));
  }
  canvas.onkeydown = event => {
    if (!event.key.startsWith("Arrow")) return;
    event.preventDefault();
    event.stopPropagation();
    rotate(event.key === "ArrowLeft" ? -.18 : event.key === "ArrowRight" ? .18 : 0,
      event.key === "ArrowUp" ? .14 : event.key === "ArrowDown" ? -.14 : 0);
  };
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    cancelAnimationFrame(frame);
    canvas.setPointerCapture(event.pointerId);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  canvas.onpointermove = event => {
    if (!canvas.hasPointerCapture(event.pointerId)) return;
    rotate((event.clientX - lastX) * 5 / canvas.clientWidth, (lastY - event.clientY) * 3 / canvas.clientHeight);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  return () => {
    cancelAnimationFrame(frame);
    canvas.onkeydown = canvas.onpointerdown = canvas.onpointermove = null;
  };
}
