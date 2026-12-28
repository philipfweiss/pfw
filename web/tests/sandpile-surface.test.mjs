import assert from "node:assert/strict";
import test from "node:test";
import { collection, side } from "../src/scripts/sandpile-collection.ts";
import { drainEdges, surfacePainter } from "../src/scripts/sandpile-surface.ts";
import { surfaceGraph } from "../src/scripts/sandpile-wrapped.ts";
import { raster } from "../src/scripts/sandpile-raster.ts";

test("each gold edge marks one lost grain when every square topples once", () => {
  for (const { name, surface, mask: outline } of collection) {
    const mask = outline(side);
    const heights = Uint32Array.from(mask, active => 4 * active);
    const after = new Uint32Array(mask.length);
    surfaceGraph(side, mask, surface).wave(heights, after, new Float64Array(mask.length));
    // The 3D rim follows one incoming and one outgoing edge at most
    // per vertex. Two holes touching only at a corner would break it.
    const edges = drainEdges({ surface, mask });
    assert.equal(new Set(edges.map(([a]) => a)).size, edges.length, name);
    assert.equal(new Set(edges.map(([, b]) => b)).size, edges.length, name);
    // A clockwise edge of the quad belongs to the cell on its right.
    for (const [a,b] of edges) {
      const stride = side + 1;
      assert.ok([1, -1, stride, -stride].includes(b - a));
      const corner = a < b ? (b-a === 1 ? a : a-1) : (a-b === 1 ? b-stride : b);
      const i = corner - Math.floor(corner / stride);
      assert.ok(mask[i], name);
      heights[i]--;
    }
    assert.deepEqual(heights, after, name);
  }
});

function canvas(width, height) {
  const data = new Uint8ClampedArray(width * height * 4);
  const context = { createImageData: () => ({ data }), putImageData() {} };
  return { width, height, getContext: () => context, data };
}

test("the rasterizer interpolates colors, rejects hidden faces and clears previous frames", () => {
  const target = canvas(4, 4);
  const paint = raster(target);
  const scene = Float32Array.of(
    0,0,1, 200,0,0, 4,0,1, 0,200,0, 0,4,1, 0,0,200,
    0,0,-1, 0,0,0, 4,0,-1, 0,0,0, 0,4,-1, 0,0,0,
  );
  paint(scene, Uint32Array.of(0,1,2,5,4,3));
  assert.deepEqual([...target.data.slice(0, 4)], [150,25,25,255]);
  assert.equal(target.data.at(-1), 0);
  paint(scene, new Uint32Array());
  assert.ok(target.data.every(v => v === 0));
});

test("each surface turns within the preview and shows both the board and its drains", () => {
  for (const surface of ["plane", "torus", "cylinder", "mobius"]) {
    const board = collection.find(item => item.surface === surface);
    const target = canvas(288, 212);
    const draw = surfacePainter(target, { surface, mask: board.mask(side) });
    for (const [yaw, tilt] of [[-.47,.5], [-.08,.62], [.26,.72]]) {
      draw(yaw, tilt);
      let gold = 0, blue = 0;
      for (let i = 0; i < target.data.length; i += 4) {
        if (!target.data[i + 3]) continue;
        const x = (i / 4) % target.width, y = Math.floor(i / 4 / target.width);
        assert.ok(x && y && x !== target.width - 1 && y !== target.height - 1, surface);
        if (target.data[i] > target.data[i+2]) gold++;
        else blue++;
      }
      assert.ok(gold > 20 && blue > 2500, surface);
    }
  }
});
