import { recordRecipe } from "./sandpile-gallery";
import { groupOrder } from "./sandpile-order";
import { sandpileZero, stabilize } from "./sandpile-zero";

export interface Request {
  size: number;
  mask: Uint8Array;
  action: "zero" | "add" | "settle";
  cells?: Uint8Array | Uint32Array;
  zero?: Uint8Array;
}

export interface Frame {
  cells: Uint8Array;
  topplings: number;
}

export function calculate({ size, mask, action, cells, zero }: Request) {
  const frames: Frame[] = [];
  const odometer = new Float64Array(mask.length);
  if (action === "settle") {
    const result = stabilize(size, mask, cells!, undefined, odometer);
    return { result, frames, odometer };
  }
  const identity = zero ?? sandpileZero(size, mask);
  if (action === "zero") return { result: identity, frames, odometer };
  const sum = identity.map((v, i) => v + cells![i]);
  frames.push({ cells: sum, topplings: 0 });
  const result = stabilize(size, mask, sum, (cells, topplings) => {
    // If the sum was already stable, its only frame is the one above.
    if (topplings) frames.push({ cells, topplings });
  }, odometer);
  return { result, frames, odometer };
}

self.onmessage = ({ data }) => {
  if (data.action === "order") return self.postMessage(groupOrder(data.size, data.mask));
  if (data.action === "replay") {
    const frames = recordRecipe(data.size, data.mask, data.cells, data.surface);
    return self.postMessage(frames, { transfer: frames.map(f => f.cells.buffer) });
  }
  const result = calculate(data);
  self.postMessage(result, { transfer: result.frames.map(frame => frame.cells.buffer) });
};
