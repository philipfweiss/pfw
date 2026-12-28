import sharp from "sharp";
import { renderDisplayRound } from "../scripts/stamp-colors.ts";

// The gallery's first view travels with the page, even on a cold cache.
export async function stampPreview({ cells }: { cells: number[][] }, round = 127, width = 127): Promise<string> {
  const size = 127;
  const { rgba } = renderDisplayRound({ id: 0, cells, size, round, color: true });
  const inset = (size - width) / 2;
  const png = await sharp(Buffer.from(rgba), { raw: { width: size, height: size, channels: 4 } })
    .extract({ left: inset, top: inset, width, height: width })
    .removeAlpha().png({ palette: true, dither: 0, compressionLevel: 9 }).toBuffer();
  return `data:image/png;base64,${png.toString("base64")}`;
}
