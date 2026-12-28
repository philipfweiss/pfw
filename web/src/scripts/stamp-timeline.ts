// Hold the first few presses long enough to follow each copy. The clock
// never skips to catch up after a slow frame or a backgrounded tab.
export const unfoldMs = 3200;
export function dwell(round: number, end: number, size: number) {
  if (round === end) return 1100;
  if (round === 0) return 950;
  return Math.max(45, 125 * Math.sqrt(127 / size)) + 800 * Math.exp((1 - round) / 3);
}

export function timeline(end: number, size: number) {
  let round = 0;
  let elapsed = 0;
  function read() {
    const duration = dwell(round, end, size);
    const hold = Math.min(1, elapsed / duration);
    const unfurl = round === end ? Math.max(0, Math.min(1, (elapsed - duration) / unfoldMs)) : 0;
    return { round, hold, unfurl };
  }
  return {
    read,
    seek(n: number) {
      round = Math.max(0, Math.min(end, n));
      elapsed = 0;
      return read();
    },
    advance(dt: number) {
      elapsed += Math.min(80, Math.max(0, dt));
      if (round < end && elapsed >= dwell(round, end, size)) {
        elapsed = 0;
        round++;
      }
      return read();
    },
  };
}
