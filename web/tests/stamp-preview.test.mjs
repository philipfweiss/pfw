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
