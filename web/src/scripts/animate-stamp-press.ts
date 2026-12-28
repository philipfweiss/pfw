import { preparePress, type Placement, type PreparedPress, type PressInput } from './stamp-press-frames';
import { colorMark, hitColors, hitIndex } from './stamp-colors';
import type { StampCloseUp } from './stamp-close-up';

interface Options {
  canvas: HTMLCanvasElement;
  closeUp: StampCloseUp;
  source: ArrayBuffer | Uint8ClampedArray;
  cells: number[][];
  size: number;
  operandRound?: number;
  colorRound?: number;
  signal?: AbortSignal;
  onPhase?: (text: string) => void;
}

const numbers = new Intl.NumberFormat('en-US');

function abortError() { return new DOMException('Stamp press cancelled', 'AbortError'); }

function sleep(ms: number, signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return; }
    function cancel() { window.clearTimeout(timer); reject(abortError()); }
    const timer = window.setTimeout(() => { signal?.removeEventListener('abort', cancel); resolve(); }, ms);
    signal?.addEventListener('abort', cancel, { once: true });
  });
}

async function getFrames(input: PressInput, signal?: AbortSignal): Promise<PreparedPress> {
  if (signal?.aborted) throw abortError();
  if (typeof Worker === 'undefined') return preparePress(input);
  let worker: Worker | undefined;
  let abort: (() => void) | undefined;
  try {
    worker = new Worker(new URL('./stamp-press.worker.ts', import.meta.url), { type: 'module' });
    const calculator = worker;
    return await new Promise<PreparedPress>((resolve, reject) => {
      abort = () => reject(abortError());
      signal?.addEventListener('abort', abort, { once: true });
      calculator.onmessage = ({ data }) => resolve(data);
      calculator.onerror = event => { event.preventDefault(); reject(new Error(event.message)); };
      calculator.addEventListener('messageerror', () => reject(new Error('Could not read the stamp frames.')), { once: true });
      calculator.postMessage(input);
    });
  } catch {
    if (signal?.aborted) throw abortError();
  } finally {
    if (abort) signal?.removeEventListener('abort', abort);
    worker?.terminate();
  }
  // A worker that fails to load or reply needn't cost the user the animation.
  return preparePress(input);
}

export async function animateStampPress({ canvas, closeUp, source, cells, size, operandRound = 1, colorRound, signal, onPhase }: Options) {
  const animated = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const press = await getFrames({ source, cells, size, operandRound, animated, colorRound }, signal);
  if (signal?.aborted) throw abortError();
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Could not draw the stamp press.');
  canvas.width = canvas.height = size;
  const raster = context.createImageData(size, size);
  raster.data.fill(255);

  const colorHits = colorRound !== undefined && operandRound === 1;
  const paint = (frame: Placement, stage: 'place' | 'cancel') => {
    const evenGray = stage === 'place' ? 137 : 222;
    const gray = (hits: number) => hits === 0 ? 255 : hits & 1 ? 0 : evenGray;
    for (let i = 0; i < frame.hits.length; i++) {
      const n = frame.hits[i];
      if (colorHits && (n & 1)) {
        colorMark(raster.data, i, n);
      } else {
        raster.data[4 * i] = raster.data[4 * i + 1] = raster.data[4 * i + 2] = gray(n);
      }
    }
    // Powered products store parity on the board and exact counts in the crop.
    // Show those same counts as gray/black in the outlined part of the board.
    const region = press.detail;
    if (operandRound > 1) {
      for (let i = 0; i < frame.detailHits.length; i++) {
        const x = region.x + i % region.width;
        const y = region.y + Math.floor(i / region.width);
        const offset = 4 * (y * size + x);
        raster.data[offset] = raster.data[offset + 1] = raster.data[offset + 2] = gray(frame.detailHits[i]);
      }
    }
    context.putImageData(raster, 0, 0);
    const colors = colorHits ? Array.from(frame.detailHits, n => hitColors[hitIndex(n)]) : undefined;
    closeUp.draw(region, size, stage, frame.detailHits, frame.origin, colors);
  };

  for (const frame of press.placements) {
    paint(frame, 'place');
    const copies = `${numbers.format(frame.placed)} of ${numbers.format(press.total)} ${press.total === 1 ? 'copy' : 'copies'}`;
    onPhase?.(operandRound === 1 ? copies : `${copies} of round ${operandRound}`);
    await sleep(480, signal);
  }
  const last = press.placements.at(-1);
  if (last && press.hasEvenHits) {
    onPhase?.('Gray squares have even hits and clear.');
    await sleep(650, signal);
    paint(last, 'cancel');
    await sleep(450, signal);
  }
  if (signal?.aborted) throw abortError();
  context.putImageData(new ImageData(new Uint8ClampedArray(press.rgba), size, size), 0, 0);
  if (colorRound !== undefined) closeUp.showStill(new Uint8ClampedArray(press.rgba), size, press.detail);
  else closeUp.draw(press.detail, size, 'final', press.detailHits);
  return { rgba: press.rgba, count: press.count };
}
