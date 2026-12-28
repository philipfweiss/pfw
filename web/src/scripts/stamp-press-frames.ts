import { forEachMark, multiplyRowsByRound, rasterizeRows } from './torus-round.ts';
import { renderDisplayRound } from './stamp-colors.ts';

export interface PressInput {
  colorRound?: number;
  source: ArrayBuffer | Uint8ClampedArray;
  cells: number[][];
  size: number;
  animated: boolean;
  operandRound?: number;
}

interface BoardPlacement {
  // Base-stamp frames retain hit counts; powered-stamp frames retain odd hits.
  hits: Uint8Array<ArrayBuffer>;
  placed: number;
  origin?: number;
}

export interface Placement extends BoardPlacement {
  // Exact cumulative hits, row-major in the close-up, for either kind of stamp.
  detailHits: Uint32Array<ArrayBuffer>;
}

export interface DetailRegion { x: number; y: number; width: number }
interface Bounds { left: number; top: number; right: number; bottom: number }

function emptyBounds(size: number): Bounds {
  return { left: size, top: size, right: -1, bottom: -1 };
}

function include(box: Bounds, x: number, y: number) {
  box.left = Math.min(box.left, x);
  box.right = Math.max(box.right, x);
  box.top = Math.min(box.top, y);
  box.bottom = Math.max(box.bottom, y);
}

function compact(box: Bounds) {
  return box.right >= box.left && Math.max(box.right - box.left, box.bottom - box.top) <= 10;
}

function detailRegion(box: Bounds, size: number, anchor: number): DetailRegion {
  const close = compact(box);
  const width = Math.min(size, close ? Math.max(9, box.right - box.left + 3, box.bottom - box.top + 3) : 11);
  const center = Math.floor(size / 2);
  const x = close ? (box.left + box.right) / 2 : anchor < 0 ? center : anchor % size;
  const y = close ? (box.top + box.bottom) / 2 : anchor < 0 ? center : Math.floor(anchor / size);
  return {
    x: Math.max(0, Math.min(Math.round(x - (width - 1) / 2), size - width)),
    y: Math.max(0, Math.min(Math.round(y - (width - 1) / 2), size - width)),
    width,
  };
}

function distanceToCenter(x: number, y: number, size: number) {
  const center = Math.floor(size / 2);
  return (x - center) ** 2 + (y - center) ** 2;
}

// Canvas color management may return nearly white background pixels.
export function isBlank(rgba: Uint8ClampedArray, index: number) {
  const p = index * 4;
  return rgba[p] > 245 && rgba[p + 1] > 245 && rgba[p + 2] > 245;
}

export function selectDetailRegion(rgba: Uint8ClampedArray, size: number): DetailRegion {
  const box = emptyBounds(size);
  let nearest = -1, distance = Infinity;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const index = y * size + x;
      if (isBlank(rgba, index)) continue;
      include(box, x, y);
      const d = distanceToCenter(x, y, size);
      if (d < distance) { distance = d; nearest = index; }
    }
  }
  return detailRegion(box, size, nearest);
}

function cropHits(hits: Uint8Array, size: number, detail: DetailRegion) {
  const crop = new Uint32Array(detail.width ** 2);
  for (let y = 0; y < detail.width; y++) {
    const start = (detail.y + y) * size + detail.x;
    crop.set(hits.subarray(start, start + detail.width), y * detail.width);
  }
  return crop;
}

function packRows(rows: bigint[], stride: number) {
  const words = new Uint32Array(rows.length * stride);
  for (let y = 0; y < rows.length; y++) {
    let row = rows[y];
    for (let offset = y * stride; row !== 0n; offset++, row >>= 32n) {
      words[offset] = Number(row & 0xffffffffn);
    }
  }
  return words;
}

interface Batch { rows: bigint[]; count: number }

// In a cell t the number of hits is the intersection size of the origins and
// t - operand. Pack these sets in 32-bit words so dense inputs need no loop
// over pairs of marked cells.
function poweredDetailHits(batches: Batch[], reflected: bigint[], detail: DetailRegion) {
  const size = reflected.length;
  const stride = Math.ceil(size / 32);
  const width = BigInt(size);
  const mask = (1n << width) - 1n;
  const origins = batches.map(batch => packRows(batch.rows, stride));
  const snapshots = batches.map(() => new Uint32Array(detail.width ** 2));
  for (let x = 0; x < detail.width; x++) {
    const shift = BigInt(detail.x + x);
    const stencil = packRows(reflected.map(row => ((row << shift) & mask) | (row >> (width - shift))), stride);
    for (let y = 0; y < detail.width; y++) {
      const targetY = detail.y + y;
      let cumulative = 0;
      for (let batch = 0; batch < batches.length; batch++) {
        const source = origins[batch];
        let right = (size - targetY) % size * stride;
        for (let left = 0; left < source.length; left++) {
          // Count the common set bits of the two aligned words.
          let matches = source[left] & stencil[right];
          matches -= (matches >>> 1) & 0x55555555;
          matches = (matches & 0x33333333) + ((matches >>> 2) & 0x33333333);
          cumulative += Math.imul((matches + (matches >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
          if (++right === stencil.length) right = 0;
        }
        snapshots[batch][y * detail.width + x] = cumulative;
      }
    }
  }
  return snapshots;
}

function prepareRoundProduct(rgba: Uint8ClampedArray, cells: number[][], size: number, round: number, animated: boolean) {
  // Each batch contains a disjoint set of source marks. Multiply the whole
  // batch by F^round using its binary factors, then XOR the partial products.
  const batches = Array.from({ length: animated ? 4 : 1 }, () => ({
    rows: Array<bigint>(size).fill(0n),
    count: 0,
  }));
  const bits = Array.from({ length: size }, (_, x) => 1n << BigInt(x));
  let total = 0, firstX = 0, firstY = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (rgba[(y * size + x) * 4] !== 0) continue;
      if (total === 0) { firstX = x; firstY = y; }
      const batch = batches[total % batches.length];
      batch.rows[y] |= bits[x];
      batch.count++;
      total++;
    }
  }

  const product = Array<bigint>(size).fill(0n);
  const frames: BoardPlacement[] = [];
  const active = batches.filter(batch => batch.count > 0);
  let placed = 0;
  for (const batch of active) {
    const contribution = multiplyRowsByRound(batch.rows, cells, round);
    for (let y = 0; y < size; y++) product[y] ^= contribution[y];
    placed += batch.count;
    if (animated) {
      const hits = new Uint8Array(size * size);
      forEachMark(product, index => { hits[index] = 1; });
      frames.push({ hits, placed });
    }
  }

  const result = rasterizeRows(product);
  let detail = selectDetailRegion(new Uint8ClampedArray(result.rgba), size);
  let snapshots: Uint32Array<ArrayBuffer>[] = [];
  if (total && cells.length) {
    const origin = Array<bigint>(size).fill(0n);
    origin[0] = 1n;
    const reflected = multiplyRowsByRound(origin, cells.map(([x, y]) => [-x, -y]), round);
    if (!result.count) {
      // In a fully cancelled board, locate a true deposit near the center.
      // Inspect one entire copy, then one marked offset at every origin.
      let nearest = -1, distance = Infinity;
      let sampleOffset = -1;
      const visit = (x: number, y: number) => {
        const d = distanceToCenter(x, y, size);
        if (d < distance) { distance = d; nearest = y * size + x; }
      };
      forEachMark(reflected, index => {
        if (sampleOffset < 0) sampleOffset = index;
        visit((firstX - index % size + size) % size, (firstY - Math.floor(index / size) + size) % size);
      });
      if (sampleOffset >= 0) {
        const dx = sampleOffset % size, dy = Math.floor(sampleOffset / size);
        for (const batch of active) {
          forEachMark(batch.rows, index => {
            visit((index % size - dx + size) % size, (Math.floor(index / size) - dy + size) % size);
          });
        }
      }
      detail = detailRegion(emptyBounds(size), size, nearest);
    }
    snapshots = poweredDetailHits(active, reflected, detail);
  }
  const detailHits = snapshots.at(-1) ?? new Uint32Array(detail.width ** 2);
  const placements: Placement[] = frames.map((frame, i) => ({ ...frame, detailHits: snapshots[i] ?? detailHits }));
  const hasEvenHits = detailHits.some(value => value > 0 && value % 2 === 0);
  return { placements, total, ...result, hasEvenHits, detail, detailHits };
}

export function preparePress(input: PressInput) {
  const result = binaryPress(input);
  if (input.colorRound !== undefined) {
    // A jump by several rounds and a direct visit must have identical colors.
    const { cells, size, colorRound: round } = input;
    result.rgba = renderDisplayRound({ id: 0, cells, size, round, color: true }).rgba;
  }
  return result;
}

function binaryPress({ source, cells, size, animated, operandRound = 1 }: PressInput) {
  const rgba = source instanceof Uint8ClampedArray ? source : new Uint8ClampedArray(source);
  const length = size * size;
  if (rgba.length !== 4 * length) throw new Error('The source board dimensions do not match.');
  if (!Number.isInteger(operandRound) || operandRound < 1 || operandRound > size) {
    throw new RangeError('Choose a stamp round within the selected board size.');
  }
  if (operandRound > 1) return prepareRoundProduct(rgba, cells, size, operandRound, animated);
  // Distinct offsets on these tori put at most one hit per offset on any cell.
  if (cells.length > 255) throw new Error('The stamp has too many marked cells.');
  const origins = new Uint32Array(length);
  let total = 0;
  for (let i = 0; i < length; i++) {
    if (rgba[4 * i] === 0) origins[total++] = i;
  }

  // A frame deposits entire translated stamps. Interleave the origins on
  // large boards to keep each batch distributed across the pattern.
  const offsets = cells.map(([x, y]) => [((x % size) + size) % size, ((y % size) + size) % size]);
  const batches = animated ? (total <= 6 ? Math.max(total, 1) : 4) : 1;
  const hits = new Uint8Array(length);
  const frames: BoardPlacement[] = [];
  let placed = 0;
  for (let batch = 0; batch < batches; batch++) {
    const previouslyPlaced = placed;
    for (let index = batch; index < total; index += batches) {
      const origin = origins[index];
      const x = origin % size;
      const y = Math.floor(origin / size);
      for (const [dx, dy] of offsets) {
        const column = x + dx;
        const row = y + dy;
        hits[(row >= size ? row - size : row) * size + (column >= size ? column - size : column)]++;
      }
      placed++;
    }
    if (animated) frames.push({
      hits: batch === batches - 1 ? hits : hits.slice(),
      placed,
      origin: placed - previouslyPlaced === 1 ? origins[batch] : undefined,
    });
  }

  let count = 0;
  let hasEvenHits = false;
  const endBox = emptyBounds(size);
  const hitBox = emptyBounds(size);
  let nearest = -1, best = Infinity;
  const result = new Uint8ClampedArray(4 * length).fill(255);
  for (let i = 0; i < length; i++) {
    if (!hits[i]) continue;
    const x = i % size, y = Math.floor(i / size);
    include(hitBox, x, y);
    // Favor an overlap within a few cells of the most central deposit.
    const score = distanceToCenter(x, y, size) + (hits[i] === 1 ? 25 : 0);
    if (score < best) { best = score; nearest = i; }
    if (hits[i] & 1) {
      result[4 * i] = result[4 * i + 1] = result[4 * i + 2] = 0;
      include(endBox, x, y);
      count++;
    } else hasEvenHits = true;
  }
  const detail = detailRegion(compact(endBox) ? endBox : hitBox, size, nearest);
  const placements: Placement[] = frames.map(frame => ({ ...frame, detailHits: cropHits(frame.hits, size, detail) }));
  const detailHits = placements.at(-1)?.detailHits ?? cropHits(hits, size, detail);
  return { placements, total, count, rgba: result.buffer, hasEvenHits, detail, detailHits };
}

export type PreparedPress = ReturnType<typeof preparePress>;
