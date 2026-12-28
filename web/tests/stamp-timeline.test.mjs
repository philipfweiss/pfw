import { test } from "node:test";
import assert from "node:assert/strict";
import { copiesSettled, dwell, timeline } from "../src/scripts/stamp-timeline.ts";

test("the opening presses have time to land and seeking shows the finished round", () => {
  const clock = timeline(127, 127, 8);
  assert.ok(dwell(1, 127, 127, 8) >= 2000);
  assert.ok(dwell(2, 127, 127, 8) >= 6000);
  assert.ok(dwell(60, 127, 127, 8) >= 160);
  for (const round of [1, 2]) {
    assert.equal(clock.seek(round).hold, 0);
    assert.equal(clock.seek(round, true).hold, copiesSettled);
    for (let i = 0; i < 20 && clock.read().round === round; i++) clock.advance(80);
    assert.equal(clock.read().round, round + 1);
  }
});

test("every round is shown, even when frames arrive slowly, then the last board opens flat", () => {
  for (const size of [127, 255, 511, 1023]) {
    for (const end of [1, 11, size]) {
      const clock = timeline(end, size);
      let frame = clock.read();
      const seen = new Set();
      for (let i = 0; i < 8000 && frame.unfurl < 1; i++) {
        if (frame.unfurl) assert.equal(frame.round, end);
        seen.add(frame.round);
        frame = clock.advance(i % 5 ? 90 : 5000);
      }
      assert.deepEqual([...seen], Array.from({length:end+1}, (_,i) => i));
      assert.deepEqual(frame, {round:end, hold:1, unfurl:1});
      assert.deepEqual(clock.seek(0), {round:0, hold:0, unfurl:0});
    }
  }
});
