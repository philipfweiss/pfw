import assert from "node:assert/strict";
import test from "node:test";
import { Sandpile, SquareGrid } from "../src/scripts/sandpile-graph.ts";
import { known, goal, single, recurrent } from "../src/scripts/sandpile-subtraction.ts";
import { sandpileZero, stabilize } from "../src/scripts/sandpile-zero.ts";
import { isRecurrent } from "../src/scripts/sandpile.ts";

const mask = new Uint8Array(4).fill(1);
const sum = (a, b) => a.map((height, i) => height + b[i]);

test("exactly two of the 256 stable piles solve the subtraction example", () => {
  assert.deepEqual(known, Uint32Array.of(3, 3, 3, 2));
  assert.deepEqual(goal, Uint32Array.of(3, 3, 3, 3));
  const solutions = [];
  for (let code = 0; code < 4 ** 4; code++) {
    const candidate = Uint32Array.from({ length: 4 }, (_, i) => (code >> (2 * i)) & 3);
    const settled = stabilize(2, mask, sum(known, candidate));
    if (settled.every((height, i) => height === goal[i])) solutions.push(candidate);
  }
  assert.deepEqual(solutions, [single, recurrent]);
});

test("one grain completes the pile directly, while four fives settle in one wave", () => {
  assert.deepEqual(sum(known, single), goal);
  const pile = new Sandpile(new SquareGrid(2, mask), sum(known, recurrent));
  assert.deepEqual(pile.cells, Uint32Array.of(5, 5, 5, 5));
  pile.wave();
  assert.deepEqual(pile.odometer, Float64Array.of(1, 1, 1, 1));
  assert.equal(pile.stable, true);
  assert.deepEqual(pile.cells, goal);
});

test("only the recurrent answer survives adding the group zero unchanged", () => {
  const zero = sandpileZero(2, mask);
  assert.equal(isRecurrent(2, mask, single), false);
  assert.deepEqual(sum(single, zero), recurrent);
  for (const cells of [known, goal, recurrent]) {
    assert.equal(isRecurrent(2, mask, cells), true);
    assert.deepEqual(stabilize(2, mask, sum(cells, zero)), Uint8Array.from(cells));
  }
});
