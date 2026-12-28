// A missing neighbor, including a square cut out of the board, is a sink.
export const shapes = {
  square: "Square", circle: "Disk", diamond: "Diamond", cross: "Cross",
  octagon: "Octagon", diagonal: "Diagonal cross", ring: "Ring", windows: "Four holes",
};

export const palettes = {
  Ceramic: ["#f3f4ef", "#398b90", "#1c4665", "#f6c553", "#e86e3d"],
  Coal: ["#121f2b", "#e36348", "#398f9c", "#f7ce71", "#fff5de"],
  Original: ["#202a35", "#e6b148", "#69a1a2", "#d86f52", "#fff3cf"],
  Indigo: ["#121631", "#6152be", "#63c5e6", "#f1e7bd", "#ff7a75"],
  Orchard: ["#102d28", "#278f73", "#c4dc6b", "#ffac61", "#feebdd"],
  Ember: ["#291732", "#952550", "#f36b42", "#ffd581", "#fffbf0"],
  Porcelain: ["#f8f4ec", "#97c5d6", "#3070a0", "#132f58", "#dc633f"],
  Berry: ["#fff0de", "#ffad7d", "#d64363", "#331839", "#72d7cd"],
  Jade: ["#172533", "#15685d", "#4cb79e", "#ffedb9", "#f26745"],
  Ink: ["#f9f9f9", "#bcbcbc", "#656565", "#101010", "#ea8745"],
};

export function boardMask(n: number, shape: string) {
  const edge = n - 1;
  return Uint8Array.from({ length: n * n }, (_, i) => {
    const x = Math.abs(2 * (i % n) - edge);
    const y = Math.abs(2 * Math.floor(i / n) - edge);
    const r2 = (x * x + y * y) / (n * n);
    switch (shape) {
      case "circle": return +(r2 <= 1);
      case "diamond": return +(x + y <= n);
      case "cross": return +(Math.min(x, y) <= Math.max(1, n * .36));
      case "octagon": return +(x + y <= 1.46 * n);
      case "diagonal": return +(Math.abs(x - y) <= .53 * n);
      case "ring": return +(r2 <= 1 && (r2 >= .12 || n <= 2));
      case "windows": return +(Math.abs(x / n - .5) > .16 || Math.abs(y / n - .5) > .16 || n < 5);
      default: return 1;
    }
  });
}

// Reference configurations for comparing the effects of changing the
// initial deposit or removing a single site from the graph.
export const arrangements = [
  { name: "One stack", source: "center", amount: 16_000, caption: "I put all 16,000 grains on the middle square." },
  { name: "16 stacks in a row", source: "line", amount: 1_000, caption: "I put 1,000 grains at each of 16 points along the middle row, six squares apart." },
  { name: "16 stacks in a grid", source: "grid", amount: 1_000, caption: "I arranged 16 stacks of 1,000 grains in a 4 × 4 grid, 24 squares apart." },
  { name: "32 stacks in a ring", source: "circle", amount: 500, caption: "I put 500 grains at each of 32 points around a circle." },
].map(item => ({ ...item, shape: "square", fill: 0, palette: "Coal" as const }));

export const cutouts = [
  { name: "Square", shape: "square", caption: "After one round, each corner has two grains. The other edge squares have three." },
  { name: "Octagon", shape: "octagon", caption: "I clipped the four corners of the square. Each new edge is a staircase on the grid." },
  { name: "Disk", shape: "circle", caption: "Even on a round board, grains can only move up, down, left or right." },
  { name: "Diagonal cross", shape: "diagonal", caption: "The gaps between the arms are edges too. A grain that lands in a gap is lost." },
].map(item => ({ ...item, source: "uniform", fill: 4, amount: 0, palette: "Ceramic" as const }));

export const recipes = [...arrangements, ...cutouts];

export function sourceSites(n: number, mode: string) {
  const mid = (n - 1) / 2;
  const sites = new Set<number>();
  function point(x: number, y: number) {
    sites.add(Math.round(mid + mid * y) * n + Math.round(mid + mid * x));
  }
  switch (mode) {
    case "uniform": break;
    case "center": point(0, 0); break;
    case "line":
      for (let k = 0; k < 16; k++) point((6 * k - 45) / 55, 0);
      break;
    case "grid":
      for (const x of [-36, -12, 12, 36]) {
        for (const y of [-36, -12, 12, 36]) point(x / 55, y / 55);
      }
      break;
    case "circle":
      for (let k = 0; k < 32; k++) {
        const angle = 2 * Math.PI * k / 32;
        point(.56 * Math.cos(angle), .56 * Math.sin(angle));
      }
      break;
    default: throw new RangeError("Unknown arrangement.");
  }
  return [...sites];
}

export function makeRecipe(n: number, recipe: typeof recipes[number], hole = false) {
  const mask = boardMask(n, recipe.shape);
  if (hole && recipe.source === "uniform") mask[Math.floor(mask.length / 2)] = 0;
  const initial = Uint32Array.from(mask, cell => cell * recipe.fill);
  const sites = sourceSites(n, recipe.source);
  for (const i of sites) if (mask[i]) initial[i] += recipe.amount;
  return { mask, initial, sites };
}

export function brushSites(n: number, index: number, radius: number, symmetry: string) {
  const sites = new Set<number>();
  const x = index % n, y = Math.floor(index / n);
  const end = n - 1;
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (dx * dx + dy * dy > radius * radius) continue;
      let a = x + dx, b = y + dy;
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      const turns = symmetry === "four" || symmetry === "eight" ? 4 : 1;
      for (let k = 0; k < turns; k++) {
        sites.add(b * n + a);
        if (symmetry === "mirror" || symmetry === "eight") sites.add(b * n + end - a);
        [a, b] = [end - b, a];
      }
    }
  }
  return sites;
}

// Dhar's burning test. Burn a site as soon as its height covers all
// its unburnt neighbors. Each site enters the queue at most once.
export function isRecurrent(n: number, mask: Uint8Array, cells: Uint32Array) {
  const needed = new Int8Array(mask.length);
  const queue = new Uint16Array(mask.length);
  let head = 0, tail = 0, sites = 0;
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue;
    sites++;
    const neighbors = (i % n ? mask[i - 1] : 0) + (i % n === n - 1 ? 0 : mask[i + 1])
      + (mask[i - n] ?? 0) + (mask[i + n] ?? 0);
    needed[i] = neighbors - cells[i];
    if (needed[i] <= 0) queue[tail++] = i;
  }
  while (head < tail) {
    const i = queue[head++];
    if (i % n && --needed[i - 1] === 0) queue[tail++] = i - 1;
    if (i % n < n - 1 && --needed[i + 1] === 0) queue[tail++] = i + 1;
    if (i >= n && --needed[i - n] === 0) queue[tail++] = i - n;
    if (i + n < mask.length && --needed[i + n] === 0) queue[tail++] = i + n;
  }
  return tail === sites;
}
