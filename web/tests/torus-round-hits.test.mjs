import assert from "node:assert/strict";
import test from "node:test";
import stamps from "../src/data/torus-stamps.json" with { type: "json" };
import { renderRound, roundHits } from "../src/scripts/torus-round.ts";

const diamond = stamps.find(stamp => stamp.id === "diamond-lattice");

// Work one press at a time, placing each copy square by square.
function press(board, cells, size) {
  const hits = cells.length > 255 ? new Uint16Array(size ** 2) : new Uint8Array(size ** 2);
  for (let i = 0; i < board.length; i++) {
    if (!(board[i] & 1)) continue;
    for (const [dx, dy] of cells) {
      const x = (i % size + dx + size) % size;
      const y = (Math.floor(i / size) + dy + size) % size;
      hits[y * size + x]++;
    }
  }
  return hits;
}

test("the last press matches direct stamping, including wraparound and cancellations", () => {
  const size = 127;
  const cells = [[-5, -4], [0, 0], [1, 3], [2, -2], [3, 5], [4, -1]];
  let board = new Uint8Array(size ** 2);
  board[Math.floor(board.length / 2)] = 1;
  for (let round = 1; round <= size; round++) {
    board = press(board, cells, size);
    assert.deepEqual(roundHits({ cells, size, round }), board, "round " + round);
  }
});

test("a full custom stamp preserves counts up to 121", () => {
  const size = 127;
  const cells = Array.from({ length: 121 }, (_, i) => [i % 11 - 5, Math.floor(i / 11) - 5]);
  const first = roundHits({ cells, size, round: 1 });
  const second = roundHits({ cells, size, round: 2 });
  const center = Math.floor(second.length / 2);
  assert.equal(second[center], 121);
  assert.equal(second[center + 1], 110);
  assert.deepEqual(second, press(first, cells, size));
});

test("odd hits reproduce the original gallery and its published counts", () => {
  for (const stamp of stamps) {
    for (const size of stamp === diamond ? [127, 255, 511, 1023] : [127]) {
      const request = { id: 1, cells: stamp.cells, size, round: size };
      const hits = roundHits(request);
      const pixels = new Uint8Array(renderRound(request).rgba);
      const name = stamp.name + " " + size;
      assert.ok(hits.every((n, i) => (n & 1) === Number(pixels[i * 4] === 0)), name);
      assert.equal(hits.reduce((sum, n) => sum + (n & 1), 0), stamp.counts[size], name);
    }
  }
});

test("rounds outside the selected board are rejected", () => {
  for (const round of [0, -1, 2.5, 128]) {
    assert.throws(() => roundHits({ cells: diamond.cells, size: 127, round }), RangeError);
  }
});

test("display colors preserve parity and distinguish odd overlaps through nine", async () => {
  const { renderDisplayRound, hitColors } = await import("../src/scripts/stamp-colors.ts");
  const request = { id: 1, size: 127, round: 127, cells: stamps[0].cells };
  const hits = roundHits(request);
  const color = renderDisplayRound({ ...request, color: true });
  const mono = renderDisplayRound({ ...request, color: false });
  assert.deepEqual(mono, renderRound(request));
  assert.equal(mono.count, color.count);
  const rgba = new Uint8Array(color.rgba);
  const seen = new Set();
  for (const [i, n] of hits.entries()) {
    const expected = n & 1 ? hitColors[Math.min((n - 1) / 2, 4)] : "#FFFFFF";
    const value = Buffer.from(rgba.buffer, i * 4, 4).toString("hex").toUpperCase();
    assert.equal(value, expected.slice(1) + "FF");
    seen.add(value);
  }
  assert.equal(seen.size, 6);
});

test("animation finishes in the same colors as a direct visit, even at wraparound", async () => {
  const { preparePress } = await import("../src/scripts/stamp-press-frames.ts");
  const { renderDisplayRound } = await import("../src/scripts/stamp-colors.ts");
  const base = { id: 1, size: 127, cells: diamond.cells };
  for (const [a, b, result] of [[126, 1, 127], [127, 1, 1], [90, 75, 38], [125, 127, 125]]) {
    const source = renderRound({ ...base, round: a }).rgba;
    for (const animated of [true, false]) {
      const press = preparePress({ ...base, source, animated, operandRound: b, colorRound: result });
      const expected = renderDisplayRound({ ...base, round: result, color: true });
      assert.equal(press.count, expected.count);
      assert.deepEqual(press.rgba, expected.rgba);
      const mono = preparePress({ ...base, source, animated, operandRound: b });
      assert.deepEqual(mono.rgba, renderRound({ ...base, round: result }).rgba);
    }
  }
});

test("the article's three-square example and Diamond lattice identity", () => {
  const row = new Uint8Array(25);
  row.fill(1, 11, 14);
  const hits = press(row, [[-1,0],[0,0],[1,0]], 5).slice(10, 15);
  assert.deepEqual([...hits], [1,2,3,2,1]);
  assert.deepEqual([...hits].map(h => h % 2), [1,0,1,0,1]);

  const request = { cells: diamond.cells, size: 127 };
  const identity = roundHits({ ...request, round: 127 });
  assert.equal(identity.filter(h => h % 2).length, 9492);
  const after = press(identity, diamond.cells, 127).map(h => h % 2);
  assert.equal(after.filter(Boolean).length, 8);
  assert.deepEqual(after, roundHits({ ...request, round: 1 }));
});

test("the article's larger Diamond lattice combinations agree square by square", () => {
  const size = 127;
  const center = Math.floor(size / 2);
  const marks = round => roundHits({ cells: diamond.cells, size, round }).map(n => n & 1);
  for (const [a, b, result, leftCount, rightCount, totalHits, remaining] of [
    [2, 3, 5, 8, 44, 352, 56],
    [43, 85, 1, 1760, 1760, 3_097_600, 8],
    [42, 85, 127, 400, 1760, 704_000, 9492],
  ]) {
    const left = marks(a);
    const cells = [];
    for (const [i, marked] of marks(b).entries()) {
      if (marked) cells.push([i % size - center, Math.floor(i / size) - center]);
    }
    assert.equal(left.filter(Boolean).length, leftCount);
    assert.equal(cells.length, rightCount);
    const hits = press(left, cells, size);
    assert.equal(hits.reduce((sum, n) => sum + n, 0), totalHits);
    const product = Uint8Array.from(hits, n => n & 1);
    assert.equal(product.filter(Boolean).length, remaining);
    assert.deepEqual(product, marks(result), `${a} + ${b}`);
  }
});
