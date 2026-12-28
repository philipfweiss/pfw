import assert from "node:assert/strict";
import test from "node:test";
import { sandpileZero, stabilize } from "../src/scripts/sandpile-zero.ts";

// Reference implementation: move grains explicitly on the full board.
function settle(n, mask, input) {
  const cells = Uint32Array.from(input, (v, i) => mask[i] ? v : 0);
  let total = 0;
  let moved;
  do {
    moved = false;
    for (let i = 0; i < cells.length; i++) {
      const t = Math.floor(cells[i] / 4);
      if (!t) continue;
      moved = true;
      total += t;
      cells[i] -= 4 * t;
      if (i % n && mask[i - 1]) cells[i - 1] += t;
      if (i % n < n - 1 && mask[i + 1]) cells[i + 1] += t;
      if (mask[i - n]) cells[i - n] += t;
      if (mask[i + n]) cells[i + n] += t;
    }
  } while (moved);
  return { cells: new Uint8Array(cells), total };
}

function checkZero(n, mask) {
  const input = mask.map(v => 6 * v);
  const first = settle(n, mask, input).cells;
  const reference = settle(n, mask, input.map((v, i) => v - first[i])).cells;
  const zero = sandpileZero(n, mask);
  assert.deepEqual(zero, reference);
  // Adding the identity to the maximal stable pile leaves it unchanged.
  assert.deepEqual(settle(n, mask, zero.map((v, i) => v + 3 * mask[i])).cells, mask.map(v => 3 * v));
}

test("all masks through 3×3, including disconnected sites and empty boards", () => {
  for (let n = 1; n <= 3; n++) {
    for (let bits = 0; bits < 2 ** (n * n); bits++) {
      checkZero(n, Uint8Array.from({ length: n * n }, (_, i) => (bits >> i) & 1));
    }
  }
});

test("even and odd squares with symmetric and asymmetric holes", () => {
  for (const n of [4, 5, 8, 13, 24, 31]) {
    const mask = new Uint8Array(n * n).fill(1);
    checkZero(n, mask);
    for (let i = 0; i < mask.length; i++) {
      const r2 = (i % n - (n - 1) / 2) ** 2 + (Math.floor(i / n) - (n - 1) / 2) ** 2;
      if (r2 < n ** 2 / 32 || r2 > n ** 2 / 4) mask[i] = 0;
    }
    checkZero(n, mask);
    mask[0] ^= 1;
    checkZero(n, mask);
  }
});

test("asymmetric starts on symmetric boards, including large grain deposits", () => {
  const n = 15;
  const mask = new Uint8Array(n * n).fill(1);
  const input = new Uint32Array(n * n);
  input[106] = 1_000_000;
  assert.deepEqual(stabilize(n, mask, input), settle(n, mask, input).cells);
  assert.equal(input[106], 1_000_000);
  const small = mask.map((_, i) => (i * 31) % 7);
  const reference = settle(n, mask, small);
  const frames = [];
  stabilize(n, mask, small, (cells, total) => {
    frames.push({ cells, total });
    const rest = settle(n, mask, cells);
    assert.deepEqual(rest.cells, reference.cells);
    assert.equal(rest.total + total, reference.total);
  });
  assert.deepEqual(frames.at(-1), reference);
  assert.ok(frames.every(({ total }, i) => i === 0 || frames[i - 1].total < total));
});

test("an already stable input reports its final state once", () => {
  const mask = new Uint8Array(9).fill(1);
  const frames = [];
  stabilize(3, mask, mask, (cells, total) => frames.push({ cells, total }));
  assert.deepEqual(frames, [{ cells: mask, total: 0 }]);
});

test("the 255×255 zero returns to itself in 348,832,031 topplings", () => {
  const n = 255;
  const mask = new Uint8Array(n * n).fill(1);
  const zero = sandpileZero(n, mask);
  assert.equal(zero.reduce((sum, v) => sum + v), 149_688);
  const frames = [];
  const odometer = new Float64Array(mask.length);
  const result = stabilize(n, mask, zero.map(v => 2 * v), (cells, total) => {
    for (let i = 0; i < cells.length; i++) {
      const x = i % n;
      const y = Math.floor(i / n);
      if (cells[i] !== cells[y * n + n - 1 - x] || cells[i] !== cells[x * n + y]) {
        assert.fail("The animation lost square symmetry.");
      }
    }
    frames.push({ cells, total });
  }, odometer);
  assert.ok(frames.length >= 200 && frames.length <= 260);
  assert.equal(odometer.reduce((a, b) => a + b), 348_832_031);
  // The opening wave moves only a small part of the sand. The final
  // central topple is distinct from its predecessor.
  assert.ok(frames[0].total > 0 && frames[0].total < 2 * n * n);
  assert.equal(frames.at(-1).total - frames.at(-2).total, 1);
  assert.ok(frames.every(({ total }, i) => i === 0 || frames[i - 1].total < total));
  assert.deepEqual(frames.at(-1), { cells: zero, total: 348_832_031 });
  assert.deepEqual(result, zero);
});

test("short avalanches retain every sweep and their exact intermediate heights", () => {
  const mask = new Uint8Array(9).fill(1);
  const zero = sandpileZero(3, mask);
  const frames = [];
  stabilize(3, mask, zero.map(v => 2 * v), (cells, total) => {
    const rest = settle(3, mask, cells);
    assert.deepEqual(rest.cells, zero);
    assert.equal(rest.total + total, 9);
    frames.push(total);
  });
  assert.deepEqual(frames, [4, 8, 9]);
});

test("large deposits keep exact toppling totals even when the four-neighbor sum exceeds 32 bits", () => {
  const n = 5;
  const mask = new Uint8Array(n * n).fill(1);
  const cells = new Uint32Array(n * n).fill(1_000_000_000);
  const odometer = new Float64Array(n * n);
  const result = stabilize(n, mask, cells, undefined, odometer);
  assert.ok(odometer[12] > 2 ** 30);
  for (let i = 0; i < cells.length; i++) {
    const incoming = (i % n ? odometer[i - 1] : 0) + (i % n < n - 1 ? odometer[i + 1] : 0)
      + (odometer[i - n] ?? 0) + (odometer[i + n] ?? 0);
    assert.equal(cells[i] - 4 * odometer[i] + incoming, result[i]);
    assert.ok(result[i] < 4);
  }
});
