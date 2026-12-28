import test from "node:test";
import assert from "node:assert/strict";
import { combinedPile, position, radius, recordAvalanche, splitPiles } from "../src/scripts/sandpile-avalanche.ts";
import { Sandpile, SquareGrid } from "../src/scripts/sandpile-graph.ts";

const waves = recordAvalanche(new Sandpile(new SquareGrid(5, new Uint8Array(25).fill(1)), combinedPile()));

test("two different stable 18-grain piles give the start of the avalanche", () => {
  const [a, b] = splitPiles();
  assert.notDeepEqual(a, b);
  for (const pile of [a, b]) {
    assert.equal(pile.reduce((sum, h) => sum + h, 0), 18);
    assert.ok(pile.every(h => h < 4));
  }
  assert.deepEqual(a.map((h, i) => h + b[i]), waves[0].before);
});

test("the sum causes 19 topplings in five waves and loses four grains", () => {
  assert.equal(combinedPile().reduce((a, b) => a + b), 36);
  assert.deepEqual(waves.map(w => w.topplings), [1, 5, 14, 18, 19]);
  assert.deepEqual(waves.map(w => w.lost), [0, 0, 4, 4, 4]);
  assert.equal(waves.at(-1).after.join(""), "0212022122110112212202120");
});

test("the grains clear the slab and one another during all five waves", () => {
  for (const { flights } of waves) {
    for (let step = 0; step <= 200; step++) {
      const points = flights.map(f => position(f, step / 200));
      for (const [i, a] of points.entries()) {
        const dx = Math.max(0, Math.abs(a.x) - 2.53);
        const dy = Math.max(0, Math.abs(a.y) - 2.53);
        assert.ok(dx ** 2 + dy ** 2 + Math.max(0, a.z) ** 2 >= radius ** 2 - 1e-10);
        for (let j = 0; j < i; j++) {
          const b = points[j];
          const d2 = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
          assert.ok(d2 >= (2 * radius) ** 2 - 1e-10);
        }
      }
    }
  }
});

test("the illustration moves exactly the grains prescribed by each grid wave", () => {
  for (const { before, after, flights } of waves) {
    const start = new Uint32Array(25), end = new Uint32Array(25);
    for (const f of flights) {
      if (f.from >= 0) start[f.from]++;
      if (f.to >= 0) end[f.to]++;
      for (const coord of ["x", "y", "z"]) {
        assert.ok(Math.abs(position(f, 0)[coord] - f.start[coord]) < 1e-10);
        assert.ok(Math.abs(position(f, 1)[coord] - f.end[coord]) < 1e-10);
      }
    }
    assert.deepEqual(start, before);
    assert.deepEqual(end, after);
    for (let i = 0; i < 25; i++) {
      if (before[i] < 4) continue;
      const targets = flights.filter(f => f.from === i).map(f => f.to);
      assert.deepEqual(targets, [i % 5 ? i - 1 : -1, i % 5 < 4 ? i + 1 : -1, i < 20 ? i + 5 : -1, i >= 5 ? i - 5 : -1]);
    }
  }
});
