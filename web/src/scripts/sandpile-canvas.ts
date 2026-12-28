import { palettes } from "./sandpile";
import { radius, slots } from "./sandpile-avalanche";
import type { Scene } from "./sandpile-scene";

// Reuse the same tile and grain highlights at every camera angle.
function sprite(size: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const image = document.createElement("canvas");
  image.width = image.height = size;
  paint(image.getContext("2d")!);
  return image;
}

function grain(light: string, mid: string, dark: string) {
  return sprite(96, c => {
    const g = c.createRadialGradient(31, 26, 1, 47, 46, 49);
    for (const [i, color] of ["#fffce0", light, mid, dark, mid].entries()) {
      g.addColorStop([0, .18, .57, .93, 1][i], color);
    }
    c.fillStyle = g;
    c.beginPath();
    c.arc(48, 48, 48, 0, Math.PI * 2);
    c.fill();
  });
}

// At the far end of the zoom, assemble one image from five prelit tiles.
// The same buffer fits either 63 × 63 detailed tiles or the entire grid.
function relief(c: CanvasRenderingContext2D, ivory: CanvasPattern, gold: HTMLCanvasElement, shadow: HTMLCanvasElement) {
  const layer = document.createElement("canvas").getContext("2d")!;
  layer.canvas.width = layer.canvas.height = 1536;
  const pixels = layer.createImageData(1536, 1536);
  const words = new Uint32Array(pixels.data.buffer);
  let previous: Uint8Array | undefined, tower = false, step = 0, slope = 0;
  let tiles: Uint32Array[] = [];

  function tile(height: number) {
    const image = sprite(48, g => {
      g.setTransform(48, 0, 0, 48, 24, 24);
      g.fillStyle = ivory;
      g.fillRect(-.5, -.5, 1, 1);
      g.fillStyle = palettes.Ceramic[height];
      g.fillRect(-.48, -.48, .96, .96);
      const points = slots(0, height, 1);
      // Match the slightly larger grains used for the distant WebGL view.
      g.scale(.208 / radius, .208 / radius);
      for (const p of points) g.drawImage(shadow, p.x - .21, p.y - .21, .53, .53);
      for (const p of points) g.drawImage(gold, p.x - radius, p.y - radius - p.z * slope, 2 * radius, 2 * radius);
    });
    const thumb = sprite(step, g => {
      g.imageSmoothingQuality = "high";
      g.drawImage(image, 0, 0, step, step);
    });
    return new Uint32Array(thumb.getContext("2d")!.getImageData(0, 0, step, step).data.buffer);
  }

  return (field: Uint8Array, reach: number, tilt: number, hasTower: boolean) => {
    const size = reach < 31 ? 24 : reach < 63 ? 12 : 6;
    const lean = Math.min(.5, Math.round(8 / Math.tan(tilt)) / 8);
    if (step !== size || slope !== lean) {
      step = size;
      slope = lean;
      tiles = [0, 1, 2, 3, 4].map(tile);
      previous = undefined;
    }
    const side = 1536 / step - 1, half = (side - 1) / 2;
    if (previous !== field || tower !== hasTower) {
      const offset = (127 - half) * 256;
      for (let y = 0; y < side; y++) {
        for (let x = 0; x < side; x++) {
          const height = hasTower && x === half && y === half ? 0 : field[offset + y * 255 + x];
          const source = tiles[Math.min(4, height)];
          let i = 0, dest = (y * 1536 + x) * step;
          for (let row = 0; row < step; row++, dest += 1536) {
            for (let k = 0; k < step; k++) words[dest + k] = source[i++];
          }
        }
      }
      layer.putImageData(pixels, 0, 0);
      previous = field;
      tower = hasTower;
    }
    c.drawImage(layer.canvas, 0, 0, side * step, side * step, -side / 2, -side / 2, side, side);
  };
}

export function canvasScene(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const gold = grain("#ffe397", "#f6ac30", "#ac5214");
  const orange = grain("#ffc169", "#fa651d", "#9c2a0b");
  const shadow = sprite(64, g => {
    const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, "#231c15");
    fade.addColorStop(1, "transparent");
    g.fillStyle = fade;
    g.fillRect(0, 0, 64, 64);
  });
  const ivory = c.createPattern(sprite(128, tile => {
    tile.fillStyle = "#a5a9a5";
    tile.fillRect(0, 0, 128, 128);
    const shade = tile.createLinearGradient(12, 0, 85, 128);
    shade.addColorStop(0, "#fffefa");
    shade.addColorStop(1, "#e8e6df");
    tile.fillStyle = shade;
    tile.beginPath();
    tile.roundRect(1.5, 1.5, 125, 125, 5);
    tile.fill();
    tile.strokeStyle = "#ffffffcf";
    tile.lineWidth = 1.6;
    tile.stroke();
  }), "repeat")!;
  ivory.setTransform(new DOMMatrix().translate(-.5, -.5).scale(1 / 128));
  const map = document.createElement("canvas").getContext("2d")!;
  map.canvas.width = map.canvas.height = 255;
  const pixels = map.createImageData(255, 255);
  const words = new Uint32Array(pixels.data.buffer);
  const palette = new Uint32Array(Uint8Array.from(palettes.Ceramic.flatMap(hex => [
    parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5), 16), 255,
  ])).buffer);
  let lastField: Uint8Array | undefined, drawRelief: ReturnType<typeof relief> | undefined;
  function paintMap(field: Uint8Array) {
    if (lastField === field) return;
    for (let i = 0; i < words.length; i++) words[i] = palette[Math.min(4, field[i])];
    map.putImageData(pixels, 0, 0);
    lastField = field;
  }

  function colorTiles(field: Uint8Array, halfWidth: number, halfHeight: number) {
    const nx = Math.min(127, Math.round(halfWidth)), ny = Math.min(127, Math.round(halfHeight));
    for (let y = -ny; y <= ny; y++) {
      const center = (y + 127) * 255 + 127;
      for (let x = -nx; x <= nx; x++) {
        const height = field[center + x];
        if (!height) continue;
        c.fillStyle = palettes.Ceramic[Math.min(height, 4)];
        c.fillRect(x - .48, y - .48, .96, .96);
      }
    }
  }

  return (s: Scene) => {
    const w = canvas.width, h = canvas.height, scale = w / s.span;
    const co = Math.cos(s.angle), si = Math.sin(s.angle);
    const down = Math.sin(s.tilt), up = Math.cos(s.tilt);
    const cx = w / 2, cy = h / 2 + s.lift * scale;
    const flat = (offset = 0, z = 0) => c.setTransform(
      scale * co, scale * si * down, -scale * si, scale * co * down, cx + offset * scale, cy - z * up * scale,
    );
    const front = () => c.setTransform(scale, 0, 0, scale, cx, cy);
    c.resetTransform();
    c.fillStyle = s.field && s.mix === 1 ? palettes.Ceramic[0] : "white";
    c.fillRect(0, 0, w, h);

    const balls = s.balls.map(({ x, y, z, tone }) => {
      const d = x * si + y * co;
      return { x: x * co - y * si, y: d * down - z * up, z, tone, depth: d * up + z * down };
    }).sort((a, b) => a.depth - b.depth);
    const r = s.radius;
    function drawBalls(behind: boolean) {
      front();
      for (const b of balls) {
        if (s.field && b.z < 0) continue;
        if (behind !== (b.z < 0 && b.depth < 0)) continue;
        if (Math.abs(b.tone) < 1) c.drawImage(gold, b.x - r, b.y - r, 2 * r, 2 * r);
        if (b.tone) {
          c.globalAlpha = Math.abs(b.tone);
          c.drawImage(orange, b.x - r, b.y - r, 2 * r, 2 * r);
          c.globalAlpha = 1;
        }
      }
    }
    if (s.field) {
      flat();
      if (s.mix < 1) {
        // Invert the camera transform to visit only the visible part of the grid.
        const dx = s.span / 2, dy = (h / (2 * scale) + Math.abs(s.lift)) / down;
        const ex = Math.abs(co) * dx + Math.abs(si) * dy, ey = Math.abs(si) * dx + Math.abs(co) * dy;
        if (s.distant) {
          drawRelief ??= relief(c, ivory, gold, shadow);
          drawRelief(s.field, Math.max(ex, ey), s.tilt, balls.length > 0);
        } else {
          c.fillStyle = ivory;
          c.fillRect(-127.5, -127.5, 255, 255);
          colorTiles(s.field, ex, ey);
        }
      }
      if (s.mix > 0) {
        paintMap(s.field);
        c.globalAlpha = s.mix;
        c.imageSmoothingEnabled = false;
        c.drawImage(map.canvas, -127.5, -127.5, 255, 255);
        c.imageSmoothingEnabled = true;
        c.globalAlpha = 1;
        if (s.mix === 1) return;
      }
    } else {
      drawBalls(true);
      const slab = new Path2D();
      slab.roundRect(-2.53, -2.53, 5.06, 5.06, .085);
      for (let j = 0; j < 2; j++) {
        const x = s.boards[j];
        if (Math.abs(x) > s.span / 2 + 4) continue;
        flat(x, -.31);
        c.shadowBlur = .22 * scale;
        c.shadowOffsetY = .05 * scale;
        c.shadowColor = "#0d22335c";
        c.fillStyle = "#273e4c";
        c.fill(slab);
        c.shadowColor = "transparent";
        for (let k = 6; k >= 0; k--) {
          flat(x, -.045 * k);
          c.fill(slab);
        }
        c.fillStyle = ivory;
        c.fillRect(-2.5, -2.5, 5, 5);
        for (let i = 0; i < 25; i++) {
          const index = 2 * i + j * 50;
          const height = s.tiles[index + Number((s.blend ?? 0) >= .5)];
          if (!height) continue;
          c.fillStyle = palettes.Ceramic[height];
          c.fillRect(i % 5 - 2.48, Math.floor(i / 5) - 2.48, .96, .96);
        }
      }
    }

    if (balls.length <= 400) {
      c.save();
      if (!s.field) {
        c.beginPath();
        for (const offset of s.boards) {
          flat(offset);
          c.rect(-2.5, -2.5, 5, 5);
        }
        c.clip();
      }
      front();
      for (const b of balls) {
        if (b.z < 0 || b.z > 1.2) continue;
        const size = r * 1.4 + b.z * .26;
        const x = b.x + .28 * b.z, y = b.y + b.z * (up + .24 * down);
        c.globalAlpha = .72 / (1 + b.z * 3);
        c.drawImage(shadow, x - size, y - size * down, 2 * size, 2 * size * down);
      }
      c.restore();
    }
    drawBalls(false);
  };
}
