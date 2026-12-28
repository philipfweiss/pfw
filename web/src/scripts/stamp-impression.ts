import { colorMark, hitColors } from "./stamp-colors.ts";
import { ease, type SurfaceOverlay } from "./stamp-surface.ts";
import { copiesSettled } from "./stamp-timeline.ts";

// The initial mark is the first origin. Its impression supplies exactly
// the origins for round two. Later rounds use the full-board evolution.
export function openingPress(cells: number[][], size: number, round: number,
                             color: boolean, ink: Uint8ClampedArray) {
  const origins = round === 1 ? [[0, 0]] : cells;
  const center = Math.floor(size * size / 2);
  const hits = new Map<number, number>();
  let placed = 0;
  ink.fill(255);

  // Keep even hits visible in gray until all the copies have landed.
  function deposit([x, y]: number[]) {
    for (const [dx, dy] of cells) {
      const i = center + (y + dy) * size + x + dx;
      const count = (hits.get(i) ?? 0) + 1;
      hits.set(i, count);
      if (color && count % 2) colorMark(ink, i, count);
      else ink.fill(count % 2 ? 0 : 157, 4 * i, 4 * i + 3);
    }
  }

  return (hold: number, reducedMotion = false) => {
    const step = hold * origins.length / (round === 1 ? .56 : .64);
    const index = Math.floor(step);
    const phase = step - index;
    const contact = .72;
    const landed = Math.min(origins.length, index + Number(phase >= contact));
    while (placed < landed) deposit(origins[placed++]);
    const mix = reducedMotion ? Number(hold >= copiesSettled) : ease((hold - (copiesSettled - .1)) / .1);
    if (index >= origins.length) return { mix };

    const overlay: SurfaceOverlay = (ctx, project) => {
      const [x, y] = origins[index];
      const [cx, cy] = project(x, y);
      const unit = project(x + 1, y)[0] - cx;
      const dark = color ? hitColors[0] : "#111";
      ctx.save();
      // Rings mark the squares still to stamp. The active ring stays
      // fixed as its copy comes down, like the origin in the inline key.
      for (let i = index; i < origins.length; i++) {
        const [ox, oy] = origins[i];
        ctx.beginPath();
        ctx.arc(...project(ox, oy), unit * .23, 0, Math.PI * 2);
        ctx.strokeStyle = "white";
        ctx.lineWidth = .21 * unit;
        ctx.stroke();
        ctx.strokeStyle = dark;
        ctx.lineWidth = (i === index ? .13 : .065) * unit;
        ctx.stroke();
      }
      if (reducedMotion) {
        ctx.restore();
        return;
      }
      const lift = 1 - ease((phase - .12) / (contact - .12));
      ctx.globalAlpha = ease(phase / .15) * (1 - ease((phase - contact) / .25));
      ctx.translate(cx, cy - unit * .65 * lift);
      ctx.scale(1 + .12 * lift, 1 + .12 * lift);
      ctx.translate(-cx, -cy);
      ctx.fillStyle = dark;
      ctx.strokeStyle = "white";
      ctx.lineWidth = .045 * unit;
      ctx.shadowColor = "rgba(15, 20, 50, .35)";
      ctx.shadowOffsetY = .55 * unit * lift;
      ctx.shadowBlur = .18 * unit * lift;
      ctx.beginPath();
      for (const [dx, dy] of cells) {
        const u = x + dx, v = y + dy;
        ctx.moveTo(...project(u - .5, v - .5));
        ctx.lineTo(...project(u + .5, v - .5));
        ctx.lineTo(...project(u + .5, v + .5));
        ctx.lineTo(...project(u - .5, v + .5));
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };
    return { mix, overlay };
  };
}
