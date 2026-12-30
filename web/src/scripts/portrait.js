const IMG_SRC = "/portrait.jpg";
const MASK_SRC = "/portrait-mask.png";

const canvas = document.getElementById("painting");
const ctx = canvas.getContext("2d");
const W = canvas.width,
  H = canvas.height;

const repaintBtn = document.getElementById("repaint");

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---- the day's light: the painting (and its pane, via CSS [data-tod])
   follow the visitor's hour. ?tod=morning|day|golden|night forces one. ---- */
function todBucket() {
  const forced = new URLSearchParams(location.search).get("tod");
  if (["morning", "day", "golden", "night"].includes(forced)) return forced;
  const h = new Date().getHours();
  if (h >= 20 || h < 6) return "night";
  if (h < 11) return "morning";
  if (h >= 17) return "golden";
  return "day";
}
const TOD = todBucket();
document.documentElement.dataset.tod = TOD;
const TOD_TINT = {
  morning: { op: "screen", color: "rgba(255,252,243,0.10)" },
  golden: { op: "multiply", color: "rgba(240,180,90,0.10)" },
  night: { op: "multiply", color: "rgba(90,98,143,0.14)" },
}[TOD];

function layer() {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  return c;
}
const img = new Image(), maskImg = new Image();
const colorL = layer(), sketchL = layer(), silhouette = layer();

const CX = W * 0.5,
  CY = H * 0.4; // face center
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* =====================================================================
   IMAGE ANALYSIS: pencil layer, edge field, and semantic regions
   ===================================================================== */
let edgeMag, edgeAng, EW, EH;
const DS = 4;

/* region ids */
const R = { BG: 0, LIGHTS: 1, GREEN: 2, POOL: 3, STONE: 4, SHIRT: 5, SKIN: 6, HAIR: 7 };
let regionMap, regionCells;

function makeSketch() {
  const c = colorL.getContext("2d");
  c.drawImage(img, 0, 0, W, H);
  const src = c.getImageData(0, 0, W, H);
  const g = new Float32Array(W * H);
  for (let i = 0, p = 0; i < src.data.length; i += 4, p++)
    g[p] = 0.299 * src.data[i] + 0.587 * src.data[i + 1] + 0.114 * src.data[i + 2];

  const inv = new Float32Array(W * H);
  for (let p = 0; p < g.length; p++) inv[p] = 255 - g[p];
  const blur = boxBlur(boxBlur(inv, W, H, 7), W, H, 7);

  const sctx = sketchL.getContext("2d");
  const out = sctx.createImageData(W, H);
  for (let p = 0, i = 0; p < g.length; p++, i += 4) {
    const d = 255 - blur[p];
    let v = d <= 0 ? 255 : Math.min(255, (g[p] * 255) / d);
    v = 255 - (255 - v) * 1.35;
    out.data[i] = Math.max(0, Math.min(255, v * 0.97 + 8));
    out.data[i + 1] = Math.max(0, Math.min(255, v * 0.96 + 6));
    out.data[i + 2] = Math.max(0, Math.min(255, v * 0.94 + 4));
    out.data[i + 3] = 255;
  }
  sctx.putImageData(out, 0, 0);
  sctx.globalAlpha = 0.06;
  sctx.strokeStyle = "#4a4038";
  sctx.lineWidth = 1;
  for (let x = -H; x < W; x += 7) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x + H, H);
    sctx.stroke();
  }
  sctx.globalAlpha = 1;

  /* --- edge field --- */
  EW = Math.floor(W / DS);
  EH = Math.floor(H / DS);
  const small = new Float32Array(EW * EH);
  for (let y = 0; y < EH; y++)
    for (let x = 0; x < EW; x++) {
      let s = 0;
      for (let dy = 0; dy < DS; dy++)
        for (let dx = 0; dx < DS; dx++) s += g[(y * DS + dy) * W + (x * DS + dx)];
      small[y * EW + x] = s / (DS * DS);
    }
  const sm = boxBlur(small, EW, EH, 1);
  edgeMag = new Float32Array(EW * EH);
  edgeAng = new Float32Array(EW * EH);
  for (let y = 1; y < EH - 1; y++)
    for (let x = 1; x < EW - 1; x++) {
      const i = y * EW + x;
      const gx =
        sm[i + 1] - sm[i - 1] + 0.5 * (sm[i - EW + 1] - sm[i - EW - 1]) + 0.5 * (sm[i + EW + 1] - sm[i + EW - 1]);
      const gy =
        sm[i + EW] - sm[i - EW] + 0.5 * (sm[i + EW - 1] - sm[i - EW - 1]) + 0.5 * (sm[i + EW + 1] - sm[i - EW + 1]);
      edgeMag[i] = Math.hypot(gx, gy);
      edgeAng[i] = Math.atan2(gy, gx) + Math.PI / 2;
    }

  // Use the same cell grid for pigment selection and a feathered silhouette.
  const smallMask = document.createElement("canvas");
  smallMask.width = EW;
  smallMask.height = EH;
  const mc = smallMask.getContext("2d");
  mc.drawImage(maskImg, 0, 0, EW, EH);
  const mask = mc.getImageData(0, 0, EW, EH);
  for (let i = 0; i < mask.data.length; i += 4) mask.data[i + 3] = mask.data[i];
  mc.putImageData(mask, 0, 0);
  const clip = silhouette.getContext("2d");
  clip.filter = "blur(5px)";
  clip.drawImage(smallMask, 0, 0, W, H);
  clip.filter = "none";

  /* --- semantic regions: figure/background FIRST, then color within --- */
  regionMap = new Uint8Array(EW * EH);
  regionCells = Object.values(R).map(() => []);

  for (let ey = 0; ey < EH; ey++)
    for (let ex = 0; ex < EW; ex++) {
      const px = Math.min(W - 1, ex * DS + (DS >> 1)),
        py = Math.min(H - 1, ey * DS + (DS >> 1));
      const q = (py * W + px) * 4;
      const r = src.data[q],
        gg = src.data[q + 1],
        b = src.data[q + 2];
      const id = classify(r, gg, b, px, py, mask.data[(ey * EW + ex) * 4] > 127);
      const i = ey * EW + ex;
      regionMap[i] = id;
      regionCells[id].push({ x: px, y: py });
    }

  // Tint each source once. All the in-between frames use the same light.
  applyDaylight(c);
  sctx.globalCompositeOperation = "multiply";
  sctx.fillStyle = "#fbf6ea";
  sctx.fillRect(0, 0, W, H);
  sctx.globalCompositeOperation = "source-over";
  applyDaylight(sctx);
}

function applyDaylight(c) {
  if (!TOD_TINT) return;
  c.save();
  c.globalCompositeOperation = TOD_TINT.op;
  c.fillStyle = TOD_TINT.color;
  c.fillRect(0, 0, W, H);
  c.restore();
}

function classify(r, g, b, x, y, fig) {
  const mx = Math.max(r, g, b),
    mn = Math.min(r, g, b);
  const light = mx / 255,
    sat = mx ? (mx - mn) / mx : 0;
  const ny = y / H;

  if (fig) {
    if (light < 0.45 && r >= g * 0.9) return R.HAIR; // hair & beard
    if (r > g * 1.05 && r - b > 30 && light < 0.93) return R.SKIN; // skin
    return R.SHIRT; // the hoodie
  }

  if (g > r * 1.02 && b > r * 1.02 && ny > 0.42) return R.POOL;
  if (g > r * 1.04 && g > b * 1.06 && ny < 0.68) return R.GREEN;
  if (light > 0.86 && r >= g && g >= b * 0.9 && ny < 0.3) return R.LIGHTS;
  if (sat < 0.35 && light > 0.3 && light < 0.75 && ny > 0.38 && ny < 0.68) return R.STONE;
  return R.BG;
}

function regionAt(x, y) {
  const ex = Math.min(EW - 1, Math.max(0, Math.round(x / DS)));
  const ey = Math.min(EH - 1, Math.max(0, Math.round(y / DS)));
  return regionMap[ey * EW + ex];
}

function tangentAt(x, y, fallback) {
  const ex = Math.min(EW - 2, Math.max(1, Math.round(x / DS)));
  const ey = Math.min(EH - 2, Math.max(1, Math.round(y / DS)));
  const i = ey * EW + ex;
  return edgeMag[i] > 6 ? edgeAng[i] : fallback;
}

function boxBlur(a, w, h, r) {
  const out = new Float32Array(a.length);
  for (let y = 0; y < h; y++) {
    let sum = 0;
    const row = y * w;
    for (let x = -r; x <= r; x++) sum += a[row + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      out[row + x] = sum / (2 * r + 1);
      sum += a[row + Math.min(w - 1, x + r + 1)] - a[row + Math.max(0, x - r)];
    }
  }
  const out2 = new Float32Array(a.length);
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += out[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out2[y * w + x] = sum / (2 * r + 1);
      sum += out[Math.min(h - 1, y + r + 1) * w + x] - out[Math.max(0, y - r) * w + x];
    }
  }
  return out2;
}

function smooth(fraction) {
  const p = Math.max(0, Math.min(1, fraction));
  return p * p * (3 - 2 * p);
}

const isSubject = (id) => id === R.SKIN || id === R.HAIR || id === R.SHIRT;

function planAll() {
  /* ---------- ACT I: pencil ---------- */
  const faceC = [],
    figC = [],
    bgC = [];
  const step = 5;
  for (let ey = 2; ey < EH - 2; ey += step)
    for (let ex = 2; ex < EW - 2; ex += step) {
      const m = edgeMag[ey * EW + ex];
      if (m <= 14) continue;
      const x = ex * DS,
        y = ey * DS,
        id = regionMap[ey * EW + ex];
      const s = makeContour(x, y);
      if ((id === R.SKIN || id === R.HAIR) && y < H * 0.66) faceC.push(s);
      else if (isSubject(id)) figC.push(s);
      else bgC.push(s);
    }
  // Give each mark a single loose position in the drawing order. Sampling
  // randomness inside the comparator changes the order as the sort runs.
  function order(strokes, key, scatter) {
    for (const s of strokes) s.order = key(s.pts[0]) + Math.random() * scatter;
    strokes.sort((a, b) => a.order - b.order);
  }
  const outward = (p) => dist(p, { x: CX, y: CY });
  order(faceC, outward, 90);
  order(figC, (p) => p.y, 140);
  order(bgC, outward, 160);

  // shading: figure first, then the scene, each swept top → bottom
  const shadeFig = [],
    shadeBg = [];
  const grid = 8;
  for (let gy = 0; gy < grid; gy++)
    for (let gx = 0; gx < grid; gx++) {
      const x = ((gx + 0.5 + (Math.random() - 0.5) * 0.7) * W) / grid;
      const y = ((gy + 0.5 + (Math.random() - 0.5) * 0.7) * H) / grid;
      const n = 2 + ((Math.random() * 2) | 0);
      const bucket = isSubject(regionAt(x, y)) ? shadeFig : shadeBg;
      for (let k = 0; k < n; k++) bucket.push(makeHatch(x, y));
    }
  const sweep = (p) => p.y + p.x * 0.3;
  order(shadeFig, sweep, 120);
  order(shadeBg, sweep, 120);

  const sketch = [];
  addPencil(sketch, faceC, 0, 3.8);
  addPencil(sketch, figC, 3.6, 6.2);
  addPencil(sketch, bgC, 6, 9.2);
  addPencil(sketch, shadeFig, 9, 11.2);
  addPencil(sketch, shadeBg, 11, 13);
  sketch.sort((a, b) => a.time - b.time);

  // Each pigment gets a broad pass and a smaller brush for detail.
  // The figure and background share the clock but use different clips.
  const sequence = [
    // region, seconds, [broad radius, detail radius]
    [R.SKIN, 3.6, [70, 36]],
    [R.HAIR, 2.8, [55, 30]],
    ["detail", 3.4],
    [R.SHIRT, 3.8, [110, 55]],
    ["rinse", 0.9],
    [R.LIGHTS, 3.2, [120, 60]],
    [R.GREEN, 3.6, [110, 55]],
    [R.BG, 2.6, [130, 65]],
    [R.STONE, 2.4, [95, 50]],
    [R.POOL, 3.8, [140, 70]],
  ];

  const washes = [];
  let t = 15;
  for (const [id, dur, radii] of sequence) {
    if (id === "rinse") {
      t += dur; // a beat of stillness while the brush rinses
      continue;
    }

    if (id === "detail") {
      // two deliberate passes: the eyes, then the smile
      const spots = [
        { x: CX, y: CY - H * 0.035, sx: W * 0.16, sy: H * 0.055 },
        { x: CX, y: CY + H * 0.1, sx: W * 0.11, sy: H * 0.05 },
      ];
      for (const sp of spots) {
        const t0 = t,
          t1 = t + dur / 2;
        t = t1;
        const stamps = [];
        for (let i = 0; i < 42; i++)
          stamps.push({
            x: sp.x + gauss() * sp.sx,
            y: sp.y + gauss() * sp.sy,
            r: 14 + Math.random() * 26,
            a: 0.5,
            ang: Math.random() * Math.PI,
            elong: Math.random() * 0.6,
          });
        washes.push({ stamps: pathOrder(stamps), t0, t1, clip: "fig" });
      }
      continue;
    }

    const cells = regionCells[id];
    if (!cells.length) {
      t += dur;
      continue;
    }

    // split the region into 1–4 spatial sub-areas
    const k = Math.max(1, Math.min(4, Math.round(cells.length / 2600)));
    const clusters = kmeans(cells, k);
    // paint the sub-areas in reading order: top → bottom, left → right
    clusters.sort((a, b) => {
      const ca = centroid(a),
        cb = centroid(b);
      return ca.y + ca.x * 0.35 - (cb.y + cb.x * 0.35);
    });

    const totalSize = clusters.reduce((s, c) => s + c.length, 0);

    for (const cl of clusters) {
      const share = cl.length / totalSize;
      const t0 = t,
        t1 = t + Math.max(0.7, dur * share);
      t = t1;
      const [rBig, rSmall] = radii;
      const nBig = clampN(cl.length / 300, 6, 24);
      const nSmall = clampN(cl.length / 210, 8, 30);
      const big = [],
        small = [];
      for (let i = 0; i < nBig; i++) {
        const c = cl[(Math.random() * cl.length) | 0];
        big.push({
          x: c.x + (Math.random() - 0.5) * 24,
          y: c.y + (Math.random() - 0.5) * 24,
          r: rBig * (0.7 + Math.random() * 0.5),
          a: 0.17,
          ang: (Math.random() - 0.5) * 0.6,
          elong: 1.6 + Math.random() * 1.2,
        });
      }
      for (let i = 0; i < nSmall; i++) {
        const c = cl[(Math.random() * cl.length) | 0];
        small.push({
          x: c.x + (Math.random() - 0.5) * 14,
          y: c.y + (Math.random() - 0.5) * 14,
          r: rSmall * (0.7 + Math.random() * 0.5),
          a: 0.3,
          ang: Math.random() * Math.PI,
          elong: Math.random() * 0.9,
        });
      }
      // wet pass walks the area first, refine pass retraces the same ground
      const stamps = pathOrder(big).concat(pathOrder(small));
      washes.push({ stamps, t0, t1, clip: isSubject(id) ? "fig" : "bg" });
    }
  }

  const subject = [], scene = [];
  for (const group of washes) addWash(group.clip === "fig" ? subject : scene, group);
  return [
    { marks: sketch, draw: drawStroke },
    { marks: subject, draw: drawDab, clip: "destination-in" },
    { marks: scene, draw: drawDab, clip: "destination-out" },
  ].filter((pass) => pass.marks.length).map((pass) => ({
    ...pass,
    start: pass.marks[0].time,
    end: pass.marks.at(-1).end,
    settled: 0,
  }));
}

const clampN = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));

function centroid(cells) {
  let sx = 0,
    sy = 0;
  for (const c of cells) {
    sx += c.x;
    sy += c.y;
  }
  return { x: sx / cells.length, y: sy / cells.length };
}

/* simple k-means over region cells → spatially coherent sub-areas */
function kmeans(cells, k) {
  if (k <= 1 || cells.length < 120) return [cells];
  const sorted = cells.slice().sort((a, b) => a.x + a.y - (b.x + b.y));
  let centers = [];
  for (let i = 0; i < k; i++) {
    const s = sorted[Math.floor(((i + 0.5) * sorted.length) / k)];
    centers.push({ x: s.x, y: s.y });
  }
  let groups = [];
  for (let it = 0; it < 8; it++) {
    groups = centers.map(() => []);
    for (const c of cells) {
      let bi = 0,
        bd = Infinity;
      for (let i = 0; i < k; i++) {
        const d = (c.x - centers[i].x) ** 2 + (c.y - centers[i].y) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      groups[bi].push(c);
    }
    for (let i = 0; i < k; i++) {
      if (!groups[i].length) continue;
      centers[i] = centroid(groups[i]);
    }
  }
  return groups.filter((g) => g.length > 40);
}

// Visit neighboring patches of the same pigment together.
function pathOrder(st) {
  if (st.length < 3) return st;
  const rest = st.slice().sort((a, b) => a.y + a.x * 0.5 - (b.y + b.x * 0.5));
  const out = [rest.shift()];
  while (rest.length) {
    const last = out[out.length - 1];
    let bi = 0,
      bd = Infinity;
    for (let i = 0; i < rest.length; i++) {
      const d = dist(last, rest[i]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    out.push(rest.splice(bi, 1)[0]);
  }
  return out;
}

function makeContour(x, y) {
  const pts = [{ x: x + (Math.random() - 0.5) * 6, y: y + (Math.random() - 0.5) * 6 }];
  let ang = tangentAt(x, y, Math.random() * Math.PI);
  if (Math.random() < 0.5) ang += Math.PI;
  const segs = 3 + ((Math.random() * 4) | 0);
  for (let i = 0; i < segs; i++) {
    const last = pts[pts.length - 1];
    const a2 = tangentAt(last.x, last.y, ang);
    const flip = Math.abs(angDiff(a2, ang)) > Math.PI / 2 ? Math.PI : 0;
    ang = ang + angDiff(a2 + flip, ang) * 0.55 + (Math.random() - 0.5) * 0.25;
    const len = 12 + Math.random() * 16;
    pts.push({ x: last.x + Math.cos(ang) * len, y: last.y + Math.sin(ang) * len });
  }
  return { pts, w: 10 + Math.random() * 8, blur: 5 };
}

function makeHatch(x, y) {
  const base = -0.55 + (Math.random() - 0.5) * 0.25;
  const pts = [{ x, y }];
  let dir = 1;
  const rows = 3 + ((Math.random() * 3) | 0);
  for (let i = 0; i < rows; i++) {
    const last = pts[pts.length - 1];
    const len = 60 + Math.random() * 70;
    pts.push({ x: last.x + Math.cos(base) * len * dir, y: last.y + Math.sin(base) * len * dir });
    const l2 = pts[pts.length - 1];
    pts.push({ x: l2.x + Math.cos(base + Math.PI / 2) * 16, y: l2.y + Math.sin(base + Math.PI / 2) * 16 });
    dir *= -1;
  }
  return { pts, w: 30 + Math.random() * 26, blur: 22 };
}

// Strokes overlap slightly. Use a fixed duration so the order in which
// they dry is also the order in which they started.
function addPencil(marks, strokes, start, end) {
  const duration = 0.08;
  strokes.forEach((s, i) => {
    const u = i / Math.max(1, strokes.length - 1);
    const time = start + (end - start - duration) * (u + 0.085 * Math.sin(2 * Math.PI * u));
    const pad = Math.ceil(s.w / 2 + s.blur * 2 + 2);
    const xs = s.pts.map((p) => p.x), ys = s.pts.map((p) => p.y);
    marks.push({
      ...s, time, end: time + duration,
      left: Math.min(...xs) - pad, right: Math.max(...xs) + pad,
      top: Math.min(...ys) - pad, bottom: Math.max(...ys) + pad,
    });
  });
}

// Each watercolor mark is the original loose cluster of five to seven
// overlapping dabs. Lay them down in brush order, a few frames apart.
function addWash(marks, { stamps, t0, t1 }) {
  const span = t1 - t0;
  // Start the next mark while the previous one is still soaking in.
  // All dabs in this group dry at the same rate, before the next group.
  const spread = Math.min(0.48, Math.max(0.13, 1.9 * span / stamps.length));
  const dabs = [];
  stamps.forEach((st, index) => {
    const u = index / Math.max(1, stamps.length - 1);
    const start = t0 + (span - spread) * (0.55 * u + 0.45 * u * u);
    const lobes = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < lobes; i++) {
      const fraction = i / (lobes - 1);
      const along = (fraction - 0.5) * st.r * st.elong;
      const x = st.x + Math.cos(st.ang) * along + (Math.random() - 0.5) * st.r * 0.5;
      const y = st.y + Math.sin(st.ang) * along + (Math.random() - 0.5) * st.r * 0.5;
      const r = st.r * (0.55 + Math.random() * 0.45);
      const time = start + fraction * 0.35 * spread;
      dabs.push({
        x, y, r, alpha: st.a, time, end: time + 0.65 * spread,
        left: x - r, right: x + r, top: y - r, bottom: y + r,
      });
    }
  });
  marks.push(...dabs.sort((a, b) => a.time - b.time));
}

function drawStroke(c, s, progress) {
  const segments = progress * (s.pts.length - 1);
  c.save();
  c.globalAlpha = smooth(progress * 4);
  c.strokeStyle = "#fff";
  c.lineCap = "round";
  c.lineJoin = "round";
  c.lineWidth = s.w;
  c.shadowColor = "#fff";
  c.shadowBlur = s.blur;
  c.beginPath();
  let { x, y } = s.pts[0];
  c.moveTo(x, y);
  for (let i = 0; i < segments; i++) {
    const p = s.pts[i], q = s.pts[i + 1];
    const ex = (p.x + q.x) / 2, ey = (p.y + q.y) / 2;
    // Split the active quadratic at the pencil tip, including partial bends.
    const u = Math.min(1, segments - i);
    const cx = x + (p.x - x) * u, cy = y + (p.y - y) * u;
    x = cx + (p.x + (ex - p.x) * u - cx) * u;
    y = cy + (p.y + (ey - p.y) * u - cy) * u;
    c.quadraticCurveTo(cx, cy, x, y);
  }
  c.stroke();
  c.restore();
}

// Preserve the full center and short feathered rim of the original brush.
// The footprint is shared, but every dab has its own size and position.
function brushTip() {
  const tip = document.createElement("canvas");
  tip.width = tip.height = 256;
  const c = tip.getContext("2d");
  const g = c.createRadialGradient(128, 128, 12.8, 128, 128, 128);
  g.addColorStop(0, "#fff");
  g.addColorStop(0.75, "rgba(255,255,255,0.85)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, 256, 256);
  return tip;
}

const tip = brushTip();

function drawDab(c, mark, progress) {
  const r = mark.r * (1 - 0.42 * (1 - progress) ** 2);
  c.globalAlpha = mark.alpha * smooth(progress);
  c.drawImage(tip, mark.x - r, mark.y - r, 2 * r, 2 * r);
}

// Work on one layer at a time. The base holds the previous passes, and
// the mask holds only settled marks. Wet marks grow on a temporary layer.
const base = layer(), texture = layer();
const mask = layer().getContext("2d"), wet = layer().getContext("2d");

function beginPass(pass) {
  base.getContext("2d").drawImage(canvas, 0, 0);
  mask.clearRect(0, 0, W, H);
  const c = texture.getContext("2d");
  if (!pass.clip) {
    c.drawImage(sketchL, 0, 0);
  } else {
    c.drawImage(colorL, 0, 0);
    c.globalCompositeOperation = pass.clip;
    c.drawImage(silhouette, 0, 0);
    c.globalCompositeOperation = "source-over";
  }
}

function renderPass(pass, t) {
  const { marks, draw } = pass;
  if (pass.settled === marks.length || marks[pass.settled].time > t) return;
  let left = W, top = H, right = 0, bottom = 0;
  for (let i = pass.settled; i < marks.length && marks[i].time <= t; i++) {
    const m = marks[i];
    left = Math.min(left, m.left);
    top = Math.min(top, m.top);
    right = Math.max(right, m.right);
    bottom = Math.max(bottom, m.bottom);
    if (t >= m.end) {
      draw(mask, m, 1);
      pass.settled++;
    }
  }

  // Rebuild only the patch touched by the brush. Repainting the same wet
  // marks into the permanent mask would darken them on faster displays.
  const x = Math.max(0, Math.floor(left)), y = Math.max(0, Math.floor(top));
  const w = Math.min(W, Math.ceil(right)) - x, h = Math.min(H, Math.ceil(bottom)) - y;
  if (w <= 0 || h <= 0) return;
  wet.save();
  wet.beginPath();
  wet.rect(x, y, w, h);
  wet.clip();
  wet.clearRect(x, y, w, h);
  wet.drawImage(mask.canvas, x, y, w, h, x, y, w, h);
  for (let i = pass.settled; i < marks.length && marks[i].time <= t; i++) {
    const m = marks[i];
    draw(wet, m, (t - m.time) / (m.end - m.time));
  }
  wet.globalAlpha = 1;
  wet.globalCompositeOperation = "source-in";
  wet.drawImage(texture, x, y, w, h, x, y, w, h);
  wet.restore();
  ctx.drawImage(base, x, y, w, h, x, y, w, h);
  ctx.drawImage(wet.canvas, x, y, w, h, x, y, w, h);
}

let elapsed = 0, lastFrame = null, rafId = null, finished = false;
let inView = !("IntersectionObserver" in window);
let passes, dryStart;

function paint() {
  stopAmbient();
  finished = false;
  repaintBtn.disabled = true;
  passes = planAll();
  dryStart = passes.at(-1).end + 0.4;
  elapsed = 0;
  lastFrame = null;
  ctx.fillStyle = "#fbf6ea";
  ctx.fillRect(0, 0, W, H);
  applyDaylight(ctx);
  beginPass(passes[0]);
  syncPlayback();
}

function frame(ts) {
  // Skip the lost time if the browser stalls instead of jumping ahead.
  if (lastFrame !== null) elapsed += Math.min(50, ts - lastFrame);
  lastFrame = ts;
  const t = elapsed / 1000;
  const pass = passes[0];
  if (pass && t >= pass.start) {
    renderPass(pass, t);
    if (t >= pass.end) {
      passes.shift();
      if (passes.length) beginPass(passes[0]);
      else base.getContext("2d").drawImage(canvas, 0, 0);
    }
  } else if (t >= dryStart) {
    const dry = smooth((t - dryStart) / 2.4);
    if (dry === 1) return finish();
    ctx.drawImage(base, 0, 0);
    ctx.globalAlpha = dry;
    ctx.drawImage(colorL, 0, 0);
    ctx.globalAlpha = 1;
  }
  updateFavicon(ts, false);
  rafId = requestAnimationFrame(frame);
}

// Let the lights and pool fade into motion as the painting dries.
let ambientId = null, ambientTime = 0, lastAmbient = null;
let twinkles = [];
let ripples = [];

function setupAmbient() {
  ambientTime = 0;
  const pick = (cells, n) => {
    const out = [];
    for (let i = 0; i < n && cells.length; i++) out.push(cells[(Math.random() * cells.length) | 0]);
    return out;
  };
  twinkles = pick(regionCells[R.LIGHTS], 26).map((c) => ({
    x: c.x,
    y: c.y,
    r: 7 + Math.random() * 12,
    ph: Math.random() * Math.PI * 2,
    sp: 0.4 + Math.random() * 0.7,
  }));
  ripples = pick(regionCells[R.POOL], 9).map((c) => ({
    x: c.x,
    y: c.y,
    w: 70 + Math.random() * 90,
    ph: Math.random() * Math.PI * 2,
    sp: 0.25 + Math.random() * 0.3,
  }));
  startAmbient();
}

function startAmbient() {
  if (inView && !document.hidden && ambientId == null) ambientId = requestAnimationFrame(ambientFrame);
}
function stopAmbient() {
  lastAmbient = null;
  if (ambientId != null) {
    cancelAnimationFrame(ambientId);
    ambientId = null;
  }
}

function ambientFrame(ts) {
  ambientId = null;
  if (!finished) return;
  if (lastAmbient !== null) {
    if (ts - lastAmbient < 1000 / 30 - 1) return startAmbient();
    ambientTime += Math.min(100, ts - lastAmbient);
  }
  lastAmbient = ts;
  const t = ambientTime / 1000;
  ctx.drawImage(colorL, 0, 0);

  ctx.save();
  ctx.globalAlpha = smooth(t / 1.5);
  ctx.globalCompositeOperation = "screen";
  // The string lights are brighter after dark.
  const boost = TOD === "night" ? 1.8 : 1;
  for (const tw of twinkles) {
    const a = (0.05 + 0.06 * (0.5 + 0.5 * Math.sin(t * tw.sp * Math.PI + tw.ph))) * boost;
    const g = ctx.createRadialGradient(tw.x, tw.y, 0, tw.x, tw.y, tw.r * 2.2);
    g.addColorStop(0, `rgba(255, 238, 190, ${a})`);
    g.addColorStop(1, "rgba(255, 238, 190, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(tw.x, tw.y, tw.r * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Pool reflections
  for (const rp of ripples) {
    const a = 0.028 + 0.028 * (0.5 + 0.5 * Math.sin(t * rp.sp * Math.PI + rp.ph));
    const x = rp.x + Math.sin(t * 0.35 + rp.ph) * 9;
    ctx.save();
    ctx.translate(x, rp.y);
    ctx.scale(1, 0.22);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rp.w);
    g.addColorStop(0, `rgba(225, 255, 248, ${a})`);
    g.addColorStop(1, "rgba(225, 255, 248, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rp.w, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
  startAmbient();
}

/* ---------- the favicon paints along ---------- */

const favLink = document.querySelector('link[rel="icon"]');
const favC = document.createElement("canvas");
favC.width = favC.height = 64;
let favLast = 0;

function updateFavicon(ts, force) {
  if (!favLink) return;
  if (!force && ts - favLast < 1000) return;
  favLast = ts;
  favC.getContext("2d").drawImage(canvas, 0, 0, 64, 64);
  favLink.setAttribute("type", "image/png");
  favLink.setAttribute("href", favC.toDataURL("image/png"));
}

function finish() {
  if (finished) return;
  finished = true;
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  ctx.drawImage(colorL, 0, 0);
  repaintBtn.disabled = false;
  document.getElementById("portrait-actions").removeAttribute("inert");
  updateFavicon(performance.now(), true);
  if (!reducedMotion) setupAmbient();
}

// The portrait sits below the biography on phones. Only spend animation
// time when the visitor can see it, including after a tab switch.
function syncPlayback() {
  if (!inView || document.hidden) {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = lastFrame = null;
    stopAmbient();
  } else if (finished) {
    if (!reducedMotion) startAmbient();
  } else if (rafId === null) {
    lastFrame = null;
    rafId = requestAnimationFrame(frame);
  }
}

async function init() {
  img.src = IMG_SRC;
  maskImg.src = MASK_SRC;
  try {
    await Promise.all([img.decode(), maskImg.decode()]);
    makeSketch();
  } catch {
    // Keep the original if it's still loading. The playground also ships
    // a copy in case the main image request failed.
    const loadBackup = () => { img.src = "/autoportrait/philip.jpg"; };
    if (!img.complete) img.addEventListener("error", loadBackup, { once: true });
    else if (!img.naturalWidth) loadBackup();
    img.alt = "Watercolor portrait of Philip Weiss";
    canvas.replaceWith(img);
    repaintBtn.remove();
    document.getElementById("portrait-actions").removeAttribute("inert");
    return;
  }

  if (!inView) {
    const threshold = 0.25;
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.intersectionRatio >= threshold;
      syncPlayback();
    }, { threshold });
    observer.observe(canvas);
  }
  document.addEventListener("visibilitychange", syncPlayback);
  repaintBtn.addEventListener("click", paint);
  if (reducedMotion) finish();
  else paint();
}

init();
