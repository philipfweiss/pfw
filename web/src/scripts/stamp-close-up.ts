import { selectDetailRegion, type DetailRegion } from './stamp-press-frames';

type Stage = 'place' | 'cancel' | 'final';

// Sampling is synchronous, so all cards can share one temporary backing store.
let scratch: HTMLCanvasElement | undefined;

const toggle = document.querySelector<HTMLInputElement>('#show-stamp-close-ups');
if (toggle) {
  const reader = toggle.closest<HTMLElement>('.blog-reader-wide')!;
  toggle.checked = false;
  toggle.addEventListener('change', () => {
    reader.toggleAttribute('data-stamp-close-ups', toggle.checked);
  });
  // Keep the viewport control outside the article's query container.
  const option = toggle.closest<HTMLLabelElement>('.close-up-option')!;
  reader.insertBefore(option, reader.querySelector('main'));
  option.hidden = false;
}

export function setUpCloseUp(card: HTMLElement) {
  const view = card.querySelector<HTMLElement>('.stamp-close-up')!;
  const canvas = view.querySelector('canvas')!;
  const outline = card.querySelector<HTMLElement>('.detail-outline')!;

  let refresh: (() => void) | undefined;

  function clear() {
    refresh = undefined;
    view.hidden = outline.hidden = true;
  }

  function whenVisible(paint: () => void) {
    refresh = paint;
    if (toggle?.checked) paint();
  }
  toggle?.addEventListener('change', () => {
    if (toggle.checked) refresh?.();
  });

  function draw(region: DetailRegion, size: number, stage: Stage, hits: ArrayLike<number>, origin?: number) {
    whenVisible(() => {
      try {
        const context = canvas.getContext('2d');
        if (!context) { clear(); return; }
        paint(context, region, size, stage, hits, origin);
      } catch {
        clear();
      }
    });
  }

  function paint(context: CanvasRenderingContext2D, region: DetailRegion, size: number, stage: Stage, hits: ArrayLike<number>, origin?: number) {
    const { width } = region;
    const span = canvas.width;
    const step = span / width;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, span, span);
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    for (let i = 0; i < hits.length; i++) {
      const n = hits[i];
      if (!n || (stage === 'final' && !(n & 1))) continue;
      const x = i % width;
      const y = Math.floor(i / width);
      const dark = Boolean(n & 1);
      context.fillStyle = dark ? '#000' : stage === 'cancel' ? '#dedede' : '#898989';
      context.fillRect(x * step, y * step, step, step);
      // At this scale only short counts are legible. The shading still shows parity.
      if (stage !== 'final' && n > 1 && n < 100) {
        context.fillStyle = dark ? '#fff' : '#111';
        context.font = `600 ${step * (n < 10 ? .88 : .72)}px system-ui, sans-serif`;
        context.fillText(String(n), (x + .5) * step, (y + .54) * step);
      }
    }
    context.strokeStyle = '#bdbdbd';
    context.lineWidth = .8;
    context.beginPath();
    for (let i = 1; i < width; i++) {
      context.moveTo(i * step, 0); context.lineTo(i * step, span);
      context.moveTo(0, i * step); context.lineTo(span, i * step);
    }
    context.stroke();

    if (origin !== undefined && stage === 'place') {
      const x = (origin % size) - region.x;
      const y = Math.floor(origin / size) - region.y;
      if (x >= 0 && y >= 0 && x < width && y < width) {
        context.beginPath();
        context.arc((x + .5) * step, (y + .5) * step, step * .43, 0, Math.PI * 2);
        context.strokeStyle = (hits[y * width + x] & 1) ? '#fff' : '#333';
        context.lineWidth = step * .09;
        context.stroke();
      }
    }
    outline.style.left = `${100 * region.x / size}%`;
    outline.style.top = `${100 * region.y / size}%`;
    outline.style.width = outline.style.height = `${100 * width / size}%`;
    view.hidden = outline.hidden = false;
  }

  function showStill(rgba: Uint8ClampedArray, size: number) {
    const region = selectDetailRegion(rgba, size);
    const cells = new Uint8Array(region.width ** 2);
    for (let i = 0; i < cells.length; i++) {
      const x = region.x + i % region.width;
      const y = region.y + Math.floor(i / region.width);
      cells[i] = Number(rgba[4 * (y * size + x)] === 0);
    }
    draw(region, size, 'final', cells);
  }

  function sampleImage(image: HTMLImageElement, size: number) {
    try {
      scratch ??= document.createElement('canvas');
      scratch.width = scratch.height = size;
      const sampler = scratch.getContext('2d');
      if (!sampler) { clear(); return; }
      sampler.drawImage(image, 0, 0, size, size);
      const rgba = sampler.getImageData(0, 0, size, size).data;
      // PNG readback can turn black into near-black after browser color conversion.
      // Normalize once so region selection and cell counts use the same binary pixels.
      for (let i = 0; i < rgba.length; i += 4) {
        rgba[i] = rgba[i + 1] = rgba[i + 2] = rgba[i] < 128 ? 0 : 255;
      }
      showStill(rgba, size);
    } catch {
      clear();
    } finally {
      if (scratch) scratch.width = scratch.height = 0;
    }
  }

  return {
    draw, showStill, clear,
    showImage(image: HTMLImageElement, size: number) {
      whenVisible(() => sampleImage(image, size));
    },
  };
}

export type StampCloseUp = ReturnType<typeof setUpCloseUp>;
