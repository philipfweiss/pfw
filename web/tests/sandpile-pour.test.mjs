import assert from "node:assert/strict";
import test from "node:test";
import { recordPour } from "../src/scripts/sandpile-pour.ts";
import { stabilize } from "../src/scripts/sandpile-zero.ts";

function checkFinal(size, grains, last) {
  const initial = new Uint32Array(size * size);
  initial[(initial.length - 1) / 2] = grains;
  const odometer = new Float64Array(initial.length);
  const result = stabilize(size, new Uint8Array(initial.length).fill(1), initial, undefined, odometer);
  assert.deepEqual(last.cells, new Uint32Array(result));
  assert.equal(last.topplings, odometer.reduce((sum, v) => sum + v, 0));
  return odometer;
}

test("one simultaneous topple per unstable square in each of the first twelve waves", () => {
  const n = 21;
  const frames = recordPour(n, 50_000);
  const start = new Uint32Array(n * n);
  start[(start.length - 1) / 2] = 50_000;
  assert.deepEqual(frames[0], { cells: start, topplings: 0 });
  for (let k = 1; k <= 12; k++) {
    const { cells, topplings } = frames[k - 1];
    const expected = cells.slice();
    let moved = 0;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] < 4) continue;
      expected[i] -= 4;
      for (const j of [i - 1, i + 1, i - n, i + n]) expected[j]++;
      moved++;
    }
    assert.deepEqual(frames[k], { cells: expected, topplings: topplings + moved });
  }
});

test("small and draining boards settle exactly, without repeated frames", () => {
  for (const [size, grains] of [[1, 0], [1, 3], [1, 104], [3, 4], [5, 39], [9, 1_000], [47, 10_000]]) {
    const frames = recordPour(size, grains);
    assert.ok(frames.every((f, i) => !i || f.topplings > frames[i - 1].topplings));
    if (grains < 4) assert.equal(frames.length, 1);
    checkFinal(size, grains, frames.at(-1));
  }
  assert.throws(() => recordPour(4, 10), RangeError);
  assert.throws(() => recordPour(3, -1), RangeError);
});

test("the opening pour retains the full symmetry, mass and final toppling count", () => {
  const n = 255, grains = 100_000;
  let last;
  const totals = recordPour(n, grains, frame => {
    const { cells, topplings } = frame;
    let mass = 0;
    for (let i = 0; i < cells.length; i++) {
      const x = i % n, y = Math.floor(i / n);
      if (cells[i] !== cells[y * n + n - 1 - x] || cells[i] !== cells[x * n + y]) {
        assert.fail("A pour frame lost square symmetry.");
      }
      mass += cells[i];
    }
    assert.equal(mass, grains);
    last = frame;
    return topplings;
  });
  assert.equal(totals.length, 257);
  assert.equal(totals[0], 0);
  assert.equal(totals.at(-1), 178_641_503);
  assert.ok(totals.every((v, i) => !i || v > totals[i - 1]));
  const odometer = checkFinal(n, grains, last);
  let reached = 0;
  for (let i = 0; i < last.cells.length; i++) {
    if (!last.cells[i] && !odometer[i]) continue;
    const x = i % n, y = Math.floor(i / n);
    assert.ok(x > 0 && x < n - 1 && y > 0 && y < n - 1, "The pile reached an edge.");
    reached++;
  }
  assert.equal(reached, 44_353);
});
