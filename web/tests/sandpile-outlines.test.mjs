import assert from "node:assert/strict";
import test from "node:test";
import { outlines } from "../src/scripts/sandpile-outlines.ts";
import { boardMask } from "../src/scripts/sandpile.ts";

const n = 111;

test("the opening four boards match the explorer, then lose only the center site", () => {
  const shapes = ["square", "octagon", "circle", "diagonal"];
  for (const [index, shape] of shapes.entries()) {
    const expected = boardMask(n, shape);
    assert.deepEqual(outlines[index].mask(n), expected, shape);
    expected[Math.floor(n * n / 2)] = 0;
    assert.deepEqual(outlines[index + 4].mask(n), expected, shape);
  }
});

test("all 84 outlines have unique names and distinct binary masks", () => {
  assert.equal(outlines.length, 84);
  const names = new Set(), boards = new Set();
  for (const outline of outlines) {
    const mask = outline.mask(n);
    assert.ok(mask instanceof Uint8Array && mask.length === n * n, outline.name);
    assert.ok(mask.every(v => v === 0 || v === 1), outline.name);
    assert.ok(outline.name.trim() && !names.has(outline.name), outline.name);
    names.add(outline.name);
    const key = mask.join("");
    assert.ok(!boards.has(key), outline.name);
    boards.add(key);
  }
});

test("all playable sites are connected by horizontal and vertical steps", () => {
  for (const outline of outlines) {
    const mask = outline.mask(n);
    const start = mask.indexOf(1);
    assert.notEqual(start, -1, outline.name);
    const queue = [start];
    mask[start] = 0;
    function visit(i) {
      if (!mask[i]) return;
      mask[i] = 0;
      queue.push(i);
    }
    for (const i of queue) {
      if (i % n !== 0) visit(i - 1);
      if (i % n !== n - 1) visit(i + 1);
      visit(i - n);
      visit(i + n);
    }
    assert.ok(!mask.includes(1), outline.name);
  }
});
