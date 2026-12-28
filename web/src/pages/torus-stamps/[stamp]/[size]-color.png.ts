import type { APIRoute } from "astro";
import sharp from "sharp";
import originals from "../../../data/torus-stamps-2026-12-07.json";
import stamps from "../../../data/torus-stamps.json";
import { renderDisplayRound } from "../../../scripts/stamp-colors";

export function getStaticPaths() {
  // Retain direct image links from the first gallery, even for retired stamps.
  const current = new Set(stamps.map(stamp => stamp.id));
  const all = [...stamps, ...originals.filter(stamp => !current.has(stamp.id))];
  return all.flatMap(stamp => Object.entries(stamp.counts).map(([size, count]) => ({
    params: { stamp: stamp.id, size },
    props: { cells: stamp.cells, count },
  })));
}

// Ship the identity as a static image so the gallery needs no client-side calculation.
export const GET: APIRoute = async ({ params, props }) => {
  const size = Number(params.size);
  const board = renderDisplayRound({ id: 0, cells: props.cells, size, round: size, color: true });
  if (board.count !== props.count) throw new Error(`Wrong identity for ${params.stamp} at ${size}`);
  const png = await sharp(Buffer.from(board.rgba), { raw: { width: size, height: size, channels: 4 } })
    .removeAlpha().png({ compressionLevel: 6 }).toBuffer();
  return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png" } });
};
