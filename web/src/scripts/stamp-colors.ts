import { renderRound, roundHits, type RoundRequest } from "./torus-round.ts";

// Swatches and pixels share one scale. Only odd hits leave a mark.
export const hitColors = ["#151649", "#2B4BDA", "#009E89", "#F04A24", "#AD1056"];
const rgb = hitColors.map(hex => parseInt(hex.slice(1), 16));
export const hitIndex = (hits: number) => Math.min(hits >> 1, hitColors.length - 1);

export function colorMark(pixels: Uint8ClampedArray, index: number, hits: number) {
  const ink = rgb[hitIndex(hits)];
  pixels[4 * index] = ink >> 16;
  pixels[4 * index + 1] = (ink >> 8) & 255;
  pixels[4 * index + 2] = ink & 255;
}

export type DisplayRequest = RoundRequest & { color: boolean };

export function renderDisplayRound(request: DisplayRequest) {
  if (!request.color) return renderRound(request);
  const hits = roundHits(request);
  const pixels = new Uint8ClampedArray(4 * hits.length).fill(255);
  let count = 0;
  for (let i = 0; i < hits.length; i++) {
    if (!(hits[i] & 1)) continue;
    colorMark(pixels, i, hits[i]);
    count++;
  }
  return { rgba: pixels.buffer, count };
}
