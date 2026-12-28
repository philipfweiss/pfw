import { sandpileZero } from "./sandpile-zero";

// Astro runs component frontmatter on every dev request.
let zero: string | undefined;
export function zeroPreview() {
  return zero ??= sandpileZero(255, new Uint8Array(255 ** 2).fill(1)).join("");
}
