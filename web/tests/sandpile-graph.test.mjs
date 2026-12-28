import assert from "node:assert/strict";
import test from "node:test";
import { Sandpile, SquareGrid, Multigraph, graphZero } from "../src/scripts/sandpile-graph.ts";
import { sandpileZero, stabilize } from "../src/scripts/sandpile-zero.ts";

function finish(pile) {
  let waves = 0;
  while (!pile.stable && waves++ < 10_000) pile.wave();
  assert.ok(pile.stable);
  assert.equal(pile.topplings, pile.odometer.reduce((a, b) => a + b, 0));
}

test("parallel edges, loops and multiple sink edges count toward degree", () => {
  const graph = new Multigraph([[0, 0, 1, 1, -1], [0, 0, -1, -1]]);
  const pile = new Sandpile(graph, Uint8Array.of(10, 3));
  pile.wave();
  assert.deepEqual([...pile.cells], [4, 7]);
  assert.deepEqual([...pile.odometer], [2, 0]);
  assert.equal(pile.stable, false);
  finish(pile);
  assert.deepEqual([...pile.cells], [2, 3]);
  assert.deepEqual([...pile.odometer], [4, 2]);
  pile.add(0, 2);
  assert.ok(pile.stable);
  pile.add(0, 1);
  assert.ok(!pile.stable);
});

test("an avalanche can travel along a path to the sink", () => {
  const pile = new Sandpile(new Multigraph([[1], [0, 2], [1, -1]]), Uint8Array.of(1, 1, 1));
  finish(pile);
  assert.deepEqual([...pile.cells], [0, 1, 1]);
  assert.deepEqual([...pile.odometer], [3, 2, 1]);
});

test("reject invalid vertex IDs, one-sided edges, half-loops and closed components", () => {
  assert.throws(() => new Multigraph([[-1, 1]]), /neighbor/);
  assert.throws(() => new Multigraph([[-1, 1, 1], [0]]), /multiplicities/);
  assert.throws(() => new Multigraph([[-1, 0]]), /loop/);
  assert.throws(() => new Multigraph([[-1], [2], [1]]), /sink/);
  const graph = new Multigraph([[-1]]);
  assert.throws(() => new Sandpile(graph, Uint8Array.of(2, 0)), /height/);
  const pile = new Sandpile(graph, Uint8Array.of(0));
  assert.throws(() => pile.add(-1, 1), /vertex/);
  for (const bad of [-1, 2.5, 2 ** 32]) assert.throws(() => pile.add(0, bad), RangeError);
  assert.throws(() => new SquareGrid(2, Uint8Array.of(1)), /mask/);
});

test("rows never wrap, and cutting or repairing a hole changes subsequent waves", () => {
  const mask = new Uint8Array(9).fill(1);
  const pile = new Sandpile(new SquareGrid(3, mask), new Uint8Array(9));
  pile.add(2, 4);
  pile.wave();
  assert.deepEqual([...pile.cells], [0, 1, 0, 0, 0, 1, 0, 0, 0]);
  pile.add(4, 40);
  mask[4] = 0;
  pile.add(4, 50);
  pile.add(3, 4);
  pile.wave();
  assert.deepEqual([...pile.cells], [1, 1, 0, 0, 0, 1, 1, 0, 0]);
  assert.equal(pile.odometer[4], 0);
  mask[4] = 1;
  pile.add(4, 4);
  pile.wave();
  assert.deepEqual([...pile.cells], [1, 2, 0, 1, 0, 2, 1, 1, 0]);
});

test("the square and multigraph paths agree wave by wave", () => {
  const n = 7;
  const edges = Array.from({ length: n * n }, (_, i) => [
    i % n ? i - 1 : -1, (i + 1) % n ? i + 1 : -1,
    i >= n ? i - n : -1, i + n < n ** 2 ? i + n : -1,
  ]);
  const initial = Uint32Array.from(edges, (_, i) => (i * 19) % 37);
  const square = new Sandpile(new SquareGrid(n, new Uint8Array(n * n).fill(1)), initial);
  const graph = new Sandpile(new Multigraph(edges), initial);
  for (let k = 0; k < 1000 && !square.stable; k++) {
    square.wave();
    graph.wave();
    assert.deepEqual(square.cells, graph.cells);
    assert.deepEqual(square.odometer, graph.odometer);
    assert.equal(square.stable, graph.stable);
  }
  assert.ok(square.stable);
});

test("square waves agree with the zero solver on intact and perforated boards", () => {
  for (const n of [1, 4, 9, 16]) {
    const mask = new Uint8Array(n * n).fill(1);
    if (n === 9) mask[13] = mask[31] = 0;
    const graph = new SquareGrid(n, mask);
    const zero = sandpileZero(n, mask);
    const pile = new Sandpile(graph, zero.map(v => 2 * v));
    finish(pile);
    assert.deepEqual([...pile.cells], [...zero]);
    const initial = Uint32Array.from(mask, (_, i) => i ** 2 % 41);
    const mixed = new Sandpile(graph, initial);
    finish(mixed);
    assert.deepEqual([...mixed.cells], [...stabilize(n, mask, initial)]);
  }
});

test("the graph identity fixes maximal stable piles on multigraphs and agrees with the square optimization", () => {
  const graph = new Multigraph([[0, 0, 1, 1, -1], [0, 0, -1, -1]]);
  const zero = graphZero(graph);
  const pile = new Sandpile(graph, zero.map((v, i) => v + graph.degree(i) - 1));
  finish(pile);
  assert.deepEqual([...pile.cells], [4, 3]);
  for (const n of [2, 3, 8, 13]) {
    const mask = new Uint8Array(n * n).fill(1);
    mask[n] = 0;
    assert.deepEqual([...graphZero(new SquareGrid(n, mask))], [...sandpileZero(n, mask)]);
  }
});
