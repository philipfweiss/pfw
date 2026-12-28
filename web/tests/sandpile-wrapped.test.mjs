import assert from "node:assert/strict";
import test from "node:test";
import { Multigraph, Sandpile, SquareGrid } from "../src/scripts/sandpile-graph.ts";
import { settleSurface, surfaceGraph } from "../src/scripts/sandpile-wrapped.ts";

const surfaces = ["plane", "cylinder", "mobius", "torus"];

test("a corner topples across the correct seams, including the reversed Möbius seam", () => {
  const mask = new Uint8Array(16).fill(1);
  mask[5] = 0;
  for (const [surface, destinations] of [
    ["plane", [1, 4]],
    ["cylinder", [1, 3, 4]],
    ["mobius", [1, 4, 15]],
    ["torus", [1, 3, 4, 12]],
  ]) {
    const graph = surfaceGraph(4, mask, surface);
    if (surface === "plane") assert.ok(graph instanceof SquareGrid);
    const pile = new Sandpile(graph, new Uint32Array(16));
    pile.add(0, 4);
    pile.wave();
    assert.deepEqual(pile.cells, Uint32Array.from(mask, (_, i) => +destinations.includes(i)));
    assert.equal(pile.topplings, 1);
    assert.equal(pile.stable, true);
  }
});

test("a torus must have a sink, and every hole drains, including across a seam", () => {
  const mask = new Uint8Array(16).fill(1);
  const initial = new Uint32Array(16).fill(4);
  assert.throws(() => surfaceGraph(4, mask, "torus"), /sink/);
  assert.throws(() => settleSurface(4, mask, initial, "torus"), /sink/);
  mask[0] = 0;
  const pile = new Sandpile(surfaceGraph(4, mask, "torus"), initial);
  pile.add(0, 999);
  pile.wave();
  assert.deepEqual([...pile.cells], [
    0, 3, 4, 3,
    3, 4, 4, 4,
    4, 4, 4, 4,
    3, 4, 4, 4,
  ]);
  assert.equal(pile.topplings, 15);
  assert.equal(pile.odometer[0], 0);
});

// Build a reference graph edge by edge. Each pair of sites contributes
// one undirected edge, even when a narrow board already connects them.
function explicitGraph(n, mask, surface) {
  const sites = Array.from(mask.keys()).filter(i => mask[i]);
  const id = new Int32Array(mask.length).fill(-1);
  sites.forEach((site, i) => { id[site] = i; });
  const edges = sites.map(() => []);
  function edge(a, b) {
    if (mask[a]) edges[id[a]].push(id[b] ?? -1);
    if (mask[b]) edges[id[b]].push(id[a] ?? -1);
  }
  for (let i = 0; i < mask.length; i++) {
    if (i % n) edge(i, i - 1);
    if (i >= n) edge(i, i - n);
  }
  for (let k = 0; k < n; k++) {
    const left = k * n, right = left + n - 1;
    const bottom = n * (n - 1) + k;
    if (surface === "plane") {
      edge(left, -1);
      edge(right, -1);
    } else {
      edge(right, surface === "mobius" ? (n - 1 - k) * n : left);
    }
    if (surface === "torus") edge(k, bottom);
    else {
      edge(k, -1);
      edge(bottom, -1);
    }
  }
  assert.ok(edges.every(row => row.length === 4));
  return { graph: new Multigraph(edges), sites, edges };
}

function compare(n, mask, initial, surface) {
  const { graph, sites, edges } = explicitGraph(n, mask, surface);
  const reference = new Sandpile(graph, Uint32Array.from(sites, i => initial[i]));
  const pile = new Sandpile(surfaceGraph(n, mask, surface), initial);
  const start = pile.cells.reduce((a, b) => a + b, 0);
  let rounds = 0;
  while (!reference.stable) {
    assert.ok(++rounds < 10_000);
    pile.wave();
    reference.wave();
    assert.equal(pile.stable, reference.stable);
    assert.equal(pile.topplings, reference.topplings);
    assert.deepEqual(Uint32Array.from(sites, i => pile.cells[i]), reference.cells);
    assert.deepEqual(Float64Array.from(sites, i => pile.odometer[i]), reference.odometer);
  }
  const lost = edges.reduce((total, row, i) =>
    total + reference.odometer[i] * row.filter(j => j === -1).length, 0);
  assert.equal(start - pile.cells.reduce((a, b) => a + b, 0), lost);
  const odometer = new Float64Array(mask.length).fill(-1);
  const before = initial.slice();
  const settled = settleSurface(n, mask, initial, surface, odometer);
  assert.deepEqual(initial, before);
  assert.deepEqual(settled, Uint8Array.from(pile.cells));
  assert.deepEqual(odometer, pile.odometer);
  assert.deepEqual(settleSurface(n, mask, initial, surface), settled);
}

test("parallel waves, loss and odometers agree with connected multigraphs on small boards", () => {
  for (const surface of surfaces) {
    for (const n of [1, 2, 3, 4, 7]) {
      const mask = new Uint8Array(n * n).fill(1);
      const initial = Uint32Array.from(mask, (_, i) => (41 * i + 13) % 29);
      if (surface !== "torus") compare(n, mask, initial, surface);
      mask[n - 1] = 0;
      compare(n, mask, initial, surface);
      for (let i = 0; i < mask.length; i += 3) mask[i] = 0;
      compare(n, mask, initial, surface);
    }
  }
});

test("wide intermediate sums preserve large deposits and repeated edges", () => {
  const mask = Uint8Array.of(1, 1, 1, 0);
  for (const surface of surfaces) {
    compare(2, mask, new Uint32Array(4).fill(0xffff_ffff), surface);
  }
});

test("reject a mismatched mask, initial pile or odometer", () => {
  const mask = Uint8Array.of(1, 1, 1, 0);
  for (const surface of surfaces) {
    assert.throws(() => surfaceGraph(3, mask, surface), RangeError);
    assert.throws(() => settleSurface(2, mask, new Uint32Array(1), surface), RangeError);
    assert.throws(() => settleSurface(2, mask, new Uint32Array(4), surface, new Float64Array(2)), RangeError);
  }
});
