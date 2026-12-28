import type { Sandpile, SquareGrid } from "./sandpile-graph";

// The small example makes five waves. Every unstable site holds exactly
// four grains, so each grain can be followed all the way to its neighbor.
export const radius = .178;
export type Point = { x: number; y: number; z: number };
export type Flight = { start: Point; end: Point; from: number; to: number };
export type Wave = {
  before: Uint32Array;
  after: Uint32Array;
  flights: Flight[];
  topplings: number;
  lost: number;
};

// Rotate the first pile a quarter turn. The two arms of the cross then
// coincide at the center, where two grains from each pile make four.
export function splitPiles(): [Uint32Array, Uint32Array] {
  const vertical = Uint32Array.from("0030001310002000131000300", Number);
  const horizontal = vertical.map((_, i) => vertical[5 * (i % 5) + 4 - Math.floor(i / 5)]);
  return [vertical, horizontal];
}

export function combinedPile() {
  const [a, b] = splitPiles();
  return a.map((v, i) => v + b[i]);
}

export function slots(site: number, count: number, n: number) {
  const x = site % n - (n - 1) / 2;
  const y = Math.floor(site / n) - (n - 1) / 2;
  const r = radius, dy = r / Math.sqrt(3);
  if (count === 0) return [];
  if (count === 1) return [{ x, y, z: r }];
  if (count === 2) return [{ x: x - r, y, z: r }, { x: x + r, y, z: r }];
  const points = [
    { x: x - r, y: y - dy, z: r },
    { x: x + r, y: y - dy, z: r },
    { x, y: y + 2 * dy, z: r },
  ];
  // The fourth sphere rests on an equilateral base of three.
  if (count === 4) points.push({ x, y, z: r * (1 + Math.sqrt(8 / 3)) });
  return points;
}

function distanceSquared(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;
}

export function trace(before: Uint32Array, after: Uint32Array, n: number) {
  const directions = [[-1, 0], [1, 0], [0, 1], [0, -1]];
  const places = Array.from(after, (h, i) => slots(i, h, n));
  const flights: Flight[] = [];
  const record = (start: Point, from: number, to: number, end?: Point) => {
    if (!end) {
      // Give each arrival the nearest available place. Resting grains
      // choose first so that they stay on the floor when a fourth lands.
      const options = places[to];
      let best = 0;
      for (let k = 1; k < options.length; k++) {
        if (distanceSquared(start, options[k]) < distanceSquared(start, options[best])) best = k;
      }
      end = options.splice(best, 1)[0];
    }
    flights.push({ start, end, from, to });
  };
  for (let i = 0; i < before.length; i++) {
    if (before[i] < 4) for (const p of slots(i, before[i], n)) record(p, i, i);
  }
  for (let i = 0; i < before.length; i++) {
    if (before[i] !== 4) continue;
    slots(i, 4, n).forEach((p, k) => {
      const [dx, dy] = directions[k];
      const x = i % n + dx, y = Math.floor(i / n) + dy;
      if (x < 0 || y < 0 || x >= n || y >= n) {
        record(p, i, -1, { x: p.x + dx * 1.3, y: p.y + dy * 1.3, z: -1.75 });
      } else record(p, i, y * n + x);
    });
  }
  // The first grain to pick a slot can cut across a later arrival.
  // Uncross their paths without moving grains already on the floor.
  const arrivals = flights.filter(f => f.to >= 0 && f.from !== f.to);
  for (const a of arrivals) {
    for (const b of arrivals) {
      if (a.to !== b.to || a === b) continue;
      const current = distanceSquared(a.start, a.end) + distanceSquared(b.start, b.end);
      const swapped = distanceSquared(a.start, b.end) + distanceSquared(b.start, a.end);
      if (swapped < current - 1e-10) [a.end, b.end] = [b.end, a.end];
    }
  }
  return flights;
}

// The physics engine supplies the discrete states. Only the paths
// between consecutive states are chosen by the illustration.
export function recordAvalanche(pile: Sandpile<SquareGrid>) {
  const n = pile.graph.size;
  const waves: Wave[] = [];
  let lost = 0;
  while (!pile.stable) {
    const before = pile.cells.slice();
    pile.wave();
    const after = pile.cells.slice();
    const flights = trace(before, after, n);
    lost += flights.filter(f => f.to < 0).length;
    waves.push({ before, after, flights, topplings: pile.topplings, lost });
  }
  return waves;
}

export function position({ start: a, end: b, from, to }: Flight, t: number): Point {
  if (from === to) {
    // Roll into place before the arriving grains land.
    const u = Math.max(0, Math.min(1, (t - .23) / .44));
    const k = u * u * (3 - 2 * u);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z };
  }
  // Rise clear of the base before crossing another grain. The top
  // sphere needs extra clearance at either end of a flight.
  const u = to < 0 ? t : Math.min(1, t / .84);
  const k = u * u * (3 - 2 * u);
  const lift = to < 0 ? (a.z > radius ? 5.6 : 3.4)
    : 1.6 + 4 * ((a.z - radius) * (1 - u) + (b.z - radius) * u);
  const bounce = Math.max(0, (t - .84) / .16);
  const height = a.z + (b.z - a.z) * u + lift * u * (1 - u);
  return {
    x: a.x + (b.x - a.x) * k,
    y: a.y + (b.y - a.y) * k,
    z: height + (to < 0 ? 0 : .18 * bounce * (1 - bounce)),
  };
}
