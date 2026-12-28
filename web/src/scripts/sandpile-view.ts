import { palettes } from "./sandpile";

type Heights = Uint8Array | Uint32Array;
export const number = new Intl.NumberFormat("en-US");
const colors = new Map<string, Uint8ClampedArray[]>();

function rgb(palette: string[]) {
  const key = palette.join();
  if (!colors.has(key)) {
    colors.set(key, palette.map(color =>
      Uint8ClampedArray.from(color.slice(1).match(/../g)!, channel => parseInt(channel, 16))));
  }
  return colors.get(key)!;
}

function raster(image: ImageData, mask: Uint8Array, cells: Heights, palette: string[]) {
  const ink = rgb(palette);
  const pixels = image.data;
  for (let i = 0, p = 0; i < cells.length; i++, p += 4) {
    pixels[p + 3] = mask[i] ? 255 : 0;
    const color = ink[Math.min(4, cells[i])];
    pixels[p] = color[0];
    pixels[p + 1] = color[1];
    pixels[p + 2] = color[2];
  }
}

export function unpack(canvas: HTMLCanvasElement) {
  const cells = Uint8Array.from(canvas.dataset.initial!, Number);
  delete canvas.dataset.initial;
  return cells;
}

export function thumbnail(canvas: HTMLCanvasElement, mask: Uint8Array, cells: Uint8Array, palette: string[]) {
  const image = new ImageData(canvas.width, canvas.height);
  raster(image, mask, cells, palette);
  canvas.getContext("2d")!.putImageData(image, 0, 0);
}

export function boardView(root: HTMLElement, name = "Sandpile zero") {
  const canvas = root.querySelector<HTMLCanvasElement>(".sand-board")!;
  const figure = canvas.closest("figure")!;
  const home = figure.parentElement!;
  const dialog = home.querySelector("dialog")!;
  const ctx = canvas.getContext("2d")!;
  const source = document.createElement("canvas");
  const pixels = source.getContext("2d")!;
  const keys = [...figure.querySelectorAll<HTMLElement>(".key")];
  const enlarge = figure.querySelector<HTMLButtonElement>(".enlarge")!;
  const tip = figure.querySelector<HTMLElement>(".cell-tip")!;
  const reading = figure.querySelector<HTMLElement>(".reading")!;
  let image: ImageData;
  let n = 0;
  let cursor = 0;
  let heights: Heights;
  let active: Uint8Array;
  let lastPalette: string[] | undefined;

  function show(i: number, keyboard = false) {
    cursor = i;
    const x = i % n, y = Math.floor(i / n);
    const value = heights[i];
    const text = active[i] ? number.format(value) + (value === 1 ? " grain" : " grains") : "Off the board";
    tip.textContent = "(" + (x + 1) + ", " + (y + 1) + ") · " + text;
    tip.style.setProperty("--x", (x + .5) / n * 100 + "%");
    tip.style.setProperty("--y", (y + .5) / n * 100 + "%");
    tip.classList.toggle("below", y / n < .13);
    tip.hidden = false;
    if (keyboard) reading.textContent = tip.textContent;
  }

  function draw(mask: Uint8Array, cells: Heights, palette = palettes.Ceramic, opacity = 1) {
    const size = Math.sqrt(mask.length);
    const legendChanged = lastPalette !== palette;
    lastPalette = palette;
    heights = cells;
    active = mask;
    if (size !== n) {
      n = size;
      cursor = Math.floor(n / 2) * (n + 1);
      tip.hidden = true;
      canvas.width = canvas.height = n * Math.ceil(1000 / n);
      source.width = source.height = n;
      ctx.imageSmoothingEnabled = false;
      image = pixels.createImageData(n, n);
      canvas.setAttribute("aria-label", name + " on a " + n + " by " + n + " board");
    }
    raster(image, mask, cells, palette);
    pixels.putImageData(image, 0, 0);
    // Fade only the colors of moving piles. Each pixel stays in its own
    // square, and the inspector always reads the actual integer height.
    if (opacity === 1) ctx.clearRect(0, 0, canvas.width, canvas.width);
    ctx.globalAlpha = opacity;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.width);
    ctx.globalAlpha = 1;
    const w = canvas.width / n;
    if (n <= 14) {
      const ink = rgb(palette);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.strokeStyle = "#ffffff59";
      ctx.lineWidth = Math.ceil(w * .018);
      for (let i = 0; i < cells.length; i++) {
        if (!mask[i]) continue;
        const x = (i % n) * w, y = Math.floor(i / n) * w;
        ctx.strokeRect(x, y, w, w);
        const [r, g, b] = ink[Math.min(4, cells[i])];
        ctx.fillStyle = r * .299 + g * .587 + b * .114 > 143 ? "#111" : "white";
        const value = String(cells[i]);
        ctx.font = "500 " + w * Math.min(.41, 1.35 / value.length) + "px system-ui";
        ctx.fillText(value, x + w / 2, y + w / 2, w * .9);
      }
    }
    if (legendChanged) {
      keys.forEach((key, i) => key.querySelector("i")!.style.backgroundColor = palette[i]);
    }
    keys[4].hidden = !cells.some(h => h >= 4);
    if (!tip.hidden) show(cursor);
  }

  function pointer(e: PointerEvent) {
    const bounds = canvas.getBoundingClientRect();
    const x = Math.floor((e.clientX - bounds.left) / bounds.width * n);
    const y = Math.floor((e.clientY - bounds.top) / bounds.height * n);
    if (x < 0 || x >= n || y < 0 || y >= n) tip.hidden = true;
    else show(y * n + x);
  }
  canvas.addEventListener("pointerdown", pointer);
  canvas.addEventListener("pointermove", pointer);
  canvas.addEventListener("pointerleave", () => { tip.hidden = true; });
  canvas.addEventListener("blur", () => { tip.hidden = true; });
  canvas.addEventListener("focus", () => { if (canvas.matches(":focus-visible")) show(cursor, true); });
  canvas.addEventListener("keydown", event => {
    if (event.key === "ArrowUp") cursor -= cursor >= n ? n : 0;
    else if (event.key === "ArrowDown") cursor += cursor + n < n * n ? n : 0;
    else if (event.key === "ArrowLeft") cursor -= cursor % n ? 1 : 0;
    else if (event.key === "ArrowRight") cursor += cursor % n !== n - 1 ? 1 : 0;
    else return;
    event.preventDefault();
    show(cursor, true);
  });

  figure.querySelector(".save")!.addEventListener("click", () => {
    draw(active, heights, lastPalette);
    const link = document.createElement("a");
    link.download = (root.id === "sandpile-zero" ? "sandpile-zero" : "sandpile") + "-" + n + ".png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  });
  enlarge?.addEventListener("click", () => {
    if (dialog.open) { dialog.close(); return; }
    dialog.append(figure);
    enlarge.setAttribute("aria-label", enlarge.title = "Close enlarged board");
    enlarge.querySelector("path")!.setAttribute("d", "m5 5 14 14M19 5 5 19");
    dialog.showModal();
    enlarge.focus();
  });
  dialog?.addEventListener("click", event => { if (event.target === dialog) dialog.close(); });
  dialog?.addEventListener("close", () => {
    home.prepend(figure);
    enlarge.setAttribute("aria-label", enlarge.title = "Enlarge board");
    enlarge.querySelector("path")!.setAttribute("d", "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5");
    enlarge.focus({ preventScroll: true });
  });
  return { draw, canvas };
}
