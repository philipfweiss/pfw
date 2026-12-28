import type { Surface } from "./sandpile-wrapped.ts";

type WrappedBoard = {
  name: string;
  surface: Exclude<Surface, "plane">;
  mask: (n: number) => Uint8Array;
};

const { abs, min, max } = Math;
const disk = (x: number, y: number, r: number) => x * x + y * y <= r * r;
const square = (x: number, y: number, r: number) => max(abs(x), abs(y)) <= r;
const diamond = (x: number, y: number, r: number) => abs(x) + abs(y) <= r;

// Coordinates are centered on the gallery's 111 × 111 grid. The mask records
// the holes. The graph determines which edges join and which drain.
function board(
  surface: WrappedBoard["surface"], name: string,
  cut: (x: number, y: number) => boolean,
): WrappedBoard {
  return {
    name, surface,
    mask(n) {
      const coord = (i: number) => (i - (n - 1) / 2) * 111 / n;
      const mask = Uint8Array.from({ length: n * n }, (_, i) =>
        cut(coord(i % n), coord(Math.floor(i / n))) ? 0 : 1);
      // A coarse preview may miss every hole between cell centers.
      if (surface === "torus" && !mask.includes(0)) mask[Math.floor(mask.length / 2)] = 0;
      return mask;
    },
  };
}

export const wrapped: WrappedBoard[] = [
  board("torus", "Torus with eight holes", (x, y) =>
    disk(max(abs(x), abs(y)) - 36, min(abs(x), abs(y)), 7) || disk(abs(x) - 25, abs(y) - 25, 7)),
  board("cylinder", "Cylinder with a round hole", (x, y) => disk(x, y, 20)),
  board("mobius", "Möbius strip with two diamonds", (x, y) =>
    x * y > 0 && diamond(abs(x) - 27, abs(y) - 25, 19)),
  board("torus", "Torus with an X", (x, y) =>
    max(abs(x), abs(y)) <= 37 && abs(abs(x) - abs(y)) <= 5),
  board("cylinder", "Cylinder with two holes", (x, y) => disk(abs(x) - 28, y, 13)),
  board("mobius", "Möbius strip with two slits", (x, y) =>
    abs(abs(x) - 28) < 5 && y > -33 && y < 12),
  board("torus", "Torus with a diamond", (x, y) => diamond(x, y, 24)),
  board("cylinder", "Cylinder with a diagonal slit", (x, y) =>
    abs(x - y) < 7 && max(abs(x), abs(y)) < 40),
  board("mobius", "Möbius strip with an hourglass", (x, y) =>
    abs(x) < abs(y) - 5 && abs(y) < 37 && y > -24),
  board("torus", "Torus with nine windows", (x, y) => {
    const distance = (v: number) => min(abs(v), abs(abs(v) - 37));
    return square(distance(x), distance(y), 5);
  }),
  board("cylinder", "Cylinder with a square window", (x, y) => square(x, y, 15)),
  board("mobius", "Möbius strip with two chevrons", (x, y) =>
    abs(y - 2 * abs(abs(x) - 27) + 30) <= 5 && abs(x) < 45 && abs(x) > 8),
  board("torus", "Torus with squares and diamonds", (x, y) =>
    (x * y > 0 ? square : diamond)(abs(x) - 27, abs(y) - 27, 12)),
  board("cylinder", "Cylinder with slanted cuts", (x, y) =>
    abs(y - 2 * abs(x) + 55) < 6 && abs(x) > 9 && abs(x) < 45),
  board("mobius", "Möbius strip with three windows", (x, y) =>
    square(x - 28, y - 22, 12) || square(x + 28, y + 22, 12) || square(x, y, 12)),
  board("torus", "Torus with a square window", (x, y) => square(x, y, 17)),
  board("cylinder", "Cylinder with a cross", (x, y) =>
    max(abs(x), abs(y)) < 40 && min(abs(x), abs(y)) < 6),
  board("torus", "Torus with four right angles", (x, y) =>
    square(abs(x) - 30, abs(y) - 30, 14) && max(abs(x), abs(y)) > 38),
  board("mobius", "Möbius strip with an L", (x, y) =>
    abs(x) < 29 && abs(y) < 29 && (x < -19 || y > 19)),
  board("torus", "Torus with four diamonds", (x, y) => diamond(abs(x) - 28, abs(y) - 28, 20)),
];
