// A wave topples each vertex as many times as its starting height allows.
// Keep the two buffers separate so no grain moves twice in one wave.
export interface SandpileGraph {
  readonly order: number;
  degree(i: number): number; // zero for a removed site
  wave(cells: Uint32Array, next: Uint32Array, odometer: Float64Array): {
    topplings: number;
    stable: boolean;
  };
}

export class Sandpile<G extends SandpileGraph = SandpileGraph> {
  readonly graph: G;
  cells: Uint32Array;
  private next: Uint32Array;
  readonly odometer: Float64Array;
  topplings = 0;
  stable = true;

  constructor(graph: G, cells: Uint8Array | Uint32Array) {
    if (graph.order !== cells.length) throw new RangeError("Supply one height per vertex.");
    this.graph = graph;
    this.cells = Uint32Array.from(cells, (v, i) => graph.degree(i) ? v : 0);
    this.next = new Uint32Array(cells.length);
    this.odometer = new Float64Array(cells.length);
    this.stable = !this.cells.some((v, i) => v > 0 && v >= graph.degree(i));
  }

  add(i: number, grains: number) {
    if (!Number.isInteger(i) || i < 0 || i >= this.graph.order) throw new RangeError("Unknown vertex.");
    if (!Number.isInteger(grains) || grains < 0 || grains + this.cells[i] > 0xffff_ffff) {
      throw new RangeError("Grains must fit in a nonnegative 32-bit height.");
    }
    const degree = this.graph.degree(i);
    if (!degree) return;
    this.cells[i] += grains;
    if (this.cells[i] >= degree) this.stable = false;
  }

  wave() {
    if (this.stable) return;
    const { topplings, stable } = this.graph.wave(this.cells, this.next, this.odometer);
    const previous = this.cells;
    this.cells = this.next;
    this.next = previous;
    this.topplings += topplings;
    this.stable = stable;
  }
}

// Each list contains one entry per incident edge, including repeated neighbors.
// Use -1 for each edge to the sink and two entries for each self-loop.
export class Multigraph implements SandpileGraph {
  readonly order: number;
  private readonly edges: readonly (readonly number[])[];

  constructor(adjacency: readonly (readonly number[])[]) {
    this.order = adjacency.length;
    this.edges = adjacency.map(row => [...row]);
    const multiplicities = this.edges.map((row, i) => {
      const counts = new Map<number, number>();
      for (const j of row) {
        if (!Number.isInteger(j) || j < -1 || j >= this.order) throw new RangeError("Unknown neighbor.");
        counts.set(j, (counts.get(j) ?? 0) + 1);
      }
      if ((counts.get(i) ?? 0) % 2) throw new Error("List each loop twice.");
      return counts;
    });
    const reached = new Set<number>();
    for (const [i, counts] of multiplicities.entries()) {
      for (const [j, count] of counts) {
        if (j === -1) reached.add(i);
        else if (multiplicities[j].get(i) !== count) throw new Error("Edge multiplicities must agree in both directions.");
      }
    }
    // A Set iterator visits newly reached vertices as they are added.
    for (const i of reached) {
      for (const j of this.edges[i]) if (j !== -1) reached.add(j);
    }
    if (reached.size !== this.order) throw new Error("Every vertex needs a path to the sink.");
  }

  degree(i: number) {
    return this.edges[i].length;
  }

  wave(cells: Uint32Array, next: Uint32Array, odometer: Float64Array) {
    let topplings = 0;
    let stable = true;
    for (let i = 0; i < cells.length; i++) {
      const degree = this.degree(i);
      const t = Math.floor(cells[i] / degree);
      let height = cells[i] % degree;
      for (const j of this.edges[i]) {
        if (j !== -1) height += Math.floor(cells[j] / this.degree(j));
      }
      if (height > 0xffff_ffff) throw new RangeError("A vertex exceeded the 32-bit height limit.");
      next[i] = height;
      if (height >= degree) stable = false;
      odometer[i] += t;
      topplings += t;
    }
    return { topplings, stable };
  }
}

// The square grid keeps its editable mask by reference. Missing neighbors and
// holes drain grains. Direct indexing avoids building edges on every brush stroke.
export class SquareGrid implements SandpileGraph {
  readonly size: number;
  readonly mask: Uint8Array;
  readonly order: number;

  constructor(size: number, mask: Uint8Array) {
    if (!Number.isInteger(size) || size < 1 || mask.length !== size * size) {
      throw new RangeError("Supply a square mask matching the grid size.");
    }
    this.size = size;
    this.mask = mask;
    this.order = mask.length;
  }

  degree(i: number) {
    return this.mask[i] ? 4 : 0;
  }

  wave(cells: Uint32Array, next: Uint32Array, odometer: Float64Array) {
    const { size: n, mask } = this;
    let topplings = 0;
    let high = 0;
    for (let row = 0; row < cells.length; row += n) {
      const end = row + n;
      for (let i = row; i < end; i++) {
        if (!mask[i]) { next[i] = 0; continue; }
        const h = cells[i];
        const t = h >>> 2;
        topplings += t;
        odometer[i] += t;
        const value = (h & 3) + (i > row && mask[i - 1] ? cells[i - 1] >>> 2 : 0)
          + (i + 1 < end && mask[i + 1] ? cells[i + 1] >>> 2 : 0)
          + (mask[i - n] ? cells[i - n] >>> 2 : 0) + (mask[i + n] ? cells[i + n] >>> 2 : 0);
        next[i] = value;
        high |= value;
      }
    }
    return { topplings, stable: (high >>> 2) === 0 };
  }
}

// Alternate graph layouts can use this construction directly. The square
// explorer uses the same two stabilizations with a symmetry-aware solver.
export function graphZero(graph: SandpileGraph) {
  const start = Uint32Array.from({ length: graph.order }, (_, i) => 2 * Math.max(0, graph.degree(i) - 1));
  function settle(cells: Uint32Array) {
    const pile = new Sandpile(graph, cells);
    while (!pile.stable) pile.wave();
    return pile.cells;
  }
  const first = settle(start);
  return settle(start.map((v, i) => v - first[i]));
}
