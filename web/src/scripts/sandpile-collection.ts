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

// Mix silhouettes and colors across the two-, three- and four-column layouts.
const layout: [string, keyof typeof palettes][] = [
  ["Torus with six spiral arms", "Ceramic"], ["Compass rose", "Indigo"],
  ["Octagon with four slits", "Ember"], ["Heart", "Berry"],
  ["Punctured disk", "Porcelain"], ["Cylinder with a sine wave", "Coal"],
  ["Eight notches", "Jade"], ["Spoked wheel", "Ceramic"],
  ["Fir tree", "Orchard"], ["Clover with five diamonds", "Berry"],
  ["Möbius strip with a zigzag", "Indigo"], ["Diagonal cross", "Coal"],
  ["Broken ring", "Jade"], ["Sine wave", "Ceramic"],
  ["Four windows and a pinhole", "Ember"], ["Torus with four open rings", "Porcelain"],
  ["Torus with eight holes", "Coal"], ["Lightning bolt", "Indigo"],
  ["Eight petals and a square", "Ceramic"], ["Four pinholes", "Berry"],
  ["Pinwheel", "Ember"], ["Eight round holes", "Jade"],
  ["Octagon", "Porcelain"], ["Möbius strip with an arch", "Coal"],
  ["Four spiral arms", "Indigo"], ["Four disks", "Berry"],
  ["Cylinder with slanted cuts", "Ceramic"], ["Four petals with holes", "Jade"],
  ["Cylinder with two broken rings", "Porcelain"], ["Square", "Ember"],
  ["Twelve-petal ring", "Coal"], ["Punctured diagonal cross", "Indigo"],
  ["Twelve rays", "Orchard"], ["Sixteen windows", "Ceramic"],
  ["Möbius strip with an oval", "Ember"], ["Octagon with paired windows", "Berry"],
  ["Nine round holes", "Jade"], ["Torus with squares and circles", "Coal"],
  ["Shield", "Porcelain"], ["Double spiral", "Ember"],
  ["Parallelogram", "Indigo"], ["Torus with an eight-petal window", "Ceramic"],
  ["Turning slots", "Berry"], ["Four lobes", "Coal"],
  ["Möbius strip with staggered slots", "Porcelain"], ["Eight petals", "Ember"],
  ["Octagon with four diamonds", "Jade"], ["Cylinder with a diagonal slit", "Indigo"],
  ["Clover with four Xs", "Ceramic"], ["Chevron", "Berry"],
  ["Torus with 25 windows", "Coal"], ["Ring", "Porcelain"],
  ["Rounded triangle", "Indigo"], ["Split X", "Ceramic"],
  ["Möbius strip with two circles", "Ember"], ["Battlements", "Jade"],
  ["Torus with a diamond and four slits", "Porcelain"], ["Clock face", "Coal"],
  ["Spade", "Indigo"], ["Five round holes", "Berry"],
  ["Triangle with three diamonds", "Jade"], ["Cylinder with six holes", "Ceramic"],
  ["Butterfly", "Porcelain"], ["Torus with a broken ring", "Coal"],
  ["Four crosses", "Ember"], ["Crescent", "Indigo"],
  ["Möbius strip with squares and a diamond", "Berry"], ["Diamond with four cuts", "Ceramic"],
  ["Cylinder with facing chevrons", "Jade"], ["Branched cross", "Porcelain"],
  ["Disk with five diamonds", "Coal"], ["Punctured square", "Ember"],
  ["Twelve-pointed window", "Indigo"], ["Diamond of slits", "Berry"],
  ["Scooped square", "Ceramic"], ["Möbius strip with three diamonds", "Jade"],
  ["Hourglass", "Coal"], ["Torus with four squares around a circle", "Porcelain"],
  ["Twin diamonds", "Ember"], ["Möbius strip with three circles", "Indigo"],
  ["Square window", "Berry"], ["Teardrop", "Ceramic"],
  ["Cylinder with four diamonds", "Jade"], ["Diamond border", "Coal"],
  ["Bow tie", "Porcelain"], ["Eight-pointed window", "Indigo"],
  ["Three horizontal slots", "Ember"], ["Torus with a cross and four circles", "Ceramic"],
  ["Cylinder with circles and squares", "Coal"], ["Four arrows", "Jade"],
  ["X with eight holes", "Berry"], ["Möbius strip with a chevron", "Porcelain"],
  ["Star with five diamonds", "Ceramic"], ["Torus with four diamonds", "Indigo"],
  ["Arch", "Coal"], ["Four right angles", "Ember"],
  ["Möbius strip with diagonal slits", "Jade"], ["Punctured octagon", "Berry"],
  ["Tapered strip", "Porcelain"], ["Disk with four slots", "Ceramic"],
  ["Asterisk", "Coal"], ["Pointed square window", "Ember"],
  ["Cylinder with four slots", "Indigo"], ["Five petals", "Jade"],
  ["Four off-axis holes", "Berry"], ["Möbius strip with two triangles", "Porcelain"],
  ["Scalloped disk", "Ceramic"], ["Torus with nine windows", "Coal"],
  ["Disk", "Jade"], ["Cross with five diamonds", "Indigo"],
  ["Five pinholes", "Ember"], ["Cylinder with two trapezoids", "Berry"],
  ["Torus with diamonds and circles", "Ceramic"], ["Fan", "Coal"],
  ["Eight radial slots", "Porcelain"], ["Cylinder with three slots", "Jade"],
  ["Forked cross", "Ember"], ["Torus with an X and four circles", "Berry"],
  ["Asterisk window", "Indigo"], ["X with five diamonds", "Ceramic"],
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

// Replay zero plus zero on the same graph as the thumbnail.
export function doubleZero(zero: Uint8Array) {
  return Uint32Array.from(zero, height => 2 * height);
}

// Each finished square is 0,1,2 or 3. Store four squares in each byte.
export function readPile(encoded: string) {
  const data = atob(encoded);
  const cells = new Uint8Array(side * side);
  for (let i = 0; i < cells.length; i++) cells[i] = (data.charCodeAt(i >> 2) >> (2 * (i & 3))) & 3;
  return cells;
}
