import { examples, identity, known, recurrent, sumSteps } from "./sandpile-subtraction";
import { motions } from "./sandpile-tile";
import { timeline } from "./sandpile-timeline";

const clamp = (t: number) => Math.min(1, Math.max(0, t));
const names = ["Top left", "Top right", "Bottom left", "Bottom right"];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");

function caption(cells: Uint32Array) {
  const active = names.filter((_, i) => cells[i] >= 4);
  if (active.length === 1) return active[0] + " topples";
  if (active.length === 4) return "All four topple";
  return active.length === 2 ? "Two squares topple" : "Three squares topple";
}

// Keep the original two matrices on screen while the third follows the board.
function matrix(el: Element) {
  // KaTeX's source annotation describes only the server-rendered state.
  el.querySelector("annotation")?.remove();
  const numbers = el.querySelectorAll("mn");
  return (values: Uint32Array) => numbers.forEach((n, i) => {
    n.textContent = String(values[i]);
    n.closest("mtd")!.classList.toggle("unstable", values[i] >= 4);
  });
}

export function playExample(root: HTMLElement) {
  const zero = root.dataset.example === "identity";
  const chooser = root.querySelector<HTMLElement>(".choose-pile");
  const operator = root.querySelector<HTMLElement>("[data-operation]")!;
  const matrices = root.querySelectorAll(".calculation .pile-equation");
  const leftMatrix = matrix(matrices[0]), resultMatrix = matrix(matrices[2]);
  const question = root.querySelector<HTMLElement>(".outcome > span:last-child")!;
  const dots = root.querySelectorAll("circle"), shadows = root.querySelectorAll("ellipse");
  const tiles = root.querySelectorAll("[data-tile]");
  const right = zero ? identity : recurrent;
  let index = 0;
  let stop: (() => void) | undefined;

  function show() {
    stop?.();
    const left = zero ? examples[index] : known;
    leftMatrix(left);
    const steps = [left, ...sumSteps(left, right)];
    const moves = steps.slice(1).map((cells, i) => motions(steps[i], cells, i === 0));
    const phases = [zero ? "Add two per square" : "Add nine grains", ...steps.slice(1, -1).map(caption),
      zero ? "Original pile restored" : "Three on each square"];
    let lastState = -1;
    function draw(fraction: number) {
      // Hold before each wave to make it possible to spot the next topple.
      const time = fraction * (moves.length + .25);
      const step = Math.min(moves.length - 1, Math.floor(time));
      const t = clamp((time - step - .36) / .56);
      const state = step + (t === 1 ? 1 : 0);
      if (state !== lastState) {
        lastState = state;
        operator.textContent = state === 0 || state === moves.length ? "=" : "→";
        question.hidden = state !== 0;
        matrices[2].classList.toggle("pending", state === 0);
        if (state !== 0) resultMatrix(steps[state]);
        tiles.forEach((tile, i) => tile.classList.toggle("unstable", steps[state][i] >= 4));
      }
      const frame = moves[step];
      dots.forEach((ball, i) => {
        const shadow = shadows[i], motion = frame[i];
        if (!motion) {
          shadow.setAttribute("opacity", "0");
          ball.setAttribute("opacity", "0");
          return;
        }
        const { start, end, kind } = motion;
        const fade = kind === "drop" ? clamp(t * 5) : kind === "lose" ? clamp((1 - t) * 3) : 1;
        const u = kind === "drop" ? t * t : t * t * (3 - 2 * t);
        const arc = Math.sin(Math.PI * t);
        const x = start.x + (end.x - start.x) * u;
        const y = start.y + (end.y - start.y) * u;
        // Separate grains passing each other on the same edge.
        const dx = kind === "pass" ? (end.y - start.y) * .23 * arc : 0;
        const dy = kind === "pass" ? (start.x - end.x) * .23 * arc : 0;
        const lift = kind === "lose" ? 12 * arc : kind === "pass" ? 8 * arc : 0;
        ball.setAttribute("cx", String(x + dx));
        ball.setAttribute("cy", String(y + dy - lift));
        ball.setAttribute("opacity", String(fade));
        shadow.setAttribute("cx", String(x + dx + 4));
        shadow.setAttribute("cy", String((kind === "drop" ? end.y : y + dy) + 8));
        shadow.setAttribute("opacity", String(kind === "drop" ? u : fade * (1 - lift / 15)));
      });
      return phases[state];
    }
    stop = timeline(root, 1600 * (moves.length + .25), draw, !reduced.matches, undefined, reduced.matches);
  }
  if (chooser) {
    chooser.hidden = false;
    chooser.querySelectorAll("button").forEach((button, i) => {
      button.onclick = () => {
        index = (index + (i ? 1 : -1) + examples.length) % examples.length;
        chooser.querySelector("span")!.textContent = `Pile ${index + 1} of ${examples.length}`;
        show();
      };
    });
  }
  show();
}
