import assert from "node:assert/strict";
import test from "node:test";
import { recordRecipe } from "../src/scripts/sandpile-gallery.ts";
import { arrangements, boardMask, cutouts, makeRecipe, recipes, shapes } from "../src/scripts/sandpile.ts";
import { stabilize } from "../src/scripts/sandpile-zero.ts";

function checkFinal(n, mask, initial, frames) {
  const odometer = new Float64Array(initial.length);
  const settled = stabilize(n, mask, initial, undefined, odometer);
  assert.deepEqual(frames.at(-1).cells, new Uint32Array(settled));
  assert.equal(frames.at(-1).topplings, odometer.reduce((a, b) => a + b, 0));
}

test("the first wave of fours leaves one grain per playable neighbor on every shape", () => {
  const n = 111;
  for (const shape of Object.keys(shapes)) {
    const mask = boardMask(n, shape);
    const initial = Uint32Array.from(mask, v => v * 4);
    const frames = recordRecipe(n, mask, initial);
    const neighbors = Uint32Array.from(mask, (v, i) => {
      if (!v) return 0;
      const left = i % n ? mask[i - 1] : 0;
      const right = i % n < n - 1 ? mask[i + 1] : 0;
      return left + right + (mask[i - n] ?? 0) + (mask[i + n] ?? 0);
    });
    assert.deepEqual(frames[0], { cells: initial, topplings: 0, round: 0 }, shape);
    assert.deepEqual(frames[1], { cells: neighbors, topplings: mask.filter(Boolean).length, round: 1 }, shape);
    assert.deepEqual(frames.slice(0, 9).map(frame => frame.round), [0, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.ok(frames.every((frame, i) => !i || frame.round > frames[i - 1].round));
    checkFinal(n, mask, initial, frames);
  }
});

test("every 111×111 gallery replay preserves the recipe's symmetries and reaches its exact stable pile", () => {
  const n = 111;
  for (const recipe of recipes) {
    const { mask, initial } = makeRecipe(n, recipe);
    const original = initial.slice();
    const frames = recordRecipe(n, mask, initial);
    assert.deepEqual(initial, original);
    // The grid of 16 stacks settles in 161 rounds. After the opening, a
    // snapshot every other round is the maximum at a fixed checkerboard phase.
    const minimum = Math.min(140, Math.ceil(frames.at(-1).round / 2));
    assert.ok(frames.length >= minimum && frames.length <= 240, recipe.name);
    assert.deepEqual(frames[0], { cells: initial, topplings: 0, round: 0 });
    const diagonal = initial.every((h, i) => h === initial[(i % n) * n + Math.floor(i / n)]);
    let previous = -1;
    for (const { cells, topplings } of frames) {
      assert.ok(topplings > previous);
      previous = topplings;
      for (let i = 0; i < cells.length; i++) {
        const x = i % n, y = Math.floor(i / n);
        const h = cells[i];
        if ((!mask[i] && h) || h !== cells[y * n + n - 1 - x]
          || h !== cells[(n - 1 - y) * n + x] || (diagonal && h !== cells[x * n + y])) {
          assert.fail(recipe.name + " has an invalid display height or lost a symmetry");
        }
      }
    }
    checkFinal(n, mask, initial, frames);
  }
});

test("large heights survive in the simulation, and every saved state matches a parallel wave", () => {
  const n = 7;
  const mask = new Uint8Array(n * n).fill(1);
  mask[11] = 0;
  const initial = new Uint32Array(n * n);
  initial[24] = 100_000;
  const frames = recordRecipe(n, mask, initial);
  assert.deepEqual(recordRecipe(n, mask, initial), frames);
  let cells = initial.slice();
  let count = 0, round = 0;
  for (const frame of frames) {
    while (round < frame.round) {
      round++;
      const next = cells.slice();
      const before = count;
      for (let i = 0; i < cells.length; i++) {
        const t = Math.floor(cells[i] / 4);
        count += t;
        next[i] -= 4 * t;
        if (i % n && mask[i - 1]) next[i - 1] += t;
        if (i % n < n - 1 && mask[i + 1]) next[i + 1] += t;
        if (mask[i - n]) next[i - n] += t;
        if (mask[i + n]) next[i + n] += t;
      }
      assert.ok(count > before);
      cells = next;
    }
    assert.equal(count, frame.topplings);
    assert.deepEqual(frame.cells, cells);
  }
  assert.ok(cells.every(h => h < 4));
});

test("already stable boards produce a single frame", () => {
  const mask = Uint8Array.of(1, 1, 1, 0);
  assert.deepEqual(recordRecipe(2, mask, Uint32Array.of(3, 1, 2, 0)), [
    { cells: Uint32Array.of(3, 1, 2, 0), topplings: 0, round: 0 },
  ]);
});

test("the arrangements split exactly 16,000 grains over the stated sites", () => {
  const distributions = [[1, 16000], [16, 1000], [16, 1000], [32, 500]];
  for (const [i, recipe] of arrangements.entries()) {
    const { initial, sites, mask } = makeRecipe(111, recipe);
    assert.ok(mask.every(Boolean));
    const [count, height] = distributions[i];
    assert.equal(sites.length, count);
    assert.equal(initial.filter(h => h === height).length, count);
    assert.equal(initial.reduce((a, b) => a + b), 16000);
  }
  const row = makeRecipe(111, arrangements[1]).sites;
  assert.deepEqual(row, Array.from({ length: 16 }, (_, k) => 55 * 111 + 10 + 6 * k));
  const grid = makeRecipe(111, arrangements[2]).sites;
  const coords = [19, 43, 67, 91];
  assert.deepEqual(grid.toSorted((a, b) => a - b), coords.flatMap(y => coords.map(x => y * 111 + x)));
});

test("removing the middle square changes only that site before settling", () => {
  const n = 111, center = 55 * n + 55;
  for (const recipe of cutouts) {
    const whole = makeRecipe(n, recipe);
    const { mask, initial } = makeRecipe(n, recipe, true);
    assert.equal(whole.initial[center], 4);
    whole.mask[center] = whole.initial[center] = 0;
    assert.deepEqual(mask, whole.mask);
    assert.deepEqual(initial, whole.initial);
    const frames = recordRecipe(n, mask, initial);
    const afterOne = frames[1].cells;
    assert.equal(afterOne[center], 0);
    for (const j of [-1, 1, -n, n]) assert.equal(afterOne[center + j], 3);
    checkFinal(n, mask, initial, frames);
    const intact = makeRecipe(n, recipe);
    assert.notDeepEqual(stabilize(n, intact.mask, intact.initial), Uint8Array.from(frames.at(-1).cells));
  }
});
