// Use elapsed time, not a fixed delay between draws. A slow render skips
// intermediate samples, but never omits the settled state.
export function timeline(
  root: HTMLElement,
  duration: number,
  draw: (fraction: number) => string,
  autoplay: boolean,
  complete?: () => void,
  startAtEnd = false,
) {
  const bar = root.querySelector<HTMLElement>(".movie")!;
  const button = bar.querySelector("button")!;
  const path = button.querySelector("path")!;
  const slider = bar.querySelector("input")!;
  const label = bar.querySelector<HTMLElement>(".phase")!;
  const name = slider.getAttribute("aria-label")!.replace(" timeline", "");
  let playing = autoplay, visible = false, previous = 0, elapsed = startAtEnd ? duration : 0, frame = 0;
  bar.hidden = false;

  function controls() {
    const done = elapsed === duration;
    const action = playing ? "Pause" : done ? "Replay" : "Play";
    button.setAttribute("aria-label", button.title = action + " " + name);
    path.setAttribute("fill", done ? "none" : "currentColor");
    path.setAttribute("d", playing ? "M6 5h4v14H6zM14 5h4v14h-4z" :
      done ? "M4 10a8 8 0 1 1 1 7M4 4v6h6" : "M6 4 20 12 6 20Z");
  }

  function paint() {
    const fraction = elapsed / duration;
    const text = draw(fraction);
    if (text !== label.textContent) {
      label.textContent = text;
      slider.setAttribute("aria-valuetext", text);
    }
    slider.value = String(Math.round(fraction * 1000));
    if (elapsed === duration) {
      playing = false;
      controls();
      if (complete) { stop(); complete(); }
    }
  }
  function advance(now: number) {
    if (previous) elapsed = Math.min(duration, elapsed + Math.min(now - previous, 80));
    previous = now;
    paint();
    if (playing && visible) frame = requestAnimationFrame(advance);
  }
  function update() {
    cancelAnimationFrame(frame);
    previous = 0;
    controls();
    if (playing && visible) frame = requestAnimationFrame(advance);
  }
  const threshold = complete ? 0 : Math.min(.82, .67 * innerHeight / Math.max(1, root.offsetHeight));
  const observer = new IntersectionObserver(entries => {
    visible = entries[0].isIntersecting && entries[0].intersectionRatio >= threshold;
    update();
  }, { threshold });
  observer.observe(root);
  function stop() {
    playing = false;
    observer.disconnect();
    cancelAnimationFrame(frame);
    button.onclick = slider.oninput = null;
    bar.hidden = true;
  }
  button.onclick = () => {
    if (elapsed === duration) elapsed = 0;
    playing = !playing;
    update();
  };
  slider.oninput = () => {
    playing = false;
    elapsed = duration * Number(slider.value) / 1000;
    update();
    paint();
  };
  update();
  paint();
  return stop;
}
