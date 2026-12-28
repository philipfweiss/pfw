import { palettes } from "./sandpile.ts";
import { outlines } from "./sandpile-outlines.ts";
import { wrapped } from "./sandpile-wrap-designs.ts";
import { captions } from "./sandpile-captions.ts";
import type { Surface } from "./sandpile-wrapped.ts";

export const side = 111;

type Design = {
  name: string;
  surface: Surface;
  mask: (side: number) => Uint8Array;
};

// Choose neighbors by silhouette and color. All eighty experiments start
// with four grains at each site, so only the underlying graph changes.
const layout: [string, keyof typeof palettes][] = [
  ["Torus with eight holes", "Coal"], ["Punctured disk", "Indigo"],
  ["Diagonal cross", "Ceramic"], ["Four pinholes", "Ember"],
  ["Spoked wheel", "Ceramic"], ["Octagon", "Porcelain"],
  ["Cylinder with a round hole", "Orchard"], ["Four petals", "Indigo"],
  ["Square", "Ember"], ["Möbius strip with two diamonds", "Coal"],
  ["Eight-pointed star", "Indigo"], ["Ring", "Ceramic"],
  ["Eight petals", "Porcelain"], ["Four slits", "Orchard"],
  ["Octagon with four holes", "Ceramic"], ["Torus with an X", "Coal"],
  ["Punctured octagon", "Coal"], ["Eight holes", "Ceramic"],
  ["Cylinder with two holes", "Indigo"], ["Triangle", "Ember"],
  ["Möbius strip with two slits", "Orchard"], ["Cross", "Indigo"],
  ["Square window", "Porcelain"], ["Clover", "Ceramic"],
  ["Crescent", "Ceramic"], ["Four crosses", "Ember"],
  ["Diamond", "Coal"], ["Torus with a diamond", "Porcelain"],
  ["Rounded square", "Indigo"], ["Cylinder with a diagonal slit", "Coal"],
  ["Eight spokes", "Ceramic"], ["Four diamonds", "Orchard"],
  ["X window", "Coal"], ["Six petals", "Ceramic"],
  ["Möbius strip with an hourglass", "Ember"], ["Disk with four holes", "Indigo"],
  ["Torus with nine windows", "Ember"], ["Octagonal ring", "Porcelain"],
  ["Notched square", "Orchard"], ["Hourglass", "Ceramic"],
  ["Punctured diagonal cross", "Ceramic"], ["Oval window", "Orchard"],
  ["Astroid", "Indigo"], ["Cylinder with a square window", "Coal"],
  ["Cross window", "Indigo"], ["Möbius strip with two chevrons", "Coal"],
  ["Disk", "Ceramic"], ["Triangular frame", "Ember"],
  ["Hexagon", "Porcelain"], ["Five round holes", "Ceramic"],
  ["Torus with squares and diamonds", "Ember"], ["Scalloped corners", "Orchard"],
  ["Cylinder with slanted cuts", "Coal"], ["Square in a diamond", "Indigo"],
  ["Twin slots", "Orchard"], ["Twin disks", "Ceramic"],
  ["Diamond frame", "Ceramic"], ["Round window", "Ember"],
  ["Kite", "Porcelain"], ["Möbius strip with three windows", "Indigo"],
  ["Four square holes", "Orchard"], ["Torus with a square window", "Coal"],
  ["Ellipse", "Ceramic"], ["Square in a disk", "Ember"],
  ["Chevron", "Indigo"], ["Diagonal slits", "Ceramic"],
  ["Cylinder with a cross", "Orchard"], ["Trapezoid", "Porcelain"],
  ["Torus with four right angles", "Ceramic"], ["Half disk", "Ember"],
  ["Compass holes", "Indigo"], ["Stadium", "Coal"],
  ["Split cross", "Coal"], ["Lens", "Porcelain"],
  ["Four round holes", "Ceramic"], ["Möbius strip with an L", "Orchard"],
  ["Punctured square", "Ember"], ["Torus with four diamonds", "Indigo"],
  ["Diamond window", "Coal"], ["Five pinholes", "Ceramic"],
];

const boards = new Map<string, Design>();
for (const flat of outlines) boards.set(flat.name, { ...flat, surface: "plane" });
for (const curved of wrapped) boards.set(curved.name, curved);

export const collection = layout.map(([name, palette]) => {
  const design = boards.get(name)!;
  return {
    ...design, colors: palettes[palette],
    caption: captions[design.surface === "plane" ? name : design.surface],
  };
});

export function fill(mask: Uint8Array) {
  return Uint32Array.from(mask, site => 4 * site);
}

// Each finished square is 0,1,2 or 3. Store four squares in each byte.
export function readPile(encoded: string) {
  const data = atob(encoded);
  const cells = new Uint8Array(side * side);
  for (let i = 0; i < cells.length; i++) cells[i] = (data.charCodeAt(i >> 2) >> (2 * (i & 3))) & 3;
  return cells;
}
