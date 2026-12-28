// Coordinates are in cells on the 111 × 111 gallery board, with (0, 0) at its center.
type Region = (x: number, y: number) => boolean;
type Outline = { name: string; mask: (n: number) => Uint8Array };

function outline(name: string, inside: Region, hole?: Region): Outline {
  return {
    name,
    mask(n) {
      const center = (n - 1) / 2, scale = 111 / n;
      return Uint8Array.from({ length: n * n }, (_, i) => {
        const x = (i % n - center) * scale;
        const y = (Math.floor(i / n) - center) * scale;
        return +(inside(x, y) && !hole?.(x, y));
      });
    },
  };
}

const { abs, min, max } = Math;
const quadrant = (region: Region): Region => (x, y) => region(abs(x), abs(y));
const octant = (region: Region) => quadrant((x, y) => region(max(x, y), min(x, y)));
const square: Region = () => true;
const octagon = quadrant((x, y) => x + y <= 1.46 * 55.5);
const disk: Region = (x, y) => x * x + y * y <= 55.5 ** 2;
const diagonal = octant((a, b) => a - b <= .53 * 55.5);
const diamond = quadrant((x, y) => x + y <= 55);
const triangle: Region = (x, y) => 2 * abs(x) <= 55 + y;
const center: Region = (x, y) => x === 0 && y === 0;
const petals = (count: number, depth: number) => quadrant((x, y) =>
  Math.hypot(x, y) <= 55.5 - depth * (1 - Math.cos(count * Math.atan2(y, x))));
const fourDisks = (offset: number, radius: number) => quadrant((x, y) =>
  (x - offset) ** 2 + (y - offset) ** 2 <= radius ** 2);
const corners = fourDisks(24, 7);
const compass = (offset: number, radius: number) => octant((a, b) =>
  (a - offset) ** 2 + b * b <= radius ** 2);

const originals: [string, Region][] = [
  ["Square", square], ["Octagon", octagon], ["Disk", disk], ["Diagonal cross", diagonal],
];

export const outlines: Outline[] = [
  ...originals.map(([name, region]) => outline(name, region)),
  ...originals.map(([name, region]) => outline("Punctured " + name.toLowerCase(), region, center)),
  outline("Diamond", diamond),
  outline("Triangle", triangle),
  outline("Kite", (x, y) => abs(x) <= min(1.5 * (y + 55), .75 * (55 - y))),
  outline("Hourglass", quadrant((x, y) => x <= 10 + .7 * y)),
  outline("Ellipse", (x, y) => (x / 55.5) ** 2 + (y / 35) ** 2 <= 1),
  outline("Stadium", quadrant((x, y) => max(0, x - 26) ** 2 + y * y <= 29 ** 2)),
  outline("Half disk", (x, y) => disk(x, y) && x + y <= 0),
  outline("Twin disks", quadrant((x, y) => (x - 24) ** 2 + y * y <= 30 ** 2)),
  outline("Cross", octant((a, b) => b <= 18)),
  outline("Eight spokes", octant((a, b) => disk(a, b) && min(a - b, b) <= 10)),
  outline("Chevron", (x, y) => abs(y + .8 * abs(x) - 29) <= 26),
  outline("Notched square", octant((a, b) => a <= 45 || b >= 20)),
  outline("Four petals", petals(4, 14)),
  outline("Six petals", petals(6, 13)),
  outline("Eight petals", petals(8, 9)),
  outline("Clover", fourDisks(22, 32)),
  outline("Astroid", quadrant((x, y) => x ** (2 / 3) + y ** (2 / 3) <= 55.5 ** (2 / 3))),
  outline("Rounded square", (x, y) => x ** 4 + y ** 4 <= 55.5 ** 4),
  outline("Scalloped corners", quadrant((x, y) => (55.5 - x) ** 2 + (55.5 - y) ** 2 >= 31 ** 2)),
  outline("Eight-pointed star", octant((a, b) => a <= 39 || a + b <= 55)),
  outline("Hexagon", quadrant((x, y) => y <= 46 && 2 * x + y <= 110)),
  outline("Trapezoid", (x, y) => abs(x) <= 37 + .3 * y),
  outline("Crescent", disk, (x, y) => (x - 22) ** 2 + (y + 10) ** 2 <= 47 ** 2),
  outline("Lens", (x, y) => x * x + y * y + 45 * Math.SQRT2 * abs(x - y) <= 55.5 ** 2),

  outline("Round window", square, (x, y) => x * x + y * y <= 9 ** 2),
  outline("Square window", square, octant(a => a <= 17)),
  outline("Diamond window", square, quadrant((x, y) => x + y <= 22)),
  outline("Oval window", square, (x, y) => (x / 32) ** 2 + (y / 6) ** 2 <= 1),
  outline("Four pinholes", square, fourDisks(39, 0)),
  outline("Five pinholes", square, quadrant((x, y) => center(x, y) || (x === 14 && y === 14))),
  outline("Twin slots", square, quadrant((x, y) => abs(x - 37) <= 4 && y <= 30)),
  outline("Four slits", square, octant((a, b) => a === 38 && b <= 33)),
  outline("Cross window", square, octant((a, b) => a <= 23 && b <= 2)),
  outline("X window", square, octant((a, b) => a <= 28 && a - b <= 3)),
  outline("Four round holes", square, fourDisks(35, 16)),
  outline("Four square holes", square, quadrant((x, y) => max(abs(x - 22), abs(y - 22)) <= 10)),
  outline("Four diamonds", square, quadrant((x, y) => abs(x - 31) + abs(y - 31) <= 12)),
  outline("Eight holes", square, octant((a, b) => (a - 23) ** 2 + (b - 10) ** 2 <= 5 ** 2)),
  outline("Compass holes", square, compass(26, 10)),
  outline("Five round holes", square, (x, y) => corners(x, y) || x * x + y * y <= 7 ** 2),
  outline("Ring", disk, (x, y) => x * x + y * y <= 24 ** 2),
  outline("Square in a disk", disk, octant(a => a <= 13)),
  outline("Disk with four holes", disk, fourDisks(27, 7)),
  outline("Diamond frame", diamond, quadrant((x, y) => x + y <= 22)),
  outline("Square in a diamond", diamond, octant(a => a <= 9)),
  outline("Octagonal ring", octagon, (x, y) => x * x + y * y <= 22 ** 2),
  outline("Octagon with four holes", octagon, compass(24, 10)),
  outline("Split cross", square, octant((a, b) => a >= 16 && a <= 38 && b <= 2)),
  outline("Four crosses", square, quadrant((x, y) =>
    max(abs(x - 37), abs(y - 37)) <= 14 && min(abs(x - 37), abs(y - 37)) <= 3)),
  outline("Diagonal slits", square, octant((a, b) => abs(a + b - 52) <= 3 && a - b <= 38)),
  outline("Triangular frame", triangle, (x, y) => 2 * abs(x) <= y + 12 && y <= 34),
  outline("Spoked wheel", disk, octant((a, b) =>
    a * a + b * b >= 14 ** 2 && a * a + b * b <= 43 ** 2 && min(b, a - b) > 3)),
];
