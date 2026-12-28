import { recordPour } from "./sandpile-pour";

export function openingFrames() {
  // Beyond 255 grains the central stack is taller than the viewport.
  // Retain its exact height separately while keeping the map in bytes.
  return recordPour(255, 100_000, ({ cells, topplings }) => {
    const heights = new Uint8Array(cells.length);
    for (let i = 0; i < cells.length; i++) heights[i] = Math.min(255, cells[i]);
    return { cells: heights, center: cells[32512], topplings };
  });
}

self.onmessage = () => {
  const frames = openingFrames();
  self.postMessage(frames, { transfer: frames.map(f => f.cells.buffer) });
};
