import assert from "node:assert/strict";
import test from "node:test";
import { Sandpile, SquareGrid } from "../src/scripts/sandpile-graph.ts";
import { known, goal, single, recurrent, examples, identity, sumSteps } from "../src/scripts/sandpile-subtraction.ts";
import { sandpileZero, stabilize } from "../src/scripts/sandpile-zero.ts";
import { dots, motions } from "../src/scripts/sandpile-tile.ts";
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
  assert.deepEqual(sumSteps(known, single), [goal]);
  assert.deepEqual(sumSteps(known, recurrent), [Uint32Array.of(5, 5, 5, 5), goal]);
  const pile = new Sandpile(new SquareGrid(2, mask), sum(known, recurrent));
  assert.deepEqual(pile.cells, Uint32Array.of(5, 5, 5, 5));
  pile.wave();
  assert.deepEqual(pile.odometer, Float64Array.of(1, 1, 1, 1));
  assert.equal(pile.stable, true);
  assert.deepEqual(pile.cells, goal);
});

test("the examples visit all 192 recurrent piles once in the stated opening order", () => {
  const codes = examples.map(cells => cells.join(""));
  assert.equal(examples.length, 192);
  assert.equal(new Set(codes).size, 192);
  assert.deepEqual(codes.slice(0, 7), ["2101", "2110", "2002", "3330", "3333", "3332", "2223"]);
  assert.deepEqual(identity, Uint32Array.of(2, 2, 2, 2));
  for (const cells of examples) {
    assert.ok(cells instanceof Uint32Array && cells.length === 4 && cells.every(h => h < 4));
    assert.ok(isRecurrent(2, mask, cells));
    const steps = sumSteps(cells, identity);
    assert.deepEqual(steps[0], sum(cells, identity));
    assert.deepEqual(steps.at(-1), cells);
    assert.deepEqual(sumSteps(identity, cells), steps);
    const topples = new Uint32Array(4);
    for (const step of steps.slice(0, -1)) {
      assert.ok(step.some(h => h >= 4));
      step.forEach((h, i) => { topples[i] += Math.floor(h / 4); });
    }
    assert.deepEqual(topples, Uint32Array.of(1, 1, 1, 1));
  }
});

test("the first example topples clockwise, and the second topples opposite corners together", () => {
  assert.deepEqual(sumSteps(examples[0], identity).map(cells => [...cells]), [
    [4, 3, 2, 3],
    [0, 4, 3, 3],
    [1, 0, 3, 4],
    [1, 1, 4, 0],
    [2, 1, 0, 1],
  ]);
  assert.deepEqual(sumSteps(examples[1], identity).map(cells => [...cells]), [
    [4, 3, 3, 2],
    [0, 4, 4, 2],
    [2, 0, 0, 4],
    [2, 1, 1, 0],
  ]);
});

test("each subtraction in the post has a unique recurrent answer", () => {
  function subtract(left) {
    return examples.filter(cells => sumSteps(left, cells).at(-1).every((h, i) => h === goal[i]));
  }
  assert.deepEqual(subtract(known), [recurrent]);
  assert.deepEqual(subtract(goal), [identity]);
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

test("every animated grain starts and lands on the illustrated matrix entries", () => {
  const positions = cells => Array.from(cells, (h, i) => dots(i, h)).flat();
  const sorted = points => points.map(({ x, y }) => [x, y].join(",")).sort();
  for (const left of [...examples, known]) {
    const right = left === known ? recurrent : identity;
    const states = [left, ...sumSteps(left, right)];
    for (let i = 1; i < states.length; i++) {
      const moves = motions(states[i - 1], states[i], i === 1);
      const start = moves.filter(m => m.kind !== "drop").map(m => m.start);
      const end = moves.filter(m => m.kind !== "lose").map(m => m.end);
      assert.ok(moves.length <= 20);
      assert.deepEqual(sorted(start), sorted(positions(states[i - 1])));
      assert.deepEqual(sorted(end), sorted(positions(states[i])));
    }
  }
});
