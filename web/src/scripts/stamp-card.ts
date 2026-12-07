import { animateStampPress } from "./animate-stamp-press";
import { setUpCloseUp } from "./stamp-close-up";
import { setUpIdentityHelp } from "./stamp-identity-help";
import { resultRound, type RoundRequest } from "./torus-round";

type Board = { rgba: ArrayBuffer; count: number };
type WorkerReply = (Board & { id: number }) | { id: number; error: string };

let worker: Worker | undefined;
let nextId = 0;
function calculate(cells: number[][], size: number, round: number, signal: AbortSignal): Promise<Board> {
  const calculator = worker ??= new Worker(new URL("./torus-round.worker.ts", import.meta.url), { type: "module" });
  const request: RoundRequest = { id: ++nextId, cells, size, round };
  return new Promise((resolve, reject) => {
    function cleanUp() {
      signal.removeEventListener("abort", abort);
      calculator.onmessage = calculator.onerror = null;
    }
    function fail(error: unknown) {
      cleanUp();
      calculator.terminate();
      worker = undefined;
      reject(error);
    }
    function abort() { fail(signal.reason); }
    signal.addEventListener("abort", abort, { once: true });
    calculator.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.id !== request.id) return;
      cleanUp();
      if ("error" in data) reject(new Error(data.error));
      else resolve(data);
    };
    calculator.onerror = () => fail(new Error("Could not calculate this round."));
    calculator.postMessage(request);
  });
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
  const canvas = card.querySelector<HTMLCanvasElement>(".round-board canvas")!;
  const closeUp = setUpCloseUp(card);
  const caption = card.querySelector<HTMLElement>(".round-board figcaption")!;
  const status = card.querySelector<HTMLElement>(".board-message")!;
  const name = card.querySelector("h3")!.textContent;
  let cells: number[][] = JSON.parse(card.dataset.cells!);
  const custom = card.hasAttribute("data-custom-board");
  let size = Number(boardSize?.querySelector<HTMLInputElement>(":checked")?.value ?? 127);
  const updateHelpSize = setUpIdentityHelp(controls, size);
  let round = size;
  let controller: AbortController | undefined;
  let pendingImage: HTMLImageElement | undefined;

  function updateIdentityActions() {
    const atIdentity = card.hasAttribute("data-at-identity") && input.valueAsNumber === size;
    mark.hidden = !atIdentity;
    backToIdentity.hidden = atIdentity || !cells.length;
  }

  function setIdentityShown(shown: boolean) {
    card.toggleAttribute("data-at-identity", shown);
    updateIdentityActions();
  }

  function showIdentity() {
    setIdentityShown(true);
    delete card.dataset.drawn;
    const image = card.querySelector<HTMLImageElement>(`[data-side="${size}"] img`)!;
    if (image.complete && image.naturalWidth) closeUp.showImage(image, size);
    else {
      pendingImage = image;
      closeUp.clear();
    }
  }
  card.addEventListener("load", event => {
    if (pendingImage && event.target === pendingImage) {
      closeUp.showImage(pendingImage, size);
      pendingImage = undefined;
    }
  }, true);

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
    input.value = String(round);
    updateDestination();
  }

  function showBoard(board: Board, keepCloseUp = false) {
    setIdentityShown(round === size);
    if (!keepCloseUp) closeUp.showStill(new Uint8ClampedArray(board.rgba), size);
    if (round === size && !custom) {
      delete card.dataset.drawn;
      canvas.width = canvas.height = 1;
      caption.textContent = "";
      return;
    }
    canvas.width = canvas.height = size;
    const pixels = new ImageData(new Uint8ClampedArray(board.rgba), size, size);
    canvas.getContext("2d")!.putImageData(pixels, 0, 0);
    canvas.setAttribute("aria-label", `${name}, round ${round}, on a ${size} by ${size} torus.`);
    caption.textContent = `${board.count.toLocaleString("en-US")} marked ${board.count === 1 ? "square" : "squares"}`;
    card.dataset.drawn = "";
  }

  function selectRound(nextRound: number, product?: { a: number; b: number }) {
    controller?.abort();
    pendingImage = undefined;
    waiting.delete(card);
    round = nextRound;
    setIdentityShown(false);
    updateControls();
    status.textContent = "";
    if (custom && !cells.length) { closeUp.clear(); return; }
    if (round === size && !product && !custom) {
      showIdentity();
      return;
    }

    controller = new AbortController();
    const { signal } = controller;
    status.textContent = product ? `Combining rounds ${product.a} and ${product.b}` : `Drawing round ${round}`;
    let source: Board | undefined;

    const finish = (board: Board) => {
      if (signal.aborted) return;
      showBoard(board, Boolean(product));
      status.textContent = "";
      if (product) {
        const sum = product.a + product.b;
        const wrap = sum > size ? `, which wraps to round ${round}.` : "";
        updateDestination(`${product.a} + ${product.b} = ${sum}${wrap}`);
      }
    };

    const failed = () => {
      if (signal.aborted) return;
      if (source && product) {
        round = product.a;
        updateControls();
        showBoard(source);
        status.textContent = "Could not combine these rounds. Try again.";
        return;
      }
      if (custom) {
        if (product) round = product.a;
        updateControls();
        canvas.width = canvas.height = 1;
        canvas.setAttribute("aria-label", "This round could not be drawn.");
        closeUp.clear();
        caption.textContent = "";
        status.textContent = `Could not draw round ${round}. Try again.`;
        return;
      }
      status.textContent = `Could not draw round ${round}. Showing the identity.`;
      round = size;
      updateControls();
      showIdentity();
    };

    waiting.set(card, async () => {
      try {
        const board = await calculate(cells, size, product?.a ?? round, signal);
        if (signal.aborted) return;
        if (!product) {
          finish(board);
          return;
        }
        source = board;
        canvas.width = canvas.height = size;
        canvas.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(board.rgba), size, size), 0, 0);
        closeUp.showStill(new Uint8ClampedArray(board.rgba), size);
        card.dataset.drawn = "";
        canvas.setAttribute("aria-label", `Combining rounds ${product.a} and ${product.b} of ${name}.`);
        // Animation continues on this card while the shared worker serves the others.
        void animateStampPress({
          canvas, closeUp, size, cells, source: board.rgba, operandRound: product.b, signal,
          onPhase: text => { if (!signal.aborted) status.textContent = text; },
        }).then(finish).catch(failed);
      } catch {
        failed();
      }
    });
    void runQueue();
  }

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
  updateControls();
  navigation.hidden = false;
  controls.hidden = false;
  if (!custom) showIdentity();
  return (editedCells: number[][]) => {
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
