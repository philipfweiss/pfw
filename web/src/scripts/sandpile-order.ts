// The group order is the determinant of the reduced Laplacian. Each
// missing neighbor is an edge to the sink, so every diagonal stays four.
export function groupOrder(n: number, mask: Uint8Array): { log10: number, exact?: string } {
  if (!Number.isInteger(n) || n < 1 || n > 255 || mask.length !== n * n) {
    throw new RangeError("Expected a square board with side length 1 to 255.");
  }
  const count = mask.reduce((sum, cell) => cell ? sum + 1 : sum, 0);
  if (count <= 64) {
    const exact = smallOrder(n, mask).toString();
    return { log10: Math.log10(Number(exact)), exact };
  }
  if (count === mask.length) {
    // The eigenvalues on the square are all pairs of path eigenvalues added together.
    const path = Array.from({ length: n }, (_, i) => 2 - 2 * Math.cos(Math.PI * (i + 1) / (n + 1)));
    let log10 = 0;
    for (const x of path) {
      let row = 0;
      for (const y of path) row += Math.log10(x + y);
      log10 += row;
    }
    return { log10 };
  }
  return { log10: maskedLogOrder(n, mask, count) };
}

// Fraction-free elimination on small boards. The matrix is positive
// definite, so every leading principal minor is positive.
function smallOrder(n: number, mask: Uint8Array) {
  const sites = Array.from(mask.keys()).filter(i => mask[i]);
  const a = sites.map(i => sites.map((j): bigint => {
    if (i === j) return 4n;
    const d = Math.abs(i - j);
    if (d === n || (d === 1 && Math.floor(i / n) === Math.floor(j / n))) return -1n;
    return 0n;
  }));
  let previous = 1n;
  for (let k = 0; k < a.length; k++) {
    const pivot = a[k][k];
    for (let i = k + 1; i < a.length; i++) {
      for (let j = k + 1; j <= i; j++) {
        a[i][j] = (a[i][j] * pivot - a[i][k] * a[j][k]) / previous;
      }
    }
    previous = pivot;
  }
  return previous;
}

function maskedLogOrder(n: number, mask: Uint8Array, count: number) {
  // Nested dissection: a middle row or column separates two independent
  // subproblems. Eliminate it last to keep the factors sparse.
  const sites: number[] = [];
  function visit(x: number, y: number, w: number, h: number) {
    if (!w || !h) return;
    if (w * h <= 16) {
      for (let j = y; j < y + h; j++) {
        for (let i = x; i < x + w; i++) if (mask[j * n + i]) sites.push(j * n + i);
      }
    } else if (w >= h) {
      const half = w >> 1;
      visit(x, y, half, h);
      visit(x + half + 1, y, w - half - 1, h);
      for (let j = y; j < y + h; j++) if (mask[j * n + x + half]) sites.push(j * n + x + half);
    } else {
      const half = h >> 1;
      visit(x, y, w, half);
      visit(x, y + half + 1, w, h - half - 1);
      for (let i = x; i < x + w; i++) if (mask[(y + half) * n + i]) sites.push((y + half) * n + i);
    }
  }
  visit(0, 0, n, n);
  const rank = new Int32Array(mask.length).fill(-1);
  sites.forEach((site, i) => rank[site] = i);

  function neighbors(p: number) {
    return [
      p >= n ? rank[p - n] : -1, p + n < mask.length ? rank[p + n] : -1,
      p % n ? rank[p - 1] : -1, p % n < n - 1 ? rank[p + 1] : -1,
    ];
  }

  // For each row k, the nonzero columns of L below its diagonal are the
  // earlier neighbors and their ancestors in the elimination tree. The
  // first later row to reach a column becomes its parent.
  const parent = new Int32Array(count).fill(-1);
  const seen = new Int32Array(count).fill(-1);
  const offsets = new Uint32Array(count + 1);
  const rows: Uint16Array[] = [];
  const work = new Uint16Array(count);
  for (let k = 0; k < count; k++) {
    const p = sites[k];
    let length = 0;
    for (const q of neighbors(p)) {
      for (let j = q; j >= 0 && j < k && seen[j] !== k; j = parent[j]) {
        seen[j] = k;
        offsets[j + 1]++;
        work[length++] = j;
        if (parent[j] < 0) parent[j] = k;
      }
    }
    rows.push(work.slice(0, length).sort());
  }
  for (let i = 1; i <= count; i++) offsets[i] += offsets[i - 1];

  // Sparse LDLᵀ, storing the computed entries of L by column. The log
  // determinant is the sum of the logarithms of the positive pivots D.
  const end = offsets.slice();
  const index = new Uint16Array(offsets[count]);
  const value = new Float64Array(offsets[count]);
  const diagonal = new Float64Array(count);
  const rhs = new Float64Array(count);
  let log10 = 0;
  let correction = 0;
  for (let k = 0; k < count; k++) {
    const p = sites[k];
    for (const j of neighbors(p)) if (j >= 0 && j < k) rhs[j] = -1;
    let pivot = 4;
    for (const j of rows[k]) {
      const v = rhs[j];
      rhs[j] = 0;
      for (let t = offsets[j]; t < end[j]; t++) rhs[index[t]] -= value[t] * v;
      const multiplier = v / diagonal[j];
      pivot -= v * multiplier;
      const t = end[j]++;
      index[t] = k;
      value[t] = multiplier;
    }
    diagonal[k] = pivot;
    const term = Math.log10(pivot) - correction;
    const sum = log10 + term;
    correction = (sum - log10) - term;
    log10 = sum;
  }
  return log10;
}
