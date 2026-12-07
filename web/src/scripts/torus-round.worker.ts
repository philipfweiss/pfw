import { renderRound, type RoundRequest } from "./torus-round";

self.addEventListener("message", ({ data }: MessageEvent<RoundRequest>) => {
  const { id, size, round } = data;
  try {
    const { rgba, count } = renderRound(data);
    self.postMessage({ id, size, round, count, rgba }, { transfer: [rgba] });
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : "Could not draw this round." });
  }
});
