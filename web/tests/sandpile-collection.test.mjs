import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { collection, fill, side, readPile } from "../src/scripts/sandpile-collection.ts";
import { point } from "../src/scripts/sandpile-surface.ts";
import { recordRecipe } from "../src/scripts/sandpile-gallery.ts";
import { settleSurface } from "../src/scripts/sandpile-wrapped.ts";

const previews = readFileSync(new URL("../src/data/sandpile-gallery.txt", import.meta.url), "utf8").trim().split("\n");

test("80 distinct boards have exact, distinct previews and matching captions", () => {
  assert.equal(previews.length, 80);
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
    assert.deepEqual(cells, settleSurface(side, mask, fill(mask), surface), name);
    if (surface === "mobius") {
      assert.notDeepEqual(cells, settleSurface(side, mask, fill(mask), "cylinder"), name);
    }
  }
  assert.deepEqual(counts, { plane: 60, cylinder: 6, mobius: 6, torus: 8 });
});

test("the replay on each type of surface finishes on the displayed picture", () => {
  for (const surface of ["plane", "cylinder", "mobius", "torus"]) {
    const i = collection.findIndex(board => board.surface === surface);
    const mask = collection[i].mask(side);
    const frames = recordRecipe(side, mask, fill(mask), surface);
    assert.deepEqual(frames[0].cells, fill(mask));
    assert.deepEqual(frames.at(-1).cells, new Uint32Array(readPile(previews[i])), surface);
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
