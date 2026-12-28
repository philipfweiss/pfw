import { evolution } from "./stamp-evolution";
import { openingPress } from "./stamp-impression";
import { ease, surfaceRenderer } from "./stamp-surface";
import { copiesSettled, showCopies, timeline } from "./stamp-timeline";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");
const color = document.querySelector<HTMLInputElement>("#stamp-colors")!;

interface Stamp {
  name: string;
  cells: number[][];
  size: number;
  round: number;
}

function player(figure: HTMLElement, stamp: Stamp) {
  const { name, cells, size, round: end } = stamp;
  const canvas = figure.querySelector("canvas")!;
  const caption = figure.querySelector("figcaption")!;
  const play = caption.querySelector("button")!;
  const icon = play.querySelector("path")!;
  const range = caption.querySelector("input")!;
  const label = caption.querySelector<HTMLElement>(".round")!;
  const preview = figure.querySelector("img");
  const clock = timeline(end, size, cells.length);
  const calculate = evolution(cells, size);
  const surface = surfaceRenderer(canvas, size);
  // A custom stamp can reach five squares to either side of its origin.
  const openingWidth = Math.max(9, 2 + 3 * Math.max(...cells.flat().map(Math.abs)));
  const previous = new Uint8ClampedArray(4 * size * size);
  let pixels: Uint8ClampedArray<ArrayBuffer>;
  let press: ReturnType<typeof openingPress> | undefined;
  let last = -1;
  let frame = 0, start = 0;
  let playing = false, finished = true;

  function describe(round: number) {
    range.value = String(round);
    label.textContent = "Round " + round;
    range.setAttribute("aria-valuetext", "Round " + round + " of " + end);
    canvas.setAttribute("aria-label", name + ", round " + round + " on a " + size + " by " + size + " board.");
  }
  function flat() {
    // Use the exact original pixels at rest, including after a replay.
    if (preview && color.checked && (!preview.complete || preview.naturalWidth)) {
      preview.hidden = false;
      canvas.hidden = true;
    } else {
      if (preview) preview.hidden = true;
      canvas.hidden = false;
      canvas.dataset.flat = "";
      canvas.width = canvas.height = size;
      const rgba = calculate(end, color.checked);
      canvas.getContext("2d")!.putImageData(new ImageData(rgba, size, size), 0, 0);
    }
    last = -1;
    describe(end);
  }

  function paint() {
    if (finished) { flat(); return; }
    const { round, hold, unfurl } = clock.read();
    if (last !== round) {
      if (preview) preview.hidden = true;
      canvas.hidden = false;
      delete canvas.dataset.flat;
      const sequential = last >= 0 && round === last + 1 && playing;
      press = sequential && showCopies(round, cells.length)
        ? openingPress(cells, size, round, color.checked, previous) : undefined;
      if (sequential && !press) previous.set(pixels);
      pixels = calculate(round, color.checked);
      if (!sequential) previous.set(pixels);
      last = round;
      describe(round);
    }

    // Keep the camera still while placing the first copies. Pull back
    // after cancellation to make room for the next round.
    const progress = showCopies(round, cells.length) ? ease((hold - copiesSettled) / (1 - copiesSettled)) : hold;
    const step = round === 0 || reduce.matches ? round : round - 1 + progress;
    const reveal = ease(step / Math.min(18, end));
    const zoom = 1 + (Math.max(1, size / openingWidth) - 1) * (1 - reveal) / (1 + .42 * step);
    const orbit = ease((step - 12) / Math.max(1, end - 12));
    const yaw = 2 * Math.PI * orbit;
    const tilt = -.12 - .78 * reveal;
    const impression = press?.(hold, reduce.matches);
    const mix = impression?.mix ?? (reduce.matches ? 1 : ease(hold / .65));
    // At the cut, unwind around the original meridian, never through the texture.
    surface(pixels, previous, mix, 1 - unfurl,
      unfurl > 0 || reduce.matches ? 0 : yaw, tilt, zoom, impression?.overlay);
  }

  function tick(now: number) {
    const step = clock.advance(start ? now - start : 0);
    start = now;
    if (step.unfurl === 1 || (reduce.matches && step.unfurl > 0)) {
      finished = true;
      pause();
      return;
    }
    paint();
    frame = requestAnimationFrame(tick);
  }
  function controls() {
    const label = playing ? "Pause" : finished ? "Play in 3D" : "Resume";
    play.querySelector("span")!.textContent = label;
    icon.setAttribute("d", playing ? "M1 0H5V12H1ZM7 0H11V12H7Z" : "M1 0 12 6 1 12Z");
  }
  function pause() {
    cancelAnimationFrame(frame);
    playing = false;
    controls();
    paint();
  }
  function run() {
    if (playing) return;
    if (finished) clock.seek(0);
    finished = false;
    playing = true;
    start = 0;
    controls();
    paint();
    frame = requestAnimationFrame(tick);
  }
  play.onclick = () => playing ? pause() : run();
  range.max = String(end);
  range.oninput = () => {
    const position = range.valueAsNumber;
    finished = position === end;
    clock.seek(position, true);
    last = -1;
    pause();
  };
  function refresh() {
    last = -1;
    paint();
  }
  if (preview) preview.onerror = flat;
  caption.hidden = false;
  if (preview) flat();
  else run();
  return {
    refresh, pause,
    stop() {
      cancelAnimationFrame(frame);
      play.onclick = range.oninput = null;
      canvas.width = canvas.height = 1;
    }
  };
}

const hero = document.querySelector<HTMLElement>(".stamp-wrap[data-example]")!;
const example = player(hero, { name: "Diamond lattice", cells: JSON.parse(hero.dataset.example!), size: 127, round: 127 });
color.addEventListener("change", example.refresh);
const dialog = document.querySelector<HTMLDialogElement>(".stamp-viewer")!;
const title = dialog.querySelector("h3")!;
let current: ReturnType<typeof player> | undefined;
dialog.onclose = () => { current?.stop(); current = undefined; };
dialog.onclick = e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
};
document.addEventListener("stamp:view", event => {
  example.pause();
  const stamp: Stamp = (event as CustomEvent).detail;
  title.textContent = stamp.name + " · " + stamp.size + " × " + stamp.size;
  dialog.showModal();
  current = player(dialog.querySelector("figure")!, stamp);
});
