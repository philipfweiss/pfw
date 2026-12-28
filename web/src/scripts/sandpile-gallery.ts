import { Sandpile } from "./sandpile-graph.ts";
import { surfaceGraph, settleSurface, type Surface } from "./sandpile-wrapped.ts";

export type GalleryFrame = { cells: Uint32Array, topplings: number, round: number };

export function recordRecipe(size: number, mask: Uint8Array, initial: Uint32Array, surface: Surface = "plane"): GalleryFrame[] {
  const pile = new Sandpile(surfaceGraph(size, mask, surface), initial);
  const frames: GalleryFrame[] = [];
  let round = 0;
  function snapshot() {
    frames.push({ cells: pile.cells.slice(), topplings: pile.topplings, round });
  }
  snapshot();
  if (pile.stable) return frames;

  // Toppling counts are independent of order. Measure the total with the
  // fast solver, then replay in parallel so every symmetry survives.
  const odometer = new Float64Array(mask.length);
  settleSurface(size, mask, initial, surface, odometer);
  const total = odometer.reduce((a, b) => a + b, 0);
  const steps = 220;
  let sample = 1;
  function due() {
    // Smaller gaps at the beginning and end show the first and last waves.
    const t = sample / steps;
    return pile.topplings >= total * t * t * (3 - 2 * t);
  }

  while (!pile.stable) {
    pile.wave();
    round++;
    // Keep the first eight waves individually. After that, sample the
    // same checkerboard phase to avoid flashing, plus the final state.
    if (round > 8 && !pile.stable && (round % 2 || !due())) continue;
    snapshot();
    // A busy wave can cross several targets. Keep it only once.
    while (sample < steps && due()) sample++;
  }
  return frames;
}
