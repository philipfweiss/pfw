import assert from "node:assert/strict";
import test from "node:test";
import stamps from "../src/data/torus-stamps.json" with { type: "json" };
import { evolution } from "../src/scripts/stamp-evolution.ts";
import { openingPress } from "../src/scripts/stamp-impression.ts";
import { colorMark, renderDisplayRound } from "../src/scripts/stamp-colors.ts";

const diamond = stamps.find(stamp => stamp.id === "diamond-lattice").cells;

test("the opening stamp lands once, then once per ring before pairs clear", () => {
  const size = 127;
  const ink = new Uint8ClampedArray(4 * size ** 2);
  const frame = evolution(diamond, size);
  for (const color of [false, true]) {
    const first = openingPress(diamond, size, 1, color, ink);
    assert.ok(first(.15).overlay);
    assert.ok(ink.every(channel => channel === 255));
    first(.6);
    assert.deepEqual(ink, frame(1, color));

    const second = openingPress(diamond, size, 2, color, ink);
    const hits = new Uint8Array(size ** 2);
    const expected = new Uint8ClampedArray(ink.length).fill(255);
    const center = Math.floor(hits.length / 2);
    for (const [j, [x, y]] of diamond.entries()) {
      for (const [dx, dy] of diamond) hits[center + (y + dy) * size + x + dx]++;
      const { mix } = second((j + 1) * .64 / diamond.length);
      assert.equal(mix, 0);
      hits.forEach((n, i) => {
        if (n === 0) return;
        if (n % 2 && color) colorMark(expected, i, n);
        else expected.fill(n % 2 ? 0 : 157, 4 * i, 4 * i + 3);
      });
      assert.deepEqual(ink, expected);
    }
    assert.equal(hits.filter(n => n > 0 && !(n % 2)).length, 25);
    assert.equal(hits.filter(n => n % 2).length, 8);
    assert.ok(second(.77).mix > 0 && second(.77).mix < 1);
    assert.equal(second(.9).mix, 1);
    for (const [i, n] of hits.entries()) if (n && !(n % 2)) ink.fill(255, 4 * i, 4 * i + 3);
    assert.deepEqual(ink, frame(2, color));
  }
});

function expectFrame(frame, cells, size, round, color) {
  const actual = frame(round, color);
  assert.ok(actual instanceof Uint8ClampedArray);
  const expected = new Uint8ClampedArray(renderDisplayRound({ id: 0, cells, size, round, color }).rgba);
  assert.ok(Buffer.from(actual.buffer).equals(Buffer.from(expected.buffer)), "size " + size + ", round " + round + ", color " + color);
}

test("round zero is one centered mark, including after a backward seek", () => {
  for (const size of [127, 255, 511, 1023]) {
    const frame = evolution(diamond, size);
    const center = Math.floor(size ** 2 / 2);
    const expected = new Uint8ClampedArray(size ** 2 * 4).fill(255);
    expected.fill(0, 4 * center, 4 * center + 3);
    assert.deepEqual(frame(0, false), expected);
    expectFrame(frame, diamond, size, 1, true);
    colorMark(expected, center, 1);
    assert.deepEqual(frame(0, true), expected);
  }
});

test("reduced motion still shows the eight placements and clears pairs without fading", () => {
  const size = 127;
  const ink = new Uint8ClampedArray(4 * size ** 2);
  const press = openingPress(diamond, size, 2, true, ink);
  const previous = ink.slice();
  let placements = 0;
  for (let step = 0; step <= 100; step++) {
    const { mix } = press(step / 100, true);
    assert.ok(mix === 0 || mix === 1);
    if (ink.some((channel, i) => channel !== previous[i])) {
      previous.set(ink);
      placements++;
    }
  }
  assert.equal(placements, diamond.length);
});

test("sequential presses in both palettes match direct rendering for a full cycle", () => {
  const frame = evolution(diamond, 127);
  frame(0, false);
  for (let round = 1; round <= 127; round++) {
    expectFrame(frame, diamond, 127, round, false);
    expectFrame(frame, diamond, 127, round, true);
  }
  expectFrame(frame, diamond, 127, 1, true);
});

test("forward and backward seeking preserves hits on subsequent presses at every size", () => {
  const cells = [[-5, -4], [0, 0], [1, 3], [2, -2], [3, 5], [4, -1]];
  for (const size of [127, 255, 511, 1023]) {
    const frame = evolution(cells, size);
    for (const round of [size - 1, size, 17, 18, 2, 3, size, 1]) {
      expectFrame(frame, cells, size, round, true);
      expectFrame(frame, cells, size, round, false);
    }
  }
});

test("a full 11 by 11 stamp preserves high hit counts and canceled rows", () => {
  const cells = Array.from({ length: 121 }, (_, i) => [i % 11 - 5, Math.floor(i / 11) - 5]);
  const frame = evolution(cells, 127);
  for (const round of [1, 2, 3, 4, 126, 127]) {
    expectFrame(frame, cells, 127, round, true);
  }
});

test("out-of-range requests do not disturb the previous board", () => {
  const frame = evolution(diamond, 127);
  for (const round of [-1, 1.5, 128]) assert.throws(() => frame(round, true), RangeError);
  frame(127, true);
  assert.throws(() => frame(128, true), RangeError);
  expectFrame(frame, diamond, 127, 127, false);
});
