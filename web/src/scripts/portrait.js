import { pencil, figure, background } from "./portrait-paths.js";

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
const lights = [], pool = [];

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

  const clip = silhouette.getContext("2d");
  clip.drawImage(maskImg, 0, 0, W, H);
  const mask = clip.getImageData(0, 0, W, H);
  for (let i = 0; i < mask.data.length; i += 4) mask.data[i + 3] = mask.data[i];
  clip.putImageData(mask, 0, 0);

  // Sample actual highlights and reflections for the finished painting.
  for (let y = 2; y < H; y += 4)
    for (let x = 2; x < W; x += 4) {
      const i = (y * W + x) * 4;
      if (mask.data[i + 3] > 127) continue;
      const r = src.data[i], g = src.data[i + 1], b = src.data[i + 2];
      if (y < H * 0.15 && r > 245 && g > 230 && r >= g) lights.push({ x, y });
      if (y > H * 0.59 && g > r * 1.1 && b > r * 1.1) pool.push({ x, y });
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

// An uneven, feathered footprint. The paper grain stays in the source art.
// Vary the pressure and position once per replay so frames never resample them.
function brushTip(bleed) {
  const tip = document.createElement("canvas");
  tip.width = tip.height = 192;
  const c = tip.getContext("2d");
  const data = c.createImageData(tip.width, tip.height);
  for (let y = 0; y < tip.height; y++)
    for (let x = 0; x < tip.width; x++) {
      const dx = (x + 0.5) / tip.width * 2 - 1, dy = (y + 0.5) / tip.height * 2 - 1;
      const a = Math.atan2(dy, dx);
      const edge = 0.89 + 0.05 * Math.sin(5 * a) + 0.04 * Math.cos(9 * a) + 0.02 * Math.sin(23 * a);
      const d = Math.hypot(dx, dy) / edge;
      const core = smooth((1 - d * bleed) / 0.52);
      // A little pigment diffuses beyond the bristles on damp paper.
      const wash = 0.29 * smooth((1 - d) / 0.62);
      data.data[(y * tip.width + x) * 4 + 3] = 255 * Math.max(core, wash);
    }
  c.putImageData(data, 0, 0);
  return tip;
}

function smooth(fraction) {
  const p = Math.max(0, Math.min(1, fraction));
  return p * p * (3 - 2 * p);
}

const bleed = 1.7;
const graphiteTip = brushTip(1), watercolorTip = brushTip(bleed);

// Round each corner with a quadratic between adjacent midpoints. Measure
// the curve as we go so a tight bend and a long sweep have the same speed.
function trace(path, radius) {
  const points = [];
  let length = 0;
  const vary = () => (Math.random() - 0.5) * radius * 0.24;
  const coords = path.map((v) => v + vary());
  let x = coords[0], y = coords[1];
  points.push({ x, y, length });
  for (let i = 0; i < coords.length; i += 2) {
    const cx = coords[i], cy = coords[i + 1];
    const endX = (cx + (coords[i + 2] ?? cx)) / 2;
    const endY = (cy + (coords[i + 3] ?? cy)) / 2;
    for (let step = 1; step <= 16; step++) {
      const u = step / 16, v = 1 - u;
      const px = v * v * x + 2 * u * v * cx + u * u * endX;
      const py = v * v * y + 2 * u * v * cy + u * u * endY;
      const prev = points[points.length - 1];
      length += Math.hypot(px - prev.x, py - prev.y);
      points.push({ x: px, y: py, length });
    }
    x = endX;
    y = endY;
  }
  return { points, length };
}

function plan(draw, start) {
  const graphite = draw === pencil;
  const spread = graphite ? 0.09 : 0.46;
  const marks = [];
  let time = start;
  draw((seconds, radius, ...paths) => {
    const curves = paths.map((path) => trace(path, radius));
    const speed = curves.reduce((sum, c) => sum + c.length, 0) / seconds;
    for (const { points, length } of curves) {
      const steps = Math.ceil(length / (radius * 0.22));
      const duration = length / speed;
      let i = 1;
      for (let j = 0; j <= steps; j++) {
        const fraction = j / steps;
        const distance = fraction * length;
        while (i < points.length - 1 && points[i].length < distance) i++;
        const p = points[i - 1], q = points[i];
        const u = (distance - p.length) / (q.length - p.length);
        const pressure = 0.7 + 0.3 * Math.sin(fraction * Math.PI);
        marks.push({
          x: p.x + (q.x - p.x) * u,
          y: p.y + (q.y - p.y) * u,
          tip: graphite ? graphiteTip : watercolorTip,
          r: radius * pressure * (0.9 + Math.random() * 0.2) * (graphite ? 1 : bleed),
          alpha: (graphite ? 0.52 : 0.27) * pressure,
          // Slow the hand slightly as it touches down and lifts.
          time: time + duration * (fraction + 0.05 * Math.sin(2 * Math.PI * fraction)),
        });
      }
      time += duration;
    }
  });
  return { draw, start, end: time + spread, spread, marks, settled: 0 };
}

// Work on one layer at a time. The base holds the previous passes, and
// the mask holds only settled marks. Wet marks grow on a temporary layer.
const base = layer(), texture = layer();
const mask = layer().getContext("2d"), wet = layer().getContext("2d");

function beginPass(pass) {
  base.getContext("2d").drawImage(canvas, 0, 0);
  mask.clearRect(0, 0, W, H);
  const c = texture.getContext("2d");
  if (pass.draw === pencil) {
    c.drawImage(sketchL, 0, 0);
  } else {
    c.drawImage(colorL, 0, 0);
    c.globalCompositeOperation = pass.draw === figure ? "destination-in" : "destination-out";
    c.drawImage(silhouette, 0, 0);
    c.globalCompositeOperation = "source-over";
  }
}

function dab(c, mark, progress) {
  const r = mark.r * (1 - 0.6 * (1 - progress) ** 2);
  c.globalAlpha = mark.alpha * smooth(progress);
  c.drawImage(mark.tip, mark.x - r, mark.y - r, 2 * r, 2 * r);
}

function renderPass(pass, t) {
  const { marks, spread } = pass;
  if (pass.settled === marks.length) return;
  let left = W, top = H, right = 0, bottom = 0;
  for (let i = pass.settled; i < marks.length && marks[i].time <= t; i++) {
    const m = marks[i];
    left = Math.min(left, m.x - m.r);
    top = Math.min(top, m.y - m.r);
    right = Math.max(right, m.x + m.r);
    bottom = Math.max(bottom, m.y + m.r);
    if (t >= m.time + spread) {
      dab(mask, m, 1);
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
    dab(wet, marks[i], (t - marks[i].time) / spread);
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
  const sketch = plan(pencil, 0);
  const subject = plan(figure, sketch.end + 0.75);
  const scene = plan(background, subject.end + 0.35);
  passes = [sketch, subject, scene];
  dryStart = scene.end;
  elapsed = 0;
  lastFrame = null;
  ctx.fillStyle = "#fbf6ea";
  ctx.fillRect(0, 0, W, H);
  applyDaylight(ctx);
  beginPass(sketch);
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
  twinkles = pick(lights, 26).map((c) => ({
    x: c.x,
    y: c.y,
    r: 7 + Math.random() * 12,
    ph: Math.random() * Math.PI * 2,
    sp: 0.4 + Math.random() * 0.7,
  }));
  ripples = pick(pool, 9).map((c) => ({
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
