import { renderDisplayRound, type DisplayRequest } from "./stamp-colors";

self.addEventListener("message", ({ data }: MessageEvent<DisplayRequest>) => {
  const { id, size, round } = data;
  try {
    const { rgba, count } = renderDisplayRound(data);
    self.postMessage({ id, size, round, count, rgba }, { transfer: [rgba] });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : "Could not draw this round." });
  }
});
