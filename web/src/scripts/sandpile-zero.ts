// Reflection and transposition generate all eight symmetries of the square.
function hasSquareSymmetry(size: number, values: Uint8Array | Uint32Array) {
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = values[y * size + x];
      if (value !== values[y * size + size - 1 - x] || value !== values[x * size + y]) return false;
    }
  }
  return true;
}

// The recurrent identity is stabilize(2m - stabilize(2m)), where the maximal
// stable pile m has three grains at each playable site. Missing sites drain.
export function sandpileZero(size: number, mask: Uint8Array): Uint8Array {
  const six = mask.map(cell => cell ? 6 : 0);
  const first = stabilize(size, mask, six);
  return stabilize(size, mask, six.map((height, i) => height - first[i]));
}

// For animation frames, start with at most six per site so intermediate heights
// fit in a byte. Use larger counters for settling large hand-drawn piles.
export function stabilize(
  size: number,
  mask: Uint8Array,
  initial: Uint8Array | Uint32Array,
  onFrame?: (cells: Uint8Array, topplings: number) => void,
  odometer?: Uint32Array | Float64Array,
): Uint8Array {
  if (!Number.isInteger(size) || size < 1 || size > 255 || mask.length !== size * size || initial.length !== mask.length) {
    throw new RangeError("Expected a square board with side length 1 to 255.");
  }
  const symmetric = hasSquareSymmetry(size, mask) && hasSquareSymmetry(size, initial);
  const width = symmetric ? Math.ceil(size / 2) : size;
  const stride = width + 2;
  const heights = new Uint32Array(stride * stride);
  // A narrow path keeps the hot loop entirely in integer arithmetic.
  // Even if a grain returns at every opportunity, the probability of
  // hitting the edge before returning is at least 1 / (4 * size):
  // step toward the nearest edge, then use gambler's ruin on that axis.
  const wide = initial instanceof Uint32Array && initial.reduce((a, b) => a + b, 0) > 1_000_000;
  const topples = wide ? new Float64Array(heights.length) : new Int32Array(heights.length);

  // For a symmetric pile and mask, total topplings share those symmetries.
  // Store just the triangle x ≤ y in the upper left quadrant, plus a halo.
  function index(x: number, y: number) {
    if (symmetric) {
      x = Math.min(x, size - 1 - x);
      y = Math.min(y, size - 1 - y);
      if (x > y) [x, y] = [y, x];
    }
    return (y + 1) * stride + x + 1;
  }

  const runs: number[] = []; // consecutive playable sites, [start, end) per pair
  const mirrors: number[] = []; // halo cells and their reflected sources
  for (let y = 0; y < width; y++) {
    const row = (y + 1) * stride + 1;
    const length = symmetric ? y + 1 : width;
    for (let x = 0; x < length;) {
      if (!mask[y * size + x]) {
        x++;
        continue;
      }
      runs.push(row + x);
      while (x < length && mask[y * size + x]) {
        heights[row + x] = initial[y * size + x];
        x++;
      }
      runs.push(row + x);
    }
    if (symmetric) {
      mirrors.push(row + length, index(length, y));
      mirrors.push((width + 1) * stride + y + 1, index(y, width));
    }
  }

  // Unfold the same coordinates for every frame of an animation.
  const indices = onFrame ? Uint32Array.from(mask, (_, i) => index(i % size, Math.floor(i / size))) : undefined;
  function snapshot(final = false) {
    const cells = new Uint8Array(mask.length);
    let total = 0;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!mask[y * size + x]) continue;
        const i = indices ? indices[y * size + x] : index(x, y);
        if (final && odometer) odometer[y * size + x] = topples[i];
        total += topples[i];
        cells[y * size + x] = heights[i] - 4 * topples[i]
          + topples[i - 1] + topples[i + 1] + topples[i - stride] + topples[i + stride];
      }
    }
    return { cells, total };
  }

  let lastFrame = -1;
  let frames = 0;
  let sweep = 0;
  let activity = 0;
  for (;;) {
    for (let k = 0; k < mirrors.length; k += 2) {
      topples[mirrors[k]] = topples[mirrors[k + 1]];
    }
    // Show the first 36 sweeps individually, then widen the spacing as the
    // avalanche grows. Sample more often again as the last few sites topple.
    // Reserve two of 300 slots for the worker's initial sum and final result.
    if (onFrame && sweep && frames < 298 && sweep - lastFrame >= Math.min(sweep / 36, activity / 6)) {
      const { cells, total } = snapshot();
      onFrame(cells, total);
      lastFrame = sweep;
      frames++;
    }

    // Each sweep accounts for all legal topplings made possible by the
    // neighbors so far. Starting at zero gives the least fixed point.
    // On a folded grid this counts topplings in the stored triangle only.
    // Full-board counts are measured by snapshot().
    activity = 0;
    for (let k = 0; k < runs.length; k += 2) {
      const end = runs[k + 1];
      let left = 0; // runs begin immediately after a sink
      if (wide) {
        for (let i = runs[k]; i < end; i++) {
          left = Math.floor((heights[i] + left + topples[i + 1] + topples[i - stride] + topples[i + stride]) / 4);
          activity += left - topples[i];
          topples[i] = left;
        }
      } else {
        for (let i = runs[k]; i < end; i++) {
          left = (heights[i] + left + topples[i + 1] + topples[i - stride] + topples[i + stride]) >> 2;
          activity += left - topples[i];
          topples[i] = left;
        }
      }
    }
    if (!activity) break;
    sweep++;
  }
  const { cells, total } = snapshot(true);
  if (onFrame && lastFrame !== sweep) onFrame(cells.slice(), total);
  return cells;
}
