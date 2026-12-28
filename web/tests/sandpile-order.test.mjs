import assert from "node:assert/strict";
import test from "node:test";
import { groupOrder } from "../src/scripts/sandpile-order.ts";

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);
}

test("small square orders are exact, including integers beyond Number precision", () => {
  for (const [n, order] of [[1, "4"], [2, "192"], [3, "100352"], [8, "8326627661691818545121844900397056"]]) {
    const result = groupOrder(n, new Uint8Array(n * n).fill(1));
    assert.equal(result.exact, order);
    close(result.log10, Math.log10(Number(order)));
  }
});

test("holes and edges drain, and disconnected components multiply", () => {
  const mask = new Uint8Array(9);
  assert.equal(groupOrder(3, mask).exact, "1");
  mask[2] = mask[3] = 1;
  assert.equal(groupOrder(3, mask).exact, "16"); // no wrapping at the right edge
  mask[1] = 1;
  assert.equal(groupOrder(3, mask).exact, "60"); // neighboring pair and an isolated cell
  mask.fill(1);
  mask[4] = 0;
  assert.equal(groupOrder(3, mask).exact, "37632"); // cycle on eight vertices
});

test("asymmetric cuts agree with independently computed integer determinants", () => {
  for (const [n, expected] of [
    [5, "1294830281472"],
    [9, "272685196320924451296218680609627869020160"],
    [10, "1321553637314957346573436170324803847717698477752320"],
    [13, "926588577744924170288674752101665360516627941003910502031810821935968956425418544513024"],
  ]) {
    const mask = new Uint8Array(n * n).fill(1);
    mask[0] = mask[n - 1] = mask[Math.floor(mask.length / 2)] = 0;
    const result = groupOrder(n, mask);
    if (n === 5) assert.equal(result.exact, expected);
    close(result.log10, Math.log10(Number(expected)));
  }
});

test("the sparse factorization agrees with the square spectrum on a large embedded board", () => {
  const n = 255;
  const mask = new Uint8Array(n * n).fill(1);
  close(groupOrder(n, mask).log10, 32996.61270003815);
  for (let i = 0; i < n; i++) mask[i] = mask[i * n] = 0;
  close(groupOrder(n, mask).log10, groupOrder(n - 1, new Uint8Array((n - 1) ** 2).fill(1)).log10);
});
