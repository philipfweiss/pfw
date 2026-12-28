import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collection, doubleZero, side, readPile } from "../src/scripts/sandpile-collection.ts";
import { point } from "../src/scripts/sandpile-surface.ts";
import { recordRecipe } from "../src/scripts/sandpile-gallery.ts";
import { settleSurface, surfaceZero } from "../src/scripts/sandpile-wrapped.ts";

const previews = readFileSync(new URL("../src/data/sandpile-gallery.txt", import.meta.url), "utf8").trim().split("\n");

test("all 120 gallery images show distinct group zeros on their own surfaces", () => {
  assert.equal(previews.length, 120);
  assert.equal(collection.length, previews.length);
  assert.equal(new Set(previews).size, previews.length);
  assert.equal(new Set(collection.map(board => board.name)).size, previews.length);
  const counts = {};
  for (const [i, board] of collection.entries()) {
    const { name, surface, caption, colors } = board;
    assert.ok(name && caption && colors.length === 5, name);
    counts[surface] = (counts[surface] ?? 0) + 1;
    const mask = board.mask(side);
    const cells = readPile(previews[i]);
    assert.ok(cells.every((h, j) => mask[j] || h === 0), name);
    assert.deepEqual(cells, surfaceZero(side, mask, surface), name);
    assert.deepEqual(settleSurface(side, mask, doubleZero(cells), surface), cells, name);
    // The maximal stable pile is recurrent on all these graphs.
    const plusMax = Uint32Array.from(mask, (v, j) => 3 * v + cells[j]);
    assert.deepEqual(settleSurface(side, mask, plusMax, surface), mask.map(v => 3 * v), name);
    if (surface === "mobius") {
      assert.notDeepEqual(cells, surfaceZero(side, mask, "cylinder"), name);
    }
  }
  assert.deepEqual(counts, { plane: 84, cylinder: 11, mobius: 11, torus: 14 });
});

test("no two boards have the same cutouts and outline under a rotation or reflection", () => {
  const seen = new Set();
  for (const board of collection) {
    let mask = board.mask(side);
    const key = Buffer.from(mask).toString("base64");
    assert.ok(!seen.has(key), board.name);
    for (let turn = 0; turn < 4; turn++) {
      seen.add(Buffer.from(mask).toString("base64"));
      const mirror = mask.map((_, i) => mask[i + side - 1 - 2 * (i % side)]);
      seen.add(Buffer.from(mirror).toString("base64"));
      mask = mask.map((_, i) => mask[(i % side) * side + side - 1 - Math.floor(i / side)]);
    }
  }
});

test("the replay on each type of surface finishes on the displayed picture", () => {
  for (const surface of ["plane", "cylinder", "mobius", "torus"]) {
    const i = collection.findIndex(board => board.surface === surface);
    const mask = collection[i].mask(side);
    const zero = readPile(previews[i]);
    const frames = recordRecipe(side, mask, doubleZero(zero), surface);
    assert.deepEqual(frames[0].cells, Uint32Array.from(zero, h => 2 * h));
    assert.deepEqual(frames.at(-1).cells, new Uint32Array(zero), surface);
    assert.ok(frames.every((frame, k) => !k || frame.topplings > frames[k-1].topplings));
  }
});

test("the 3D parameterizations identify the same pairs of edges as the toppling graphs", () => {
  function close(a, b) { return a.every((v, i) => Math.abs(v - b[i]) < 1e-10); }
  for (let i = 0; i <= side; i++) {
    const t = i / side;
    for (const type of ["plane", "cylinder", "mobius", "torus"]) {
      assert.equal(close(point(type, 0, t), point(type, 1, type === "mobius" ? 1 - t : t)), type !== "plane");
      assert.equal(close(point(type, t, 0), point(type, t, 1)), type === "torus");
    }
  }
});
