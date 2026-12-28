// Depth rasterizer for the gallery. Both sides of a face can be visible,
// particularly on a Möbius strip. Greater screen-space depth wins.
export function raster(canvas: HTMLCanvasElement): (vertices: Float32Array, indices: Uint32Array) => void {
  const ctx = canvas.getContext("2d")!;
  let image: ImageData;
  let depth: Float32Array;

  return (p, indices) => {
    const { width, height } = canvas;
    if (!width || !height) return;
    if (!image || image.width !== width || image.height !== height) {
      image = ctx.createImageData(width, height);
      depth = new Float32Array(width * height);
    }
    const pixels = image.data;
    pixels.fill(0);
    depth.fill(-Infinity);

    // Sort by y so that each scanline crosses the long edge AC and either
    // AB or BC. Visit only covered pixels, including on nearly edge-on faces.
    for (let t = 0; t < indices.length; t += 3) {
      let a = 6 * indices[t], b = 6 * indices[t + 1], c = 6 * indices[t + 2];
      if (p[b + 1] < p[a + 1]) [a, b] = [b, a];
      if (p[c + 1] < p[b + 1]) [b, c] = [c, b];
      if (p[b + 1] < p[a + 1]) [a, b] = [b, a];

      // Offset by half a pixel to sample at pixel centers. Half-open spans
      // assign a shared edge to exactly one of its two triangles.
      const ax = p[a] - .5, ay = p[a + 1] - .5;
      const bx = p[b] - .5, by = p[b + 1] - .5;
      const cx = p[c] - .5, cy = p[c + 1] - .5;
      const y0 = Math.max(0, Math.ceil(ay)), y1 = Math.min(height, Math.ceil(cy));
      if (y0 >= y1) continue;
      const dx = bx - ax, dy = by - ay, ex = cx - ax, ey = cy - ay;
      const det = dx * ey - dy * ex;
      if (!det) continue;
      const ac = ex / ey, ab = dy ? dx / dy : 0, bc = cy > by ? (cx - bx) / (cy - by) : 0;

      // Barycentric weights at A + u(B - A) + v(C - A) vary linearly
      // along each span. Compute their horizontal increments just once.
      const du = ey / det, dv = -dy / det;
      const z = p[a + 2], r = p[a + 3], g = p[a + 4], blue = p[a + 5];
      const uz = p[b + 2] - z, ur = p[b + 3] - r, ug = p[b + 4] - g, ub = p[b + 5] - blue;
      const vz = p[c + 2] - z, vr = p[c + 3] - r, vg = p[c + 4] - g, vb = p[c + 5] - blue;
      for (let y = y0; y < y1; y++) {
        const longX = ax + (y - ay) * ac;
        const shortX = y < by ? ax + (y - ay) * ab : bx + (y - by) * bc;
        const x0 = Math.max(0, Math.ceil(Math.min(longX, shortX)));
        const x1 = Math.min(width, Math.ceil(Math.max(longX, shortX)));
        let u = (x0 - longX) * du;
        let v = (y - ay) / ey + (x0 - longX) * dv;
        const end = y * width + x1;
        for (let i = y * width + x0; i < end; i++, u += du, v += dv) {
          const value = z + uz * u + vz * v;
          if (value <= depth[i]) continue;
          depth[i] = value;
          pixels[i * 4] = r + ur * u + vr * v;
          pixels[i * 4 + 1] = g + ug * u + vg * v;
          pixels[i * 4 + 2] = blue + ub * u + vb * v;
          pixels[i * 4 + 3] = 255;
        }
      }
    }
    ctx.putImageData(image, 0, 0);
  };
}
