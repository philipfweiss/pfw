// Run with node --experimental-strip-types tools/sandpile_previews.mjs after changing any gallery board.
import { writeFileSync } from "node:fs";
import { collection, fill, side } from "../web/src/scripts/sandpile-collection.ts";
import { settleSurface } from "../web/src/scripts/sandpile-wrapped.ts";

// Computing these during a page request would delay the opening animation.
const rows = collection.map(design => {
  const mask = design.mask(side);
  const cells = settleSurface(side, mask, fill(mask), design.surface);
  const bytes = Buffer.alloc(Math.ceil(cells.length / 4));
  for (let i = 0; i < cells.length; i++) bytes[i >> 2] |= cells[i] << (2 * (i & 3));
  return bytes.toString("base64");
});
writeFileSync(new URL("../web/src/data/sandpile-gallery.txt", import.meta.url), rows.join("\n") + "\n");
