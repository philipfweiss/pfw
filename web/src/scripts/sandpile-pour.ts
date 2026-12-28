export type PourFrame = { cells: Uint32Array, topplings: number };

// A centered deposit on an odd square has eightfold symmetry. Keep one
// triangle, 0 ≤ x ≤ y ≤ radius, with coordinates relative to the center.
export function recordPour(size: number, grains: number): PourFrame[];
export function recordPour<T>(size: number, grains: number, pack: (frame: PourFrame) => T): T[];
export function recordPour(size: number, grains: number, pack: (frame: PourFrame) => unknown = frame => frame) {
  if (!Number.isInteger(size) || size < 1 || size > 255 || size % 2 === 0) {
    throw new RangeError("Choose an odd square size between 1 and 255.");
  }
  if (!Number.isInteger(grains) || grains < 0 || grains > 1_000_000) {
    throw new RangeError("Choose a whole number of grains up to 1,000,000.");
  }
  const radius = (size - 1) / 2;
  const stride = radius + 3;
  const center = stride + 1;
  const initial = new Uint32Array(stride ** 2);
  initial[center] = grains;
  let topples = new Uint32Array(initial.length);
  let next = new Uint32Array(initial.length);

  let frontier = 0;
  function advance(wave: number) {
    // For the first twelve rounds, each unstable site topples once.
    // Then double the allowance each round until every legal topple fits.
    const limit = 2 ** Math.max(0, Math.min(20, wave - 12));
    let changed = 0;
    for (let y = 0; y <= frontier; y++) {
      const row = center + y * stride;
      for (let i = row; i <= row + y; i++) {
        // Four times the cumulative topplings is the number sent out so far.
        // Read only the previous round so all sites topple in parallel.
        const incoming = topples[i - 1] + topples[i + 1] + topples[i - stride] + topples[i + stride];
        const legal = (initial[i] + incoming) >>> 2;
        next[i] = wave < 32 ? Math.min(legal, topples[i] + limit) : legal;
        changed |= next[i] ^ topples[i];
      }
    }
    if (!changed) return false;
    // A new row can receive grains only after the preceding row topples.
    if (frontier < radius) {
      const start = center + frontier * stride;
      for (let i = start; i <= start + frontier; i++) {
        if (next[i]) { frontier++; break; }
      }
    }
    const previous = topples;
    topples = next;
    next = previous;

    // Reflect across the vertical axis and diagonal. The bottom halo
    // remains zero because the outer edge drains into the sink.
    topples[center - stride] = topples[center + stride];
    for (let y = 0; y <= radius; y++) {
      const row = center + y * stride;
      topples[row - 1] = y ? topples[row + 1] : topples[row + stride];
      topples[row + y + 1] = topples[row + y + stride];
    }
    return true;
  }

  // The fixed opening pour takes exactly 20,545 waves. Reuse that measured
  // duration, checking both ends of the stopping condition during replay.
  // For other inputs, measure the duration first to bound frame storage.
  let duration = 20_545;
  if (size !== 255 || grains !== 100_000) {
    duration = 0;
    while (advance(duration + 1)) duration++;
    frontier = 0;
    topples.fill(0);
    next.fill(0);
  }
  const index = new Uint32Array(size * size);
  for (let i = 0; i < index.length; i++) {
    const x = Math.abs(i % size - radius);
    const y = Math.abs(Math.floor(i / size) - radius);
    index[i] = center + Math.max(x, y) * stride + Math.min(x, y);
  }

  const frames: unknown[] = [];
  const steps = Math.min(256, duration);
  let wave = 0;
  for (let k = 0; k <= steps; k++) {
    // Leave the opening intact. Space the remaining waves more widely
    // in the middle of the avalanche, easing off as the last sites settle.
    const t = k <= 24 ? 0 : (k - 24) / (steps - 24);
    const target = k + Math.round((duration - steps) * t ** 3 * (4 - 3 * t));
    while (wave < target) {
      if (!advance(++wave)) throw new Error("The pile settled before the recorded duration.");
    }
    const cells = new Uint32Array(index.length);
    let topplings = 0;
    for (let p = 0; p < cells.length; p++) {
      const i = index[p];
      topplings += topples[i];
      cells[p] = initial[i] - 4 * topples[i]
        + topples[i - 1] + topples[i + 1] + topples[i - stride] + topples[i + stride];
    }
    frames.push(pack({ cells, topplings }));
  }
  if (advance(wave + 1)) throw new Error("The pile is still active after the recorded duration.");
  return frames;
}
