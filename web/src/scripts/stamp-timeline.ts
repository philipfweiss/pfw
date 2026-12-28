// Hold the first few presses long enough to follow each copy. The clock
// never skips to catch up after a slow frame or a backgrounded tab.
export const unfoldMs = 3800;
export const copiesSettled = .82;
export function showCopies(round: number, marks: number) {
  return round === 1 || (round === 2 && marks <= 12);
}

export function dwell(round: number, end: number, size: number, marks = 8) {
  if (round === 0) return 1300;
  if (round === 1) return 2400;
  if (showCopies(round, marks)) return 1600 + 700 * marks;
  if (round === end) return 1500;
  return Math.max(60, 175 * Math.sqrt(127 / size)) + 1250 * Math.exp((3 - round) / 3);
}

export function timeline(end: number, size: number, marks = 8) {
  let round = 0;
  let elapsed = 0;
  function read() {
    const duration = dwell(round, end, size, marks);
    const hold = Math.min(1, elapsed / duration);
    const unfurl = round === end ? Math.max(0, Math.min(1, (elapsed - duration) / unfoldMs)) : 0;
    return { round, hold, unfurl };
  }
  return {
    read,
    seek(n: number, settled = false) {
      round = Math.max(0, Math.min(end, n));
      elapsed = settled && showCopies(round, marks) ? copiesSettled * dwell(round, end, size, marks) : 0;
      return read();
    },
    advance(dt: number) {
      elapsed += Math.min(80, Math.max(0, dt));
      if (round < end && elapsed >= dwell(round, end, size, marks)) {
        elapsed = 0;
        round++;
      }
      return read();
    },
  };
}
