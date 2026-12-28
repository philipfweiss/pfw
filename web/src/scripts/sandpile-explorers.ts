import { boardMask, palettes } from "./sandpile";
import { collection, doubleZero, side, readPile } from "./sandpile-collection";
import { surfaceView } from "./sandpile-surface";
import type { Surface } from "./sandpile-wrapped";
import type { GalleryFrame } from "./sandpile-gallery";
import { timeline } from "./sandpile-timeline";
import { boardView, number, thumbnail, unpack } from "./sandpile-view";
import type { Request, Frame, calculate } from "./sandpile.worker";
import type { groupOrder } from "./sandpile-order";

const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const select = (id: string) => document.getElementById(id) as HTMLSelectElement;
const button = (id: string) => document.getElementById(id) as HTMLButtonElement;
const motion = matchMedia("(prefers-reduced-motion: reduce)");
function counted(n: number, unit: string) {
  return number.format(n) + " " + unit + (n === 1 ? "" : "s");
}

function sum(cells: Uint8Array | Uint32Array) {
  let total = 0;
  for (const height of cells) total += height;
  return total;
}

function value(el: HTMLInputElement, fallback: number) {
  const x = el.valueAsNumber;
  return Number.isFinite(x) ? Math.min(+el.max, Math.max(+el.min, Math.round(x))) : fallback;
}

// Each consumer has a single cancellable worker. Abandon superseded sizes
// immediately instead of making a slider wait for old calculations.
function calculator(onError: () => void) {
  let worker: Worker | undefined;
  let timer = 0;
  function stop() {
    clearTimeout(timer);
    worker?.terminate();
    worker = undefined;
  }
  function run<T>(request: Request | { action: "order"; size: number; mask: Uint8Array } | { action: "replay"; surface: Surface; size: number; mask: Uint8Array; cells: Uint32Array }, done: (result: T) => void, delay = 0) {
    stop();
    timer = window.setTimeout(() => {
      try {
        const job = worker = new Worker(new URL("./sandpile.worker.ts", import.meta.url), { type: "module" });
        job.onmessage = ({ data }) => {
          if (job !== worker) return;
          stop();
          done(data);
        };
        job.onerror = () => { if (job === worker) { stop(); onError(); } };
        job.postMessage(request);
      } catch { stop(); onError(); }
    }, delay);
  }
  return { run, stop };
}

function orderDisplay(root: HTMLElement) {
  const text = root.querySelector<HTMLElement>(".order")!;
  const job = calculator(() => { text.textContent = "Couldn’t calculate the group size."; });
  return (mask: Uint8Array, delay = 0) => {
    text.textContent = "Counting recurrent piles…";
    job.run<ReturnType<typeof groupOrder>>({ action: "order", size: Math.sqrt(mask.length), mask }, order => {
      if (order.exact) {
        text.textContent = number.format(BigInt(order.exact)) + (order.exact === "1" ? " group element" : " group elements");
      } else {
        let exp = Math.floor(order.log10);
        let coefficient = (10 ** (order.log10 - exp)).toFixed(4);
        if (+coefficient === 10) { coefficient = "1.0000"; exp++; }
        const power = document.createElement("sup");
        power.textContent = String(exp);
        text.replaceChildren("≈ " + coefficient + " × 10", power, " group elements");
      }
    }, delay);
  };
}

function playFrames(root: HTMLElement, frames: Frame[], render: (frame: Frame, last: boolean) => void) {
  const last = frames.at(-1)!;
  if (motion.matches || frames.length < 2) {
    render(last, true);
    return () => {};
  }
  const duration = Math.max(1300, frames.length * 17);
  let current = -1;
  return timeline(root, duration, fraction => {
    const i = Math.min(frames.length - 1, Math.floor(fraction * frames.length));
    if (i !== current) render(frames[i], false);
    current = i;
    return counted(frames[i].topplings, "toppling");
  }, true, () => render(last, true));
}

function zeroExplorer() {
  const root = document.getElementById("sandpile-zero")!;
  const view = boardView(root);
  const shape = select("zero-shape"), size = input("zero-size"), slider = input("zero-range");
  const tour = button("tour"), double = button("double-zero");
  const edit = button("edit-zero"), settings = document.getElementById("zero-settings")!;
  const stats = document.getElementById("zero-mass")!;
  const status = root.querySelector<HTMLElement>(".feedback")!;
  const order = orderDisplay(root);
  const original = unpack(view.canvas);
  let cells: Uint8Array = original;
  let n = 255, mask = boardMask(n, "square");
  let adding = false;
  let playing = false;
  let nextSize = 0;
  let cancel = () => {};
  const job = calculator(() => {
    setTour(false);
    status.textContent = "Couldn’t calculate this pile. Try a different size.";
    double.disabled = true;
  });

  function setTour(on: boolean) {
    playing = on;
    clearTimeout(nextSize);
    tour.setAttribute("aria-label", tour.title = on ? "Pause board sizes" : "Play board sizes");
    tour.querySelector("path")!.setAttribute("d", on ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M6 4 20 12 6 20Z");
  }

  function display(result: Uint8Array) {
    cells = result;
    view.draw(mask, cells);
    double.disabled = false;
    adding = false;
    updateBoardLabel();
    stats.textContent = n + " × " + n + " zero · " + counted(sum(cells), "grain");
    status.textContent = "";
    order(mask);
    if (playing) nextSize = window.setTimeout(tick, 900);
  }

  function updateBoardLabel() {
    edit.textContent = !settings.hidden || (n === 255 && shape.value === "square") ? "Change board" :
      n + " × " + n + " " + shape.selectedOptions[0].text.toLowerCase();
  }

  function change(side: number, delay = 0) {
    job.stop();
    cancel();
    n = side;
    size.value = slider.value = String(n);
    mask = boardMask(n, shape.value);
    double.textContent = "Add zero to itself";
    double.disabled = true;
    if (n === 255 && shape.value === "square") return display(original);
    status.textContent = "Finding zero…";
    job.run<ReturnType<typeof calculate>>({ action: "zero", size: n, mask }, ({ result }) => display(result), delay);
  }

  edit.onclick = () => {
    settings.hidden = !settings.hidden;
    edit.setAttribute("aria-expanded", String(!settings.hidden));
    if (settings.hidden) setTour(false);
    updateBoardLabel();
  };

  function tick() { change(n === 255 ? 2 : n + 1); }
  tour.onclick = () => { setTour(!playing); if (playing) tick(); };
  slider.oninput = () => { setTour(false); change(+slider.value, 55); };
  size.onchange = () => { setTour(false); change(value(size, n)); };
  shape.onchange = () => { setTour(false); change(n); };
  button("tiny-board").onclick = () => {
    setTour(false);
    shape.value = "square";
    if (settings.hidden) edit.click();
    change(2);
    root.scrollIntoView({ block: "center" });
  };
  double.onclick = () => {
    setTour(false);
    if (adding) {
      job.stop();
      cancel();
      double.textContent = "Add zero to itself";
      display(cells);
      return;
    }
    double.textContent = "Stop";
    adding = true;
    status.textContent = "Adding zero to itself…";
    job.run<ReturnType<typeof calculate>>({ action: "add", size: n, mask, cells, zero: cells }, ({ frames }) => {
      status.textContent = "";
      cancel = playFrames(root, frames, (frame, last) => {
        view.draw(mask, frame.cells);
        if (last) {
          status.textContent = counted(frame.topplings, "toppling") +
            (frame.cells.every((v, i) => v === cells[i]) ? ". The pile is unchanged." : "");
          double.textContent = "Add zero to itself";
          adding = false;
        }
      });
    });
  };
  display(cells);
}

function setUpGallery() {
  const gallery = document.getElementById("playground")!;
  const root = document.getElementById("pile-viewer") as HTMLDialogElement;
  const view = boardView(root, "Sandpile");
  const title = document.getElementById("preset-name")!;
  const caption = document.getElementById("recipe-caption")!;
  const status = root.querySelector<HTMLElement>(".feedback")!;
  const replay = button("replay-pile");
  const mode = button("surface-toggle");
  const figure = root.querySelector<HTMLElement>(".figure-home")!;
  const model = root.querySelector<HTMLCanvasElement>(".surface")!;
  const popup = document.getElementById("surface-preview")!;
  const mini = popup.querySelector("canvas")!;
  const presets = [...gallery.querySelectorAll<HTMLButtonElement>("[data-recipe]")];
  // Decode a few rows at a time as they approach the viewport. Opening
  // any item directly (including via the arrows) prepares it immediately.
  function prepare(i: number) {
    const el = presets[i];
    const recipe = collection[i];
    const mask = recipe.mask(side);
    const canvas = el.querySelector("canvas")!;
    const settled = readPile(canvas.dataset.initial!);
    delete canvas.dataset.initial;
    thumbnail(canvas, mask, settled, recipe.colors);
    return { ...recipe, mask, settled };
  }
  const ready: ReturnType<typeof prepare>[] = [];
  const picture = (i: number) => ready[i] ??= prepare(i);
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      picture(Number(target.getAttribute("data-recipe")));
      observer.unobserve(target);
    }
  }, { rootMargin: "480px" });
  presets.forEach(el => observer.observe(el));
  let chosen = 0;
  let playing = false;
  let cancel = () => {};
  let stopModel = () => {};
  let stopPreview = () => {};
  let timer = 0;
  const job = calculator(() => {
    showResult();
    status.textContent = "Couldn’t load the replay. Try again.";
  });

  function hidePreview() {
    clearTimeout(timer);
    stopPreview();
    stopPreview = () => {};
    popup.hidden = true;
  }

  function preview(i: number, delay: number) {
    hidePreview();
    timer = window.setTimeout(() => {
      if (root.open) return;
      const el = presets[i];
      const { left, right, top, height } = el.getBoundingClientRect();
      const example = picture(i);
      popup.querySelector("strong")!.textContent = example.name;
      popup.querySelector("p")!.textContent = example.caption;
      popup.hidden = false;
      const gap = 14, width = popup.offsetWidth, h = popup.offsetHeight;
      let x = right + gap, y = top + (height - h) / 2;
      if (x + width > innerWidth - 8) x = left - width - gap;
      if (x < 8) {
        x = (right + left - width) / 2;
        y = top > h + gap ? top - h - gap : top + height + gap;
      }
      popup.style.left = Math.max(8, Math.min(innerWidth - width - 8, x)) + "px";
      popup.style.top = Math.max(8, Math.min(innerHeight - h - 8, y)) + "px";
      stopPreview = surfaceView(mini, example);
    }, delay);
  }

  function stop() {
    cancel();
    cancel = () => {};
    job.stop();
    stopModel();
    stopModel = () => {};
    status.textContent = "";
    playing = false;
    mode.hidden = false;
    replay.textContent = "Add zero to itself";
  }

  function showResult(surface = false) {
    stop();
    const example = picture(chosen);
    model.hidden = !surface;
    figure.hidden = surface;
    mode.textContent = surface ? "View flat" : "View in 3D";
    if (surface) {
      model.setAttribute("aria-label", example.name + " in 3D");
      stopModel = surfaceView(model, example);
    } else {
      view.draw(example.mask, example.settled, example.colors);
      view.canvas.setAttribute("aria-label", "Sandpile zero for " + example.name + " on a " + side + " by " + side + " grid");
    }
  }

  function choose(i: number, surface = root.open && !model.hidden) {
    hidePreview();
    chosen = i;
    const recipe = picture(i);
    title.textContent = recipe.name;
    caption.textContent = recipe.caption;
    if (!root.open) root.showModal();
    showResult(surface);
    root.scrollTop = 0;
  }

  presets.forEach((el, i) => {
    el.onpointerenter = e => { if (e.pointerType === "mouse") preview(i, 110); };
    el.onpointerleave = hidePreview;
    el.onfocus = () => { if (el.matches(":focus-visible")) preview(i, 0); };
    el.onblur = hidePreview;
    el.onclick = e => choose(i, e.pointerType === "touch");
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape") hidePreview(); });
  window.addEventListener("scroll", hidePreview, { passive: true });
  window.addEventListener("resize", hidePreview);
  mode.onclick = () => showResult(!!model.hidden);
  button("close-pile").onclick = () => root.close();
  root.onclose = () => { stop(); hidePreview(); };
  root.onclick = e => {
    if (e.target !== root) return;
    const b = root.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) root.close();
  };
  button("previous-pile").onclick = () => choose((chosen + collection.length - 1) % collection.length);
  button("next-pile").onclick = () => choose((chosen + 1) % collection.length);
  root.onkeydown = e => {
    if (e.target instanceof HTMLInputElement || e.target === view.canvas) return;
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
      e.preventDefault();
      button(e.key === "ArrowLeft" ? "previous-pile" : "next-pile").click();
    }
  };

  replay.onclick = () => {
    if (playing) return showResult();
    const { mask, colors, surface, settled } = picture(chosen);
    const initial = doubleZero(settled);
    showResult();
    playing = true;
    mode.hidden = true;
    replay.textContent = "Show zero";
    view.draw(mask, initial, colors);
    job.run<GalleryFrame[]>({ action: "replay", size: side, mask, surface, cells: initial }, frames => {
      // Hold the initial arrangement and the first round long enough to
      // see which neighbors return a grain. Later rounds run in time-lapse.
      let previous = -1;
      const duration = 1350 + Math.max(2200, 25 * frames.length);
      cancel = timeline(root, duration, fraction => {
        const ms = duration * fraction;
        const index = ms < 550 ? 0 : ms < 1350 ? 1 :
          2 + Math.floor((ms - 1350) / (duration - 1350) * (frames.length - 2));
        const k = Math.min(frames.length - 1, index);
        const frame = frames[k];
        if (previous !== k) {
          const blend = previous >= 8 && k === previous + 1 && k < frames.length - 1 ? .54 : 1;
          view.draw(mask, frame.cells, colors, blend);
          previous = k;
        }
        return k === 0 ? "0 + 0" : k === frames.length - 1 ? "Zero" : "Round " + number.format(frame.round);
      }, true, showResult);
    });
  };
}

export function setUpSandpiles() {
  zeroExplorer();
  setUpGallery();
}
