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
const octagon = (span: number) => quadrant((x, y) => x + y <= span);
const disk: Region = (x, y) => x * x + y * y <= 55.5 ** 2;
const diagonal = octant((a, b) => a - b <= .53 * 55.5);
const diamond = quadrant((x, y) => x + y <= 55);
const triangle: Region = (x, y) => 2 * abs(x) <= 55 + y;
const center: Region = (x, y) => x === 0 && y === 0;
const roundHole = (x: number, y: number, radius: number) => x * x + y * y <= radius * radius;
const star = octant((a, b) => a <= 37 || a + b <= 55);
const lobes = quadrant((x, y) => roundHole(x - 23, y - 23, 32));
const wideX = octant((a, b) => a - b <= 31);

// The second cosine changes the width of each petal without moving its tip.
function petals(count: number, depth: number, width = 0): Region {
  return (x, y) => {
    const angle = count * Math.atan2(y, x);
    return Math.hypot(x, y) <= 55.5 - depth * (1 - Math.cos(angle)) - width * (1 - Math.cos(2 * angle));
  };
}

const originals: [string, Region][] = [
  ["Square", square], ["Octagon", octagon(81)], ["Disk", disk], ["Diagonal cross", diagonal],
];

export const outlines: Outline[] = [
  ...originals.map(([name, region]) => outline(name, region)),
  ...originals.map(([name, region]) => outline("Punctured " + name.toLowerCase(), region, center)),

  outline("Eight notches", octant((a, b) => a <= 46 || abs(b - 37) > 4)),
  outline("Scooped square", octant((a, b) => (a - 66) ** 2 + b * b >= 21 ** 2)),
  outline("Four arrows", octant((a, b) => b <= 12 || (a >= 34 && a + b <= 60))),
  outline("Branched cross", octant((a, b) => b <= 17 || (a >= 36 && a <= 46 && b <= 30))),
  outline("Battlements", octant((a, b) => a <= 48 || b % 24 < 10)),
  outline("Four lobes", octant((a, b) => (a - 37) ** 2 + b * b <= 22 ** 2 || a + b <= 29)),
  outline("Scalloped disk", octant((a, b) => disk(a, b) && (a - 46) ** 2 + (b - 14) ** 2 >= 13 ** 2)),
  outline("Compass rose", octant((a, b) => a + 2.2 * b <= 55 || (a <= 50 && a - b <= 28))),
  outline("Bow tie", quadrant((x, y) => y <= 12 + .81 * x && x + y <= 68)),
  outline("Hourglass", quadrant((x, y) => x <= 17 + .88 * y && x * x + y * y <= 59 ** 2)),
  outline("Four disks", quadrant((x, y) =>
    (x - 29) ** 2 + (y - 26) ** 2 <= 22 ** 2 || (x <= 7 && y <= 32))),
  outline("Shield", (x, y) => abs(x) <= 48 && y <= 55 - .92 * abs(x) && y >= .09 * abs(x) - 55),
  outline("Fan", (x, y) => x * x + (y - 17) ** 2 <= 72 ** 2 && abs(x) + y <= 55),
  outline("Spade", (x, y) =>
    (abs(x) - 26) ** 2 + (y - 4) ** 2 <= 23 ** 2 || abs(x) <= min(y + 55, 11 + abs(y - 25) / 2)),
  outline("Fir tree", (x, y) => abs(x) <= max(7, (y + 55) * .27 + (y + 55) % 33 - 10)),
  outline("Chevron", (x, y) => abs(y + 1.29 * abs(x) - 26) <= 28),
  outline("Tapered strip", (x, y) => disk(x, y) && abs(y - 1.01 * x) <= 32 + .22 * x),
  outline("Parallelogram", (x, y) => abs(x + .26 * y) <= 32),
  outline("Teardrop", (x, y) => x * x + (y - 20) ** 2 <= 43 ** 2 || (y <= 0 && abs(x) <= .54 * (y + 55))),
  outline("Arch", (x, y) =>
    x * x + min(0, y) ** 2 <= 55 ** 2 && x * x + (max(0, 28 - y) * 1.31) ** 2 >= 20 ** 2),
  outline("Sine wave", (x, y) => abs(y - 16 * Math.sin(x / 13)) <= 17),
  outline("Lightning bolt", (x, y) => abs(x + 1.14 * y - Math.sign(y) * 18) <= 24),
  outline("Rounded triangle", petals(3, 5.7, 2.8)),
  outline("Five petals", petals(5, 14.9, -.9)),
  outline("Eight petals", petals(8, 14.4, -.6)),
  outline("Twelve rays", petals(12, 18, 4.7)),
  outline("Pinwheel", (x, y) => {
    const radius = Math.hypot(x, y);
    return radius <= 55.5 - 17 * (1 - Math.cos(5 * Math.atan2(y, x) + radius / 9));
  }),
  outline("Heart", (x, y) => (abs(x) - 21) ** 2 + (y + 21) ** 2 <= 31 ** 2 || (y >= 0 && abs(x) <= 55 - y)),
  outline("Crescent", (x, y) => disk(x, y) && (x - 22) ** 2 + (y + 13) ** 2 >= 35 ** 2),
  outline("Forked cross", octant((a, b) => b <= 8 + .28 * a && a - b <= 48)),
  outline("Asterisk", octant((a, b) => a <= 19 || (min(b, a - b) <= 8 && a + b <= 84))),
  outline("Butterfly", quadrant((x, y) => y <= 21 + 1.01 * x && x + y <= 94)),

  outline("Four pinholes", square, quadrant((x, y) => x === 39 && y === 39)),
  outline("Five pinholes", square, quadrant((x, y) => center(x, y) || (x === 14 && y === 14))),
  outline("Ring", disk, (x, y) => roundHole(x, y, 24)),
  outline("Square window", square, octant(a => a <= 17)),

  outline("Four windows and a pinhole", square, quadrant((x, y) =>
    center(x, y) || max(abs(x - 26), abs(y - 26)) <= 13)),
  outline("Five round holes", square, quadrant((x, y) =>
    roundHole(x - 16, y - 16, 10) || roundHole(x, y, 1))),
  outline("Eight round holes", square, octant((a, b) => roundHole(a - 38, b - 15, 8))),
  outline("Disk with five diamonds", disk, octant((a, b) => min(a, abs(a - 42)) + b <= 5)),
  outline("Eight-pointed window", disk, (x, y) =>
    Math.hypot(x, y) <= 28 - 6.82 * (1 + Math.cos(8 * Math.atan2(y, x)))),
  outline("Octagon with paired windows", octagon(80), octant((a, b) =>
    max(abs(a - 41), abs(b - 9)) <= 8)),
  outline("Octagon with four diamonds", octagon(80), quadrant((x, y) =>
    abs(x - 18) + abs(y - 18) <= 12 || x + y <= 1)),
  outline("Star with five diamonds", star, octant((a, b) => abs(a - 39) + b <= 11 || a + b <= 5)),
  outline("Clover with five diamonds", lobes, octant((a, b) => abs(a - 39) + b <= 5 || a + b <= 12)),
  outline("Twelve-pointed window", lobes, (x, y) =>
    Math.hypot(x, y) <= 25 - 6.82 * (1 + Math.cos(12 * Math.atan2(y, x)))),
  outline("Nine round holes", square, (x, y) => {
    const distance = (v: number) => min(abs(v), abs(abs(v) - 35));
    return roundHole(distance(x), distance(y), 12);
  }),
  outline("Four crosses", square, quadrant((x, y) => {
    const u = abs(x - 24), v = abs(y - 24);
    return max(u, v) <= 17 && min(u, v) <= 3;
  })),
  outline("Four spiral arms", square, (x, y) => {
    const r = Math.hypot(x, y);
    return r > 24 && r < 48 && Math.cos(4 * Math.atan2(y, x) - r / 9) > .15;
  }),
  outline("Spoked wheel", disk, octant((a, b) => {
    const r = Math.hypot(a, b);
    return r >= 17 && r <= 47 && min(a - b, b) >= 6;
  })),
  outline("Disk with four slots", disk, octant((a, b) => a >= 12 && a <= 40 && b <= 7)),
  outline("Broken ring", disk, octant((a, b) => {
    const r = Math.hypot(a, b);
    return r >= 32 && r <= 44 && a - b >= 6;
  })),
  outline("Eight petals and a square", petals(8, 8), octant((a, b) => a <= 11 || roundHole(a - 29, b, 8))),
  outline("Twelve-petal ring", petals(12, 8), octant((a, b) =>
    roundHole(a, b, 18) || roundHole(a - 36, b, 6))),
  outline("Octagon with four slits", octagon(80), octant((a, b) => abs(a - 38) <= 2 && b <= 24)),
  outline("Clover with four Xs", lobes, quadrant((x, y) => {
    const u = abs(x - 19), v = abs(y - 19);
    return max(u, v) <= 15 && abs(u - v) <= 2;
  })),
  outline("Clock face", disk, octant((a, b) =>
    roundHole(a, b, 5) || roundHole(a - 30, min(b, abs(b - 16)), 4))),
  outline("Diamond border", square, octant((a, b) =>
    abs(a - 46) + min(b, abs(b - 29), abs(b - 46)) <= 8 || abs(a - 13) + abs(b - 13) <= 8)),
  outline("Sixteen windows", square, quadrant((x, y) => {
    const distance = (v: number) => min(abs(v - 15), abs(v - 34));
    return max(distance(x), distance(y)) <= 5;
  })),
  outline("Turning slots", square, (x, y) => {
    const [u, v] = x * y > 0 ? [abs(x), abs(y)] : [abs(y), abs(x)];
    return abs(u - 38) <= 2 && v >= 9 && v <= 50;
  }),
  outline("Diamond of slits", square, octant((a, b) => abs(a + b - 54) <= 14 && a - b <= 36 && b >= 2)),
  outline("Four right angles", square, octant((a, b) => a > 34 && a <= 40 && b >= 21)),
  outline("Diamond with four cuts", diamond, octant((a, b) => a + b <= 26 && b >= 5 && a + b >= 12)),
  outline("Pointed square window", square, octant((a, b) => a <= 32 || a + b <= 37)),
  outline("Twin diamonds", disk, quadrant((x, y) => abs(x - 30) + y <= 18)),
  outline("Double spiral", disk, (x, y) => {
    const r = Math.hypot(x, y);
    return r >= 6 && r <= 44 && Math.cos(2 * Math.atan2(y, x) - .18 * r) > .16;
  }),
  outline("Three horizontal slots", square, quadrant((x, y) =>
    (x <= 37 && abs(y - 31) <= 5) || (x <= 4 && y <= 5))),
  outline("Split X", square, octant((a, b) => a <= 37 && a - b < 6 && b > 5)),
  outline("Four petals with holes", petals(4, 12), octant((a, b) => roundHole(a - 39, b, 4))),
  outline("Cross with five diamonds", octant((a, b) => b <= 21),
    octant((a, b) => min(a, abs(a - 32)) + b <= 12)),
  outline("Triangle with three diamonds", triangle, (x, y) =>
    abs(abs(x) - 21) + abs(y - 30) <= 13 || abs(x) + abs(y) <= 13),
  outline("Asterisk window", disk, octant((a, b) => (a <= 34 && a - b <= 4) || (a <= 44 && b <= 3))),
  outline("Four off-axis holes", disk, (x, y) =>
    x * y > 0 ? roundHole(abs(x) - 23, abs(y) - 10, 7) : roundHole(abs(y) - 23, abs(x) - 10, 7)),
  outline("X with five diamonds", wideX,
    quadrant((x, y) => abs(x - 26) + abs(y - 26) <= 11 || x + y <= 8)),
  outline("Eight radial slots", (x, y) => x ** 4 + y ** 4 <= 55.5 ** 4, octant((a, b) =>
    a <= 25 && ((a - b <= 6 && b > 9) || (b <= 6 && a > 9)))),
  outline("X with eight holes", wideX,
    quadrant((x, y) => roundHole(x - 31, y - 31, 12) || roundHole(x - 43, y - 43, 2))),
];
