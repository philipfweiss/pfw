import { test } from "node:test";
import assert from "node:assert/strict";
import { sheet, span } from "../src/scripts/stamp-surface.ts";

test("the open sheet keeps the stamp upright and both torus seams close", () => {
  const flat = sheet(0, 0, 0);
  assert.deepEqual(flat(0, 0).slice(0, 3), [-1.45, -1.45, 0]);
  assert.deepEqual(flat(1, 1).slice(0, 3), [1.45, 1.45, 0]);
  const meet = (a, b) => a.slice(0,3).forEach((p,i) => assert.ok(Math.abs(p - b[i]) < 1e-10));
  for (const [yaw, tilt] of [[0,0], [.64,.88], [-1, 3]]) {
    const tube = sheet(.47, yaw, tilt);
    const ring = sheet(1, yaw, tilt);
    for (let i = 0; i <= 127; i++) {
      const t = i / 127;
      meet(tube(t, 0), tube(t, 1));
      meet(ring(t, 0), ring(t, 1));
      meet(ring(0, t), ring(1, t));
    }
  }
});

test("the rim stays inside the frame through the whole unfurl", () => {
  for (let frame = 0; frame <= 120; frame++) {
    const wrap = 1 - frame / 120;
    const p = sheet(wrap, 0, -.9);
    const half = span(wrap) / 2 + 1e-9;
    for (let row = 0; row <= 48; row++) {
      for (let col = 0; col <= 96; col++) {
        const [x,y] = p(col / 96, row / 48);
        if (Math.abs(x) > half || Math.abs(y) > half) {
          assert.fail('Clipped point at frame ' + frame + ': ' + [x,y,half]);
        }
      }
    }
  }
});
