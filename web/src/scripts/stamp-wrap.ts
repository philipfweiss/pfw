import { surfaceRenderer } from "./stamp-surface";
import { renderDisplayRound } from "./stamp-colors";

const reduce = matchMedia("(prefers-reduced-motion: reduce)");

function wrapView(figure: HTMLElement) {
  const canvas = figure.querySelector("canvas")!;
  const caption = figure.querySelector("figcaption")!;
  const label = caption.querySelector("span")!;
  const button = caption.querySelector("button")!;
  const original = figure.querySelector("img");
  const description = canvas.getAttribute("aria-label")!;
  let draw: ReturnType<typeof surfaceRenderer>;
  let frame = 0, yaw = 0, tilt = .77, progress = 0;
  let wrapped = true;
  let drag: { id: number; x: number; y: number } | undefined;

  function paint(moving = false) {
    draw(progress, yaw, tilt, moving);
  }
  function animate(toTorus: boolean) {
    wrapped = toTorus;
    canvas.toggleAttribute("data-wrapped", wrapped);
    canvas.setAttribute("aria-label", wrapped ? description : "Unwrapped square board");
    button.textContent = wrapped ? "Unwrap" : "Wrap in 3D";
    label.hidden = !wrapped;
    cancelAnimationFrame(frame);
    const start = performance.now();
    const initial = progress;
    const target = Number(wrapped);
    const turn = yaw;
    const duration = reduce.matches ? 0 : Math.abs(initial - target) * 2700;
    function tick(now: number) {
      const t = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1;
      progress = initial + (target - initial) * t;
      yaw = turn + (wrapped ? .38 * t * t : 0);
      paint(t < 1);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    tick(start);
  }
  button.onclick = () => animate(!wrapped);

  function turn(dx: number, dy: number, moving = false) {
    cancelAnimationFrame(frame);
    progress = 1;
    yaw += dx;
    tilt -= dy;
    frame = requestAnimationFrame(() => paint(moving));
  }
  canvas.onkeydown = e => {
    if (!wrapped || !["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    turn(e.key === "ArrowLeft" ? -.2 : e.key === "ArrowRight" ? .2 : 0,
      e.key === "ArrowUp" ? -.2 : e.key === "ArrowDown" ? .2 : 0);
  };
  canvas.onpointerdown = e => {
    if (!wrapped || !e.isPrimary || e.button !== 0) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = e => {
    if (drag?.id !== e.pointerId) return;
    const scale = 5 / canvas.clientWidth;
    turn((e.clientX - drag.x) * scale, (e.clientY - drag.y) * scale, true);
    drag.x = e.clientX; drag.y = e.clientY;
  };
  canvas.onlostpointercapture = () => {
    drag = undefined;
    if (wrapped) turn(0, 0);
  };
  function show(image: ImageData, reset = true) {
    draw = surfaceRenderer(canvas, image);
    canvas.hidden = caption.hidden = false;
    if (original) original.hidden = true;
    if (reset) {
      yaw = progress = 0;
      tilt = .77;
      animate(true);
    } else paint();
  }
  return { show, stop: () => cancelAnimationFrame(frame) };
}

const hero = document.querySelector<HTMLElement>(".stamp-wrap[data-example]")!;
const color = document.querySelector<HTMLInputElement>("#stamp-colors")!;
const example = wrapView(hero);
function showExample(reset: boolean) {
  const board = renderDisplayRound({
    id: 0, cells: JSON.parse(hero.dataset.example!), size: 127, round: 127, color: color.checked,
  });
  example.show(new ImageData(new Uint8ClampedArray(board.rgba), 127, 127), reset);
}
showExample(true);
color.addEventListener("change", () => showExample(false));

const dialog = document.querySelector<HTMLDialogElement>(".stamp-viewer")!;
const title = dialog.querySelector("h3")!;
const surface = dialog.querySelector("canvas")!;
let current: ReturnType<typeof wrapView> | undefined;
dialog.onclose = () => { current?.stop(); current = undefined; };
dialog.onclick = e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
};
document.addEventListener("stamp:view", event => {
  const { name, round, size, cells } = (event as CustomEvent).detail;
  const board = renderDisplayRound({ id: 0, cells, size, round, color: color.checked });
  title.textContent = name + " · Round " + round + " · " + size + " × " + size;
  surface.setAttribute("aria-label", name + " on a torus. Drag or use arrow keys to turn it.");
  dialog.showModal();
  current = wrapView(dialog.querySelector("figure")!);
  current.show(new ImageData(new Uint8ClampedArray(board.rgba), size, size));
  surface.focus({ preventScroll: true });
});
