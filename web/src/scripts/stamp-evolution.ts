import { colorMark } from "./stamp-colors.ts";
import { addStampHits, roundHits } from "./torus-round.ts";

// View the RGBA bytes as native words to write one pixel per assignment.
function palette(color: boolean) {
  const rgba = new Uint8ClampedArray(256 * 4).fill(255);
  for (let hits = 1; hits < 256; hits += 2) {
    if (color) colorMark(rgba, hits, hits);
    else rgba.fill(0, 4 * hits, 4 * hits + 3);
  }
  return new Uint32Array(rgba.buffer);
}

const mono = palette(false);
const colored = palette(true);

// Each call updates the same frame buffer. A seek computes the requested
// power directly, while playback needs only one additional press per frame.
export function evolution(cells: number[][], size: number) {
  if (cells.length > 255) throw new RangeError("The stamp has too many marked cells.");
  const marks = new Uint8Array(size * size);
  const occupied = new Uint8Array(size);
  let hits = new Uint8Array(marks.length);
  const rgba = new Uint8ClampedArray(marks.length * 4);
  const pixels = new Uint32Array(rgba.buffer);
  let current: number | undefined;

  return (round: number, color: boolean) => {
    if (round !== current) {
      if (round === 0) {
        hits.fill(0);
        hits[Math.floor(hits.length / 2)] = 1;
      } else if (current !== undefined && round === current + 1 && round <= size) {
        hits.fill(0);
        addStampHits(cells, marks, occupied, hits);
      } else {
        hits = roundHits({ cells, size, round });
      }
      current = round;
    }

    const ink = color ? colored : mono;
    for (let y = 0; y < size; y++) {
      let any = 0;
      const end = (y + 1) * size;
      for (let i = y * size; i < end; i++) {
        const h = hits[i];
        pixels[i] = ink[h];
        marks[i] = h & 1;
        any |= h;
      }
      occupied[y] = any & 1;
    }
    return rgba;
  };
}
