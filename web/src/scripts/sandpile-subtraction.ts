import { isRecurrent } from "./sandpile.ts";
import { Sandpile, SquareGrid } from "./sandpile-graph.ts";
import { sandpileZero } from "./sandpile-zero.ts";

// The missing addend in known + ? = goal, in row-major order.
export const known = Uint32Array.of(3, 3, 3, 2);
export const goal = Uint32Array.of(3, 3, 3, 3);
export const single = Uint32Array.of(0, 0, 0, 1);
export const recurrent = Uint32Array.of(2, 2, 2, 3);

const mask = Uint8Array.of(1, 1, 1, 1);
const grid = new SquareGrid(2, mask);
export const identity: Uint32Array = Uint32Array.from(sandpileZero(2, mask));

// Each stable pile is four base-four digits. Keep the opening examples
// first, then visit the remaining piles in row-major lexicographic order.
const codes = new Set(["2101", "2110", "2002", "3330", goal.join(""), known.join(""), recurrent.join("")]);
for (let i = 0; i < 4 ** 4; i++) codes.add(i.toString(4).padStart(4, "0"));
export const examples: Uint32Array[] = [...codes]
  .map(code => Uint32Array.from(code, Number))
  .filter(cells => isRecurrent(2, mask, cells));

export function sumSteps(left: Uint32Array, right: Uint32Array): Uint32Array[] {
  const pile = new Sandpile(grid, left);
  if (right.length !== grid.order) throw new RangeError("Supply four heights for the second pile.");
  right.forEach((height, i) => pile.add(i, height));
  const steps = [pile.cells.slice()];
  while (!pile.stable) {
    pile.wave();
    steps.push(pile.cells.slice());
  }
  return steps;
}
