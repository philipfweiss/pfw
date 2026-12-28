import { combinedPile, position, radius, recordAvalanche, slots, splitPiles, trace, type Flight } from "./sandpile-avalanche";
import { Sandpile, SquareGrid } from "./sandpile-graph";
import { renderer, type Scene } from "./sandpile-scene";
import { timeline } from "./sandpile-timeline";
import type { openingFrames } from "./sandpile-pour.worker";

const number = new Intl.NumberFormat("en-US");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
function ease(a: number, b: number, t: number) {
  const u = clamp((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}

function scene(): Scene {
  return { angle: .55, tilt: .74, span: 7.8, lift: .05, balls: [], boards: [0, 100],
    tiles: new Float32Array(100), mix: 0, radius };
}

function moveGrains(s: Scene, flights: Flight[], t: number) {
  for (const f of flights) {
    if (f.to < 0 && t >= 1) continue;
    const p = position(f, t);
    s.balls.push({ ...p, tone: clamp((p.z - radius) * 1.9) });
  }
}

// Until the avalanche reaches the edge of this window we need only 25
// squares. Keep replenishing the middle from the 100,000-grain deposit.
// This lets the player start while the worker calculates the later waves.
function firstWaves() {
  const pile = new Sandpile(new SquareGrid(5, new Uint8Array(25).fill(1)), new Uint32Array(25));
  return Array.from({ length: 12 }, () => {
    pile.cells[12] = 4;
    pile.stable = false;
    const before = pile.cells.slice();
    const field = new Uint8Array(255 * 255);
    for (let i = 0; i < 25; i++) field[(125 + Math.floor(i / 5)) * 255 + 125 + i % 5] = before[i];
    const topplings = pile.topplings;
    pile.wave();
    return { field, topplings, flights: trace(before, pile.cells, 5) };
  });
}

// Only the visible bottom of the central column needs geometry. As its
// bottom four grains depart, the column drops by four diameters.
function stack(s: Scene, height: number, skip: number) {
  const dy = 2 * radius;
  const above = (s.span * .5 + s.lift + radius) / Math.max(.001, Math.cos(s.tilt));
  const visible = Math.min(height, Math.ceil(above / dy) + 5);
  for (let i = 0; i < visible; i++) {
    s.balls.push({ x: 0, y: 0, z: radius + dy * (i + skip), tone: .1 });
  }
}

function release(s: Scene, step: ReturnType<typeof firstWaves>[number], phase: number) {
  let level = 0;
  for (const f of step.flights) {
    const p = position(f, phase);
    if (f.from === 12) {
      const t = clamp(phase / .84);
      const u = ease(0, .87, t);
      p.x = u * f.end.x;
      p.y = u * f.end.y;
      p.z = mix(radius * (1 + 2 * level++), f.end.z, t * t) + 1.02 * t * (1 - t);
    }
    if (f.to === 12 && phase > .7) continue;
    s.balls.push({ ...p, tone: f.from === f.to ? 0 : .8 * Math.sin(Math.PI * phase) });
  }
  stack(s, 100000, 4 * (1 - ease(.32, .95, phase)));
}

// At this scale show the top four grains of each unstable square. Each
// burst represents a batch of topplings, one stream along each edge.
function expand(s: Scene, phase: number) {
  const grid = s.field!;
  const time = phase;
  const move = ease(0, 1, time);
  const edge = Math.ceil(s.span / 2) + 1;
  const r = radius, dy = r / Math.sqrt(3);
  const directions = [[-1, 0], [1, 0], [0, 1], [0, -1]];
  const base = [[-r,-dy,r],[r,-dy,r],[0,2*dy,r],[0,0,r*(1+Math.sqrt(8/3))]];
  for (let y = -edge; y <= edge; y++) {
    for (let x = -edge; x <= edge; x++) {
      const i = 32512 + 255 * y + x, height = grid[i];
      if (!height || i === 32512) continue;
      if (height < 4) {
        for (const p of slots(i, height, 255)) s.balls.push({ ...p, tone: 0 });
      } else {
        for (let k = 0; k < 4; k++) {
          const [dx, dy] = directions[k], [a, b, z] = base[k];
          s.balls.push({ x: x + mix(a, .86 * dx, move), y: y + mix(b, .86 * dy, move),
            z: mix(z, radius, move) + 1.2 * time * (1 - time), tone: time * (1 - time) });
        }
      }
    }
  }
}

export function playPour(root: HTMLElement) {
  const job = new Worker(new URL("./sandpile-pour.worker.ts", import.meta.url), { type: "module" });
  job.postMessage(null);
  const render = renderer(root.querySelector("canvas")!, true);
  const key = root.querySelectorAll<HTMLElement>(".key")[4];
  const opening = firstWaves();
  const beats = [0, .73, 1.32, 1.82, 2.44, 3.19, 3.56, 3.88, 4.23, 4.63, 4.98, 5.25, 5.48];
  const seconds = 15;
  let frames: ReturnType<typeof openingFrames> | undefined;
  let last = 0;
  const show = (fraction: number) => {
    last = fraction;
    const time = seconds * fraction;
    const s = scene();
    // Track the growing disk instead of letting it run out of the frame.
    // The board reaches an overhead view only after the outer rings form.
    s.angle = .56 - .25 * ease(.2, 9, time) - .31 * ease(10.2, 14.95, time);
    s.tilt = .64 + .17 * ease(0, 7, time) + (Math.PI / 2 - .81) * ease(10.25, 14.95, time);
    s.lift = .41 * (1 - ease(.4, 6, time));
    s.span = 3.28 + 3.06 * ease(1.1, 3.7, time) + 1.15 * ease(4.6, 5.48, time);
    let topplings = 0;
    if (time >= beats[12] && !frames) return "Calculating…";
    if (time < beats[12] || !frames) {
      let k = 0;
      while (k < 11 && time >= beats[k + 1]) k++;
      const step = opening[k];
      const t = clamp((time - beats[k]) / (beats[k + 1] - beats[k]) * 1.08);
      s.field = step.field;
      s.nextField = opening[k + 1]?.field ?? frames?.[12].cells;
      s.blend = ease(.62, 1, t);
      release(s, step, t);
      topplings = t >= .84 && k < 11 ? opening[k + 1].topplings : step.topplings;
    } else {
      // Ease between individual waves and time-lapse without a speed jump.
      const slow = 16 / 2.12, fast = (frames.length - 29) / (seconds - 7.6);
      const elapsed = time - 7.6;
      const ramp = clamp((elapsed + .55) / 1.1);
      const tick = 28 + elapsed * slow + (fast - slow) * (elapsed >= .55 ? elapsed : .55 * ramp * ramp);
      const k = fraction === 1 ? frames.length - 1 : Math.floor(tick);
      s.field = frames[k].cells;
      s.nextField = frames[k + 1]?.cells;
      s.blend = tick - k;
      topplings = frames[k].topplings;
      // The camera follows successively larger neighborhoods. Matching
      // the slope on either side of each key keeps the pullback smooth.
      const stops = [[12,7.49,0],[20,12,.9],[28,20,1.45],[46,57,2.35],[77,132,2.18],
        [106,190,1.69],[142,231,.73],[204,255,0],[256,255,0]];
      const j = stops.findIndex(([n]) => n >= tick);
      if (j >= 1) {
        const [a, lo, left] = stops[j - 1], [b, hi, right] = stops[j];
        const u = (tick - a) / (b - a);
        s.span = mix(lo, hi, u*u*(3-2*u)) + u*(1-u)*(b-a)*(left*(1-u) - right*u);
      }
      if (fraction === 1) s.span = 255;
      s.mix = ease(170, 256, tick);
      s.radius *= 1 - s.mix;
      s.distant = tick >= 35;
      if (!s.distant) expand(s, tick - k);
      if (s.mix < 1) {
        const center = mix(frames[k].center, frames[k + 1]?.center ?? frames[k].center, s.blend);
        stack(s, Math.round(center), 0);
      }
    }
    render(s);
    key.hidden = fraction === 1;
    return !topplings ? "100,000 grains" : number.format(topplings) + (topplings === 1 ? " toppling" : " topplings");
  };
  timeline(root, seconds * 1000, show, !reduced.matches, undefined, reduced.matches);
  job.onmessage = ({ data }: MessageEvent<ReturnType<typeof openingFrames>>) => {
    job.terminate();
    frames = data;
    if (last >= beats[12] / seconds) {
      const text = show(last);
      root.querySelector<HTMLElement>(".phase")!.textContent = text;
      root.querySelector("input")!.setAttribute("aria-valuetext", text);
    }
  };
  job.onerror = () => {
    root.querySelector<HTMLElement>(".movie")!.textContent = "The animation couldn’t load. Reload to try again.";
  };
}

function operands() {
  const [a, b] = splitPiles();
  return Array.from(a, (height, i) => {
    const target = slots(i, height + b[i], 5);
    return [slots(i, height, 5), slots(i, b[i], 5)].flatMap((pile, right) =>
      pile.map((p, j) => ({ p, q: target[j + (right ? height : 0)], right, site: i })));
  }).flat();
}

export function playAddition(root: HTMLElement) {
  const render = renderer(root.querySelector("canvas")!, false);
  const canvas = root.querySelector("canvas")!;
  const sign = root.querySelector<HTMLElement>(".plus")!;
  const matrices = [...root.querySelectorAll<HTMLElement>(".matrix")];
  const [a, b] = splitPiles();
  // Render the LaTeX once on the server. The player just chooses the
  // matching board state, including when a reader scrubs backwards.
  for (const el of matrices) {
    el.querySelectorAll("mtd").forEach((cell, i) => {
      cell.setAttribute("data-height", el.dataset.heights![i]);
    });
  }
  let shown = -1;
  function showMatrix(index: number) {
    if (shown === index) return;
    shown = index;
    matrices.forEach((el, i) => el.hidden = index === 0 ? i > 1 : i !== index);
    sign.hidden = index !== 0;
  }
  const inputs = operands();
  const waves = recordAvalanche(new Sandpile(new SquareGrid(5, new Uint8Array(25).fill(1)), combinedPile()));
  let rotation = 0, current = 0;

  function draw(fraction: number) {
    current = fraction;
    const s = scene();
    const time = fraction * 12.3 - .9;
    const merge = ease(1.3, 3.65, time);
    s.angle = rotation + .34 + .23 * merge;
    s.tilt = .78 - .07 * merge;
    s.span = mix(15.75, 7.66, merge);
    s.lift = .05 + .32 * Math.sin(Math.PI * merge);
    const left = -3.94 * (1 - merge);
    s.boards = [left, 3.94 + 6 * ease(1.53, 3.24, time)];
    const fold = ease(2.68, 3.38, time);
    sign.style.opacity = String(1 - ease(2.63, 2.97, time));
    matrices[0].style.transform = "translateX(" + (50 * fold) + "%)";
    matrices[1].style.transform = "translateX(" + (-50 * fold) + "%)";
    matrices[0].style.opacity = matrices[1].style.opacity = String(1 - ease(3.04, 3.38, time));
    if (time < 4.9) {
      for (const { p, q, right, site } of inputs) {
        // Lift the second pile as a whole, then rain it into the first,
        // row by row. The stationary grains roll into the free slots.
        const u = right ? clamp((time - 1.13 - Math.floor(site / 5) * .065) / 2.02) : 0;
        const travel = right ? ease(.09, .87, u) : ease(1.8, 3.07, time);
        const dx = right ? mix(3.94, left, travel) : left;
        const arch = 2.37 * 4 * u * (1 - u);
        const bounce = Math.sin(Math.PI * clamp((time - 3.15 - Math.floor(site / 5) * .065) / .18));
        s.balls.push({
          x: mix(p.x, q.x, travel) + dx * Math.cos(s.angle),
          y: mix(p.y, q.y, travel) - dx * Math.sin(s.angle),
          z: mix(p.z, q.z, travel) + arch + (right ? .055 * bounce : 0),
          tone: right ? .65 * Math.sin(Math.PI * u) : 0,
        });
      }
      const lift = ease(1.26, 1.75, time);
      for (let j = 0; j < 25; j++) {
        s.tiles[2 * j] = a[j];
        s.tiles[2 * j + 1] = a[j] + b[j];
        s.tiles[50 + 2 * j] = s.tiles[51 + 2 * j] = lift < .5 ? b[j] : 0;
      }
      s.blend = ease(3.1, 3.42, time);
      showMatrix(time < 3.28 ? 0 : 2);
      render(s);
      return time < 1.32 ? "18 + 18 grains" : time < 3.48 ? "Adding the piles" : "4 in the middle";
    }
    const cursor = (time - 4.9) / 1.3;
    const i = Math.min(waves.length - 1, Math.floor(cursor));
    const wave = waves[i];
    const t = clamp((cursor - i) / .78);
    moveGrains(s, wave.flights, t);
    for (let j = 0; j < 25; j++) {
      s.tiles[2 * j] = wave.before[j];
      s.tiles[2 * j + 1] = wave.after[j];
    }
    s.blend = ease(.5, .86, t);
    showMatrix(2 + i + Number(t >= .78));
    render(s);
    if (i === 4 && t === 1) return "32 grains left";
    if (i === 2 && t >= .8) return "4 grains fall off";
    const count = wave.topplings - (i ? waves[i - 1].topplings : 0);
    return count === 1 ? "1 square topples" : count + " squares topple";
  }
  timeline(root, 12300, draw, !reduced.matches);
  function turn(delta: number) {
    rotation += delta;
    draw(current);
  }
  let previousX = 0;
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    previousX = e.clientX;
  };
  canvas.onpointermove = e => {
    if (!canvas.hasPointerCapture(e.pointerId)) return;
    turn((e.clientX - previousX) * Math.PI / canvas.clientWidth);
    previousX = e.clientX;
  };
  canvas.onkeydown = e => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    turn(e.key === "ArrowLeft" ? -.15 : .15);
  };
}
