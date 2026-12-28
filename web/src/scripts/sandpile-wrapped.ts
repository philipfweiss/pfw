import { SquareGrid, type SandpileGraph } from "./sandpile-graph.ts";
import { sandpileZero, stabilize } from "./sandpile-zero.ts";

export type Surface = "plane" | "cylinder" | "mobius" | "torus";

export function surfaceGraph(n: number, mask: Uint8Array, surface: Surface): SandpileGraph {
  return surface === "plane" ? new SquareGrid(n, mask) : new WrappedGrid(n, mask, surface);
}

export function settleSurface(
  n: number, mask: Uint8Array, initial: Uint32Array, surface: Surface, odometer?: Float64Array,
): Uint8Array {
  if (initial.length !== mask.length || (odometer && odometer.length !== mask.length)) {
    throw new RangeError("Supply one height and one odometer entry per site.");
  }
  odometer?.fill(0);
  if (surface === "plane") return stabilize(n, mask, initial, undefined, odometer);
  return new WrappedGrid(n, mask, surface).settle(initial, odometer);
}

// For a grid of degree four, 2m has six grains on every playable square.
// Both stabilizations must use the board's seams, including the Möbius twist.
export function surfaceZero(n: number, mask: Uint8Array, surface: Surface): Uint8Array {
  if (surface === "plane") return sandpileZero(n, mask);
  const six = Uint32Array.from(mask, active => active ? 6 : 0);
  const first = settleSurface(n, mask, six, surface);
  return settleSurface(n, mask, six.map((h, i) => h - first[i]), surface);
}

// A one-cell border holds copies of the opposite edges. Both the parallel
// animation and the faster in-place solver can then use ordinary grid offsets.
class WrappedGrid extends SquareGrid {
  private readonly runs: number[] = []; // [padded start, padded end, original start]
  private readonly seams: number[] = []; // [border cell, opposite cell]
  private readonly fired: Uint32Array;

  constructor(n: number, mask: Uint8Array, surface: Exclude<Surface, "plane">) {
    super(n, mask.slice());
    // The uncut torus is connected. Any path to a removed site drains at
    // the first hole it meets. On the other surfaces the open ends drain.
    if (surface === "torus" && !mask.includes(0)) throw new RangeError("A torus needs a hole as a sink.");
    const stride = n + 2;
    this.fired = new Uint32Array(stride * stride);
    for (let y = 0; y < n; y++) {
      const row = (y + 1) * stride + 1;
      const opposite = surface === "mobius" ? (n - y) * stride + 1 : row;
      this.seams.push(row - 1, opposite + n - 1, row + n, opposite);
      if (surface === "torus") {
        const col = y + 1;
        this.seams.push(col, n * stride + col, (n + 1) * stride + col, stride + col);
      }
      for (let x = 0; x < n;) {
        if (!mask[y * n + x]) { x++; continue; }
        const start = x;
        while (x < n && mask[y * n + x]) x++;
        this.runs.push(row + start, row + x, y * n + start);
      }
    }
  }

  private wrap(values: Uint32Array | Float64Array) {
    const { seams } = this;
    for (let k = 0; k < seams.length; k += 2) values[seams[k]] = values[seams[k + 1]];
  }

  wave(cells: Uint32Array, next: Uint32Array, odometer: Float64Array) {
    const { runs, fired } = this;
    const stride = this.size + 2;
    let topplings = 0;
    for (let k = 0; k < runs.length; k += 3) {
      const end = runs[k + 1];
      for (let i = runs[k], j = runs[k + 2]; i < end; i++, j++) {
        const t = cells[j] >>> 2;
        fired[i] = t;
        odometer[j] += t;
        topplings += t;
      }
    }
    this.wrap(fired);
    next.fill(0);
    let high = 0;
    for (let k = 0; k < runs.length; k += 3) {
      const end = runs[k + 1];
      for (let i = runs[k], j = runs[k + 2]; i < end; i++, j++) {
        const h = (cells[j] & 3) + fired[i - 1] + fired[i + 1] + fired[i - stride] + fired[i + stride];
        next[j] = h;
        high |= h;
      }
    }
    return { topplings, stable: (high >>> 2) === 0 };
  }

  settle(initial: Uint32Array, odometer?: Float64Array) {
    const { runs, size } = this;
    const stride = size + 2;
    // A path of at most n edges reaches a drain. Thus each grain contributes
    // at most n to any site's odometer (bound the Green function by the
    // resistance of that path). Use wider sums for unusually large deposits.
    const wide = initial.reduce((a, b) => a + b, 0) * (4 * size + 1) > 0xffff_ffff;
    const counts = wide ? new Float64Array(stride * stride) : this.fired;
    // Accumulate all legal topplings using the latest neighbor totals.
    // Deferring transfers across a seam until the next sweep preserves
    // legality and leaves the same least fixed point.
    for (;;) {
      this.wrap(counts);
      let changed = 0;
      for (let k = 0; k < runs.length; k += 3) {
        const end = runs[k + 1];
        let left = counts[runs[k] - 1];
        if (wide) {
          for (let i = runs[k], j = runs[k + 2]; i < end; i++, j++) {
            left = Math.floor((initial[j] + left + counts[i + 1] + counts[i - stride] + counts[i + stride]) / 4);
            changed += left - counts[i];
            counts[i] = left;
          }
        } else {
          for (let i = runs[k], j = runs[k + 2]; i < end; i++, j++) {
            left = (initial[j] + left + counts[i + 1] + counts[i - stride] + counts[i + stride]) >>> 2;
            changed += left - counts[i];
            counts[i] = left;
          }
        }
      }
      if (!changed) break;
    }
    const cells = new Uint8Array(this.order);
    for (let k = 0; k < runs.length; k += 3) {
      const end = runs[k + 1];
      for (let i = runs[k], j = runs[k + 2]; i < end; i++, j++) {
        cells[j] = initial[j] - 4 * counts[i] + counts[i - 1] + counts[i + 1] + counts[i - stride] + counts[i + stride];
        if (odometer) odometer[j] = counts[i];
      }
    }
    return cells;
  }
}
