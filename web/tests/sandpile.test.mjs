import assert from "node:assert/strict";
import test from "node:test";
import { boardMask, brushSites, isRecurrent, makeRecipe, recipes, shapes, sourceSites } from "../src/scripts/sandpile.ts";
import { sandpileZero, stabilize } from "../src/scripts/sandpile-zero.ts";
import { groupOrder } from "../src/scripts/sandpile-order.ts";

test("burning recognizes exactly the piles fixed by adding zero", () => {
  for (const n of [2, 3]) {
    const mask = boardMask(n, "square");
    if (n === 3) mask[1] = mask[4] = mask[7] = 0;
    const zero = sandpileZero(n, mask);
    let count = 0;
    const active = mask.filter(Boolean).length;
    for (let state = 0; state < 4 ** active; state++) {
      let code = state;
      const cells = Uint32Array.from(mask, v => {
        if (!v) return 0;
        const h = code % 4;
        code >>= 2;
        return h;
      });
      const result = stabilize(n, mask, zero.map((v, i) => v + cells[i]));
      const recurrent = isRecurrent(n, mask, cells);
      assert.equal(recurrent, result.every((h, i) => h === cells[i]));
      count += Number(recurrent);
    }
    assert.equal(String(count), groupOrder(n, mask).exact);
    if (n === 2) assert.equal(count, 192);
  }
});

test("the 2 by 2 example has four topplings and returns all threes", () => {
  const mask = boardMask(2, "square");
  assert.deepEqual([...sandpileZero(2, mask)], [2, 2, 2, 2]);
  const odometer = new Uint32Array(4);
  const result = stabilize(2, mask, Uint8Array.of(5, 5, 5, 5), undefined, odometer);
  assert.deepEqual([...result], [3, 3, 3, 3]);
  assert.deepEqual([...odometer], [1, 1, 1, 1]);
});

test("all starting piles and named masks have playable sites and stable heights", () => {
  for (const shape of Object.keys(shapes)) {
    for (const n of [2, 3, 4, 5, 10, 27, 255]) {
      const mask = boardMask(n, shape);
      assert.ok(mask.some(Boolean), shape + " " + n);
      if (n <= 27) assert.ok(isRecurrent(n, mask, sandpileZero(n, mask)));
    }
  }
  for (const recipe of recipes) {
    const { mask, initial } = makeRecipe(111, recipe);
    const pile = stabilize(111, mask, initial);
    assert.ok(sourceSites(111, recipe.source).every(i => mask[i]));
    assert.ok(pile.every((h, i) => h <= 3 && (mask[i] || h === 0)));
    assert.ok(pile.some((h, i) => mask[i] && h !== recipe.fill), recipe.name);
  }
});

test("painting clips disks to the board and avoids duplicates on symmetry axes", () => {
  assert.deepEqual([...brushSites(11, 60, 0, "eight")], [60]);
  assert.equal(brushSites(11, 1, 0, "eight").size, 8);
  assert.equal(brushSites(11, 0, 1, "none").size, 3);
  assert.equal(brushSites(11, 0, 0, "four").size, 4);
  assert.equal(brushSites(11, 0, 0, "mirror").size, 2);
});
