import { animateStampPress } from "./animate-stamp-press";
import { setUpCloseUp } from "./stamp-close-up";
import { setUpIdentityHelp } from "./stamp-identity-help";
import { resultRound } from "./torus-round";
import { renderDisplayRound, type DisplayRequest } from "./stamp-colors";

const colorOption = document.querySelector<HTMLInputElement>("#stamp-colors")!;
colorOption.checked = true;

type Board = { rgba: ArrayBuffer; count: number };
type WorkerReply = (Board & { id: number }) | { id: number; error: string };

let worker: Worker | undefined;
let nextId = 0;
async function calculate(cells: number[][], size: number, round: number, color: boolean, signal: AbortSignal): Promise<Board> {
  const request: DisplayRequest = { id: ++nextId, cells, size, round, color };
  if (signal.aborted) throw signal.reason;
  let abort: (() => void) | undefined;
  let unreadable: (() => void) | undefined;
  try {
    const calculator = worker ??= new Worker(new URL("./torus-round.worker.ts", import.meta.url), { type: "module" });
    return await new Promise<Board>((resolve, reject) => {
      abort = () => reject(signal.reason);
      unreadable = () => reject(new Error("Could not read the calculated round."));
      signal.addEventListener("abort", abort, { once: true });
      calculator.addEventListener("messageerror", unreadable, { once: true });
      calculator.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.id !== request.id) return;
        if ("error" in data) reject(new Error(data.error));
        else resolve(data);
      };
      calculator.onerror = event => { event.preventDefault(); reject(new Error(event.message)); };
      calculator.postMessage(request);
    });
  } catch {
    worker?.terminate();
    worker = undefined;
    if (signal.aborted) throw signal.reason;
    return renderDisplayRound(request);
  } finally {
    if (abort) signal.removeEventListener("abort", abort);
    if (worker && unreadable) worker.removeEventListener("messageerror", unreadable);
    if (worker) worker.onmessage = worker.onerror = null;
  }
}

// Keep one worker for the gallery. While it is busy, each card needs only its latest request.
const waiting = new Map<HTMLElement, () => Promise<void>>();
let working = false;

async function runQueue() {
  if (working) return;
  working = true;
  try {
    while (waiting.size) {
      const [card, work] = waiting.entries().next().value!;
      waiting.delete(card);
      await work();
    }
  } finally {
    working = false;
  }
}

export function setUpStampCard(card: HTMLElement) {
  const controls = card.querySelector<HTMLFormElement>(".round-controls")!;
  const mark = controls.querySelector<HTMLButtonElement>("[data-identity-mark]")!;
  const backToIdentity = controls.querySelector<HTMLButtonElement>("[data-return-identity]")!;
  const input = controls.querySelector<HTMLInputElement>("[data-round-a]")!;
  const multiplier = controls.querySelector<HTMLInputElement>("[data-round-b]")!;
  const equation = controls.querySelector<HTMLOutputElement>("[data-product-result]")!;
  const action = controls.querySelector<HTMLButtonElement>("[data-multiply]")!;
  const destination = action.querySelector<HTMLElement>("[data-destination]")!;
  const navigation = card.querySelector<HTMLElement>("[data-board-nav]")!;
  const boardSize = card.querySelector("fieldset");
  const preview = card.querySelector<HTMLImageElement>('[data-side="127"] img');
  const canvas = card.querySelector<HTMLCanvasElement>(".round-board canvas")!;
  const closeUp = setUpCloseUp(card);
  const caption = card.querySelector<HTMLElement>(".round-board figcaption")!;
  const status = card.querySelector<HTMLElement>(".board-message")!;
  const heading = card.querySelector("h3")!;
  let name = heading.textContent;
  let cells: number[][] = JSON.parse(card.dataset.cells!);
  const dynamic = !card.hasAttribute("data-torus-card");
  let size = Number(boardSize?.querySelector<HTMLInputElement>(":checked")?.value ?? 127);
  const updateHelpSize = setUpIdentityHelp(controls, size);
  let round = size;
  let controller: AbortController | undefined;

  const view = card.querySelector<HTMLButtonElement>("[data-view-stamp]")!;
  const hasIntroPlayer = card.closest(".stamp-example") !== null;
  view.addEventListener("click", () => {
    if (!cells.length) return;
    card.dispatchEvent(new CustomEvent("stamp:view", { bubbles: true, detail: { name, round, size, cells } }));
  });

  function updateIdentityActions() {
    const atIdentity = card.hasAttribute("data-at-identity") && input.valueAsNumber === size;
    mark.hidden = !atIdentity;
    backToIdentity.hidden = atIdentity || !cells.length;
  }

  function setIdentityShown(shown: boolean) {
    card.toggleAttribute("data-at-identity", shown);
    updateIdentityActions();
  }

  function updateDestination(completedEquation = "") {
    updateIdentityActions();
    const valid = input.validity.valid && multiplier.validity.valid;
    action.disabled = !valid;
    const next = valid ? resultRound(input.valueAsNumber, multiplier.valueAsNumber, size) : null;
    destination.textContent = next === null ? "?" : String(next);
    const label = next === null
      ? `Destination round unavailable for ${name}`
      : `Animate ${name} to round ${next}`;
    action.setAttribute("aria-label", label);
    action.title = label;
    equation.value = valid ? completedEquation : `Enter a whole number between 1 and ${size}.`;
  }

  function updateControls() {
    // The opening player already shows the full 127-round example.
    view.hidden = hasIntroPlayer && size === 127 && round === 127;
    input.value = String(round);
    updateDestination();
  }

  function showBoard(board: Board, keepCloseUp = false) {
    setIdentityShown(round === size);
    if (!keepCloseUp) closeUp.showStill(new Uint8ClampedArray(board.rgba), size);
    canvas.width = canvas.height = size;
    const pixels = new ImageData(new Uint8ClampedArray(board.rgba), size, size);
    canvas.getContext("2d")!.putImageData(pixels, 0, 0);
    canvas.setAttribute("aria-label", `${name}, round ${round}, on a ${size} by ${size} torus.`);
    caption.textContent = `${board.count.toLocaleString("en-US")} marked ${board.count === 1 ? "square" : "squares"}`;
    card.dataset.drawn = "";
  }

  function selectRound(nextRound: number, product?: { a: number; b: number }, recolor = false) {
    controller?.abort();
    waiting.delete(card);
    card.dataset.interactive = "";
    round = nextRound;
    const color = colorOption.checked;
    if (!recolor) {
      setIdentityShown(false);
      updateControls();
    }
    status.textContent = "";
    if (dynamic && !cells.length) { closeUp.clear(); return; }
    // Only reuse a decoded preview. All other rounds, sizes and inks render
    // locally, keeping the last board visible until its replacement is ready.
    if (!product && color && round === size && size === 127 && preview?.complete && preview.naturalWidth) {
      setIdentityShown(true);
      closeUp.showImage(preview, size);
      delete card.dataset.drawn;
      canvas.width = canvas.height = 1;
      caption.textContent = "";
      return;
    }

    controller = new AbortController();
    const { signal } = controller;
    if (!recolor) status.textContent = product ? `Combining rounds ${product.a} and ${product.b}` : `Drawing round ${round}`;

    const finish = (board: Board, keepCloseUp = false) => {
      if (signal.aborted) return;
      showBoard(board, keepCloseUp);
      status.textContent = "";
      if (product) {
        const sum = product.a + product.b;
        const wrap = sum > size ? `, which wraps to round ${round}.` : "";
        updateDestination(`${product.a} + ${product.b} = ${sum}${wrap}`);
      }
    };

    const failed = (error: unknown) => {
      if (signal.aborted) return;
      if (product) {
        // A partial animation is disposable. The product itself is F^(a+b).
        try {
          finish(renderDisplayRound({ id: 0, cells, size, round: nextRound, color }));
          return;
        } catch (displayError) { error = displayError; }
      }
      console.error("Could not display the torus stamp round.", error);
      if (dynamic) {
        setIdentityShown(false);
        canvas.width = canvas.height = 1;
        canvas.setAttribute("aria-label", "This round could not be drawn.");
        closeUp.clear();
        caption.textContent = "";
        status.textContent = `Could not draw round ${round}. Try again.`;
        return;
      }
      status.textContent = `Could not draw round ${round}. Showing the identity.`;
      round = size;
      delete card.dataset.interactive;
      delete card.dataset.drawn;
      closeUp.clear();
      setIdentityShown(true);
      updateControls();
    };

    waiting.set(card, async () => {
      try {
        // Animation sources must stay binary. Color belongs to the displayed result.
        const board = await calculate(cells, size, product?.a ?? round, !product && color, signal);
        if (signal.aborted) return;
        if (!product) {
          finish(board);
          return;
        }
        canvas.width = canvas.height = size;
        canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(board.rgba), size, size), 0, 0);
        closeUp.showStill(new Uint8ClampedArray(board.rgba), size);
        card.dataset.drawn = "";
        canvas.setAttribute("aria-label", `Combining rounds ${product.a} and ${product.b} of ${name}.`);
        // Animation continues on this card while the shared worker serves the others.
        void animateStampPress({
          canvas, closeUp, size, cells, source: board.rgba, operandRound: product.b, colorRound: color ? nextRound : undefined, signal,
          onPhase: text => { if (!signal.aborted) status.textContent = text; },
        }).then(board => finish(board, true)).catch(failed);
      } catch (error) {
        failed(error);
      }
    });
    void runQueue();
  }

  colorOption.addEventListener("change", () => {
    if (cells.length) selectRound(round, undefined, true);
  });

  function updateBounds() {
    input.max = multiplier.max = String(size);
    updateHelpSize(size);
  }

  boardSize?.addEventListener("change", event => {
    const oldSize = size;
    size = Number((event.target as HTMLInputElement).value);
    const resize = (value: number) => value === oldSize ? size : Math.min(size, Math.max(1, value));
    const b = multiplier.valueAsNumber;
    updateBounds();
    multiplier.value = String(Number.isInteger(b) ? resize(b) : 1);
    selectRound(resize(round));
  });

  function multiply(b: number) {
    selectRound(resultRound(round, b, size), { a: round, b });
  }

  backToIdentity.addEventListener("click", () => {
    selectRound(size);
    navigation.querySelector<HTMLButtonElement>('[data-step="1"]')!.focus({ preventScroll: true });
  });
  controls.addEventListener("submit", event => {
    event.preventDefault();
    if (controls.reportValidity()) multiply(multiplier.valueAsNumber);
  });
  navigation.querySelectorAll<HTMLButtonElement>("button[data-step]").forEach(button => {
    button.addEventListener("click", () => {
      if (button.dataset.step === "1") multiply(1);
      else selectRound(round === 1 ? size : round - 1);
    });
  });

  input.addEventListener("input", () => {
    if (input.validity.valid && input.valueAsNumber !== round) selectRound(input.valueAsNumber);
    else updateDestination();
  });
  multiplier.addEventListener("input", () => updateDestination());

  updateBounds();
  if (dynamic) updateControls();
  else selectRound(size);
  navigation.hidden = false;
  controls.hidden = false;
  return (editedCells: number[][], selectedName?: string) => {
    if (selectedName) {
      name = selectedName;
      heading.textContent = name;
      view.setAttribute("aria-label", view.title = `Play ${name} in 3D`);
      card.querySelector(".stamp-close-up")!.setAttribute("aria-label", `Cell close-up for ${name}`);
    }
    cells = editedCells;
    if (!cells.length) {
      canvas.width = canvas.height = 1;
      canvas.removeAttribute("aria-label");
      caption.textContent = "";
    }
    multiplier.value = "1";
    selectRound(size);
  };
}
