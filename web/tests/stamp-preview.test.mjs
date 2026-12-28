import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import stamps from "../src/data/torus-stamps.json" with { type: "json" };
import { stampPreview } from "../src/lib/stamp-preview.ts";
import { renderDisplayRound } from "../src/scripts/stamp-colors.ts";

test("every embedded gallery preview preserves all colors and marks", async () => {
  const size = 127;
  for (const stamp of stamps) {
    const url = await stampPreview(stamp);
    assert.match(url, /^data:image\/png;base64,/);
    const png = Buffer.from(url.split(",")[1], "base64");
    const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const board = renderDisplayRound({ id: 0, cells: stamp.cells, size, round: size, color: true });
    assert.deepEqual([info.width, info.height], [size, size], stamp.name);
    assert.equal(board.count, stamp.counts[size], stamp.name);
    assert.ok(data.equals(Buffer.from(board.rgba)), stamp.name);
  }
});

test("the diagrams keep every mark and show the top marks four, six and ten squares up", async () => {
  const diamond = stamps.find(stamp => stamp.id === "diamond-lattice");
  for (const [round, width, count, reach] of [
    [2, 23, 8, 4], [3, 23, 44, 6], [5, 23, 56, 10],
    [43, 127, 1760], [85, 127, 1760], [1, 11, 8, 2],
  ]) {
    const url = await stampPreview(diamond, round, width);
    const png = Buffer.from(url.split(",")[1], "base64");
    const pixels = await sharp(png).greyscale().raw().toBuffer();
    const center = Math.floor(width / 2);
    assert.equal(pixels.length, width * width);
    assert.equal(pixels.filter(n => n < 255).length, count, `round ${round}`);
    if (reach) assert.equal(pixels.findIndex(n => n < 255), (center - reach) * width + center);
  }
});

test("the gallery has 80 distinct zeros, even in monochrome under rotations and reflections", () => {
  const gallery = stamps.filter(stamp => stamp.id !== "diamond-lattice");
  assert.equal(gallery.length, 80);
  assert.equal(new Set(stamps.map(s => s.id)).size, stamps.length);
  assert.equal(new Set(stamps.map(s => s.name)).size, stamps.length);
  const seen = new Set();
  const size = 127;
  for (const { name, cells } of stamps) {
    const { rgba } = renderDisplayRound({ id: 0, cells, size, round: size, color: false });
    const pixels = new Uint8Array(rgba);
    const key = Buffer.alloc(size * size);
    for (const swap of [false, true]) {
      for (const sx of [1, -1]) for (const sy of [1, -1]) {
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            const u = sx > 0 ? x : size - 1 - x;
            const v = sy > 0 ? y : size - 1 - y;
            key[y * size + x] = pixels[4 * (swap ? u * size + v : v * size + u)];
          }
        }
        assert.ok(!seen.has(key.toString("latin1")), name);
      }
    }
    seen.add(key.toString("latin1"));
  }
});
