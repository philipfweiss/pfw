import { preparePress, type PressInput } from './stamp-press-frames';

self.addEventListener('message', ({ data }: MessageEvent<PressInput>) => {
  const result = preparePress(data);
  self.postMessage(result, { transfer: [result.rgba, ...result.placements.map(frame => frame.hits.buffer)] });
});
