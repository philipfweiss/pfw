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

// Distance to the closest of three equally spaced centers at -d, 0 and d.
const row = (x: number, d: number) => min(abs(x), abs(abs(x) - d));
const lattice = (x: number) => min(row(x, 16), abs(abs(x) - 32));

export const wrapped: WrappedBoard[] = [
  board("torus", "Torus with eight holes", (x, y) =>
    disk(max(abs(x), abs(y)) - 36, min(abs(x), abs(y)), 7) || disk(abs(x) - 25, abs(y) - 25, 7)),
  board("torus", "Torus with diamonds and circles", (x, y) =>
    diamond(max(abs(x), abs(y)) - 40, min(abs(x), abs(y)), 8) || disk(abs(x) - 19, abs(y) - 17, 3)),
  board("torus", "Torus with an eight-petal window", (x, y) =>
    Math.hypot(x, y) <= 21 + 14 * Math.cos(8 * Math.atan2(y, x))),
  board("torus", "Torus with 25 windows", (x, y) => square(lattice(x), lattice(y), 4)),
  board("torus", "Torus with a broken ring", (x, y) =>
    abs(Math.hypot(x, y) - 35) <= 2 && min(abs(x), abs(y)) > 3),
  board("torus", "Torus with squares and circles", (x, y) =>
    (x * y > 0 ? square : disk)(abs(x) - 34, abs(y) - 33, 14)),
  board("torus", "Torus with a cross and four circles", (x, y) =>
    (max(abs(x), abs(y)) <= 34 && min(abs(x), abs(y)) <= 2) || disk(abs(x) - 39, abs(y) - 39, 8)),
  board("torus", "Torus with six spiral arms", (x, y) => {
    const r = Math.hypot(x, y);
    return r >= 11 && r <= 44 && Math.cos(6 * Math.atan2(y, x) - r / 7) > .1;
  }),
  board("torus", "Torus with a diamond and four slits", (x, y) =>
    (abs(abs(x) + abs(y) - 43) <= 3 && min(abs(x), abs(y)) >= 4) || diamond(x, y, 11)),
  board("torus", "Torus with four squares around a circle", (x, y) =>
    square(abs(x) - 29, abs(y) - 29, 13) || disk(x, y, 5)),
  board("torus", "Torus with an X and four circles", (x, y) =>
    (max(abs(x), abs(y)) <= 40 && abs(abs(x) - abs(y)) <= 7)
    || disk(max(abs(x), abs(y)) - 36, min(abs(x), abs(y)), 6)),
  board("torus", "Torus with four open rings", (x, y) =>
    abs(Math.hypot(abs(x) - 26, abs(y) - 21) - 16) <= 3 && max(abs(x), abs(y)) > 18),
  board("torus", "Torus with nine windows", (x, y) => square(row(x, 37), row(y, 37), 5)),
  board("torus", "Torus with four diamonds", (x, y) => diamond(abs(x) - 28, abs(y) - 28, 20)),

  board("cylinder", "Cylinder with six holes", (x, y) => disk(row(x, 25), abs(y) - 18, 5)),
  board("cylinder", "Cylinder with two broken rings", (x, y) =>
    abs(Math.hypot(abs(x) - 26, y) - 17) <= 3 && abs(y) > 2),
  board("cylinder", "Cylinder with facing chevrons", (x, y) =>
    abs(abs(x) + abs(y) - 41) <= 4 && abs(x) > 7),
  board("cylinder", "Cylinder with a sine wave", (x, y) =>
    abs(x) <= 43 && abs(y - 31 * Math.sin(x / 8)) <= 4),
  board("cylinder", "Cylinder with four diamonds", (x, y) =>
    diamond(max(abs(x), abs(y)) - 40, min(abs(x), abs(y)), 6)),
  board("cylinder", "Cylinder with three slots", (x, y) => row(x, 26) <= 5 && abs(y) <= 10),
  board("cylinder", "Cylinder with circles and squares", (x, y) =>
    disk(abs(x) - 23, y, 14) || square(x, abs(y) - 24, 11)),
  board("cylinder", "Cylinder with four slots", (x, y) =>
    (abs(abs(x) - 31) <= 2 && abs(y) <= 12) || (abs(abs(y) - 35) <= 6 && abs(x) <= 27)),
  board("cylinder", "Cylinder with two trapezoids", (x, y) =>
    abs(x) >= 11 && abs(x) <= 32 && abs(y) <= abs(x) - 2),
  board("cylinder", "Cylinder with a diagonal slit", (x, y) =>
    abs(x - y) < 7 && max(abs(x), abs(y)) < 40),
  board("cylinder", "Cylinder with slanted cuts", (x, y) =>
    abs(y - 2 * abs(x) + 55) < 6 && abs(x) > 9 && abs(x) < 45),

  board("mobius", "Möbius strip with three circles", (x, y) =>
    disk(abs(x) - 36, y - 29, 12) || disk(x, y + 29, 13)),
  board("mobius", "Möbius strip with a chevron", (x, y) =>
    abs(y - abs(x) + 12) <= 7 && abs(x) < 48),
  board("mobius", "Möbius strip with an oval", (x, y) =>
    (x / 34) ** 2 + ((y - 14) / 10) ** 2 <= 1),
  board("mobius", "Möbius strip with diagonal slits", (x, y) =>
    abs(x - y) <= 4 && max(abs(x), abs(y)) <= 45 && min(abs(x), abs(y)) >= 11),
  board("mobius", "Möbius strip with staggered slots", (x, y) =>
    (abs(x) <= 13 && abs(y - 17) <= 19) || (abs(abs(x) - 34) <= 6 && abs(y + 12) <= 25)),
  board("mobius", "Möbius strip with squares and a diamond", (x, y) =>
    square(x - 34, y - 21, 12) || square(x + 23, y + 31, 14) || diamond(x, y, 18)),
  board("mobius", "Möbius strip with a zigzag", (x, y) =>
    abs(y - 2 * abs(abs(x) - 17) + 19) <= 7 && abs(x) < 46),
  board("mobius", "Möbius strip with two circles", (x, y) =>
    x * y > 0 && disk(abs(x) - 35, abs(y) - 21, 12)),
  board("mobius", "Möbius strip with an arch", (x, y) =>
    abs(Math.hypot(x, y - 16) - 39) <= 5 && y <= 19),
  board("mobius", "Möbius strip with three diamonds", (x, y) => diamond(row(x, 23), y - 12, 7)),
  board("mobius", "Möbius strip with two triangles", (x, y) =>
    abs(x) < abs(y) - 5 && abs(y) < 37 && y > -24),
];
