// Positions on the illustrated 2 × 2 board. At four grains the slots
// point toward the four neighbors. A fifth grain stays in the middle.
export interface Dot { x: number; y: number }
export function dots(i: number, count: number): Dot[] {
  const x = 66 + i % 2 * 84, y = 54 + Math.floor(i / 2) * 72;
  const center = { x, y };
  if (count === 0) return [];
  if (count === 1) return [center];
  if (count === 2) return [{ x: x - 12, y }, { x: x + 12, y }];
  if (count === 3) return [{ x: x - 12, y: y - 7 }, { x: x + 12, y: y - 7 }, { x, y: y + 14 }];
  const cross = [{ x: x - 25, y }, { x: x + 25, y }, { x, y: y - 23 }, { x, y: y + 23 }];
  if (count === 5) cross.push(center);
  return cross;
}

interface Move {
  start: Dot;
  end: Dot;
  kind: "stay" | "drop" | "pass" | "lose";
}

export function motions(before: Uint32Array, after: Uint32Array, adding: boolean): Move[] {
  const moves: Move[] = [];
  const targets = Array.from(after, (count, i) => dots(i, count));
  function land(start: Dot, i: number, kind: "stay" | "pass") {
    const slots = targets[i];
    const distance = (p: Dot) => (p.x - start.x) ** 2 + (p.y - start.y) ** 2;
    const end = slots.reduce((a, b) => distance(a) < distance(b) ? a : b);
    slots.splice(slots.indexOf(end), 1);
    moves.push({ start, end, kind });
  }
  // Place resting grains first, then assign the arrivals to the free slots.
  before.forEach((height, i) => {
    const rest = adding ? height : height % 4;
    for (const start of dots(i, rest)) land(start, i, "stay");
  });
  if (adding) {
    for (const end of targets.flat()) {
      moves.push({ start: { x: end.x, y: end.y - 67 }, end, kind: "drop" });
    }
    return moves;
  }
  before.forEach((height, i) => {
    if (height < 4) return;
    const directions = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    dots(i, 4).forEach((start, j) => {
      const [dx, dy] = directions[j];
      const x = i % 2 + dx, y = Math.floor(i / 2) + dy;
      if (x < 0 || x > 1 || y < 0 || y > 1) {
        moves.push({ start, end: { x: start.x + 45 * dx, y: start.y + 41 * dy }, kind: "lose" });
      } else land(start, 2 * y + x, "pass");
    });
  });
  return moves;
}
