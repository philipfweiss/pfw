const duration = 8000;
const unit = (value: number) => Math.min(1, Math.max(0, value));

function setUpPairs(figure: HTMLElement) {
  const source = figure.querySelector<SVGGElement>("[data-source]")!;
  const stacks = Array.from(figure.querySelectorAll<SVGGElement>("[data-stack]"), group => ({
    group,
    label: group.querySelector("text")!,
    tiles: Array.from(group.querySelectorAll("use"), (tile, level) => ({
      tile, level, start: 1300 + 1200 * Number(tile.dataset.copy),
    })),
  }));
  const controls = figure.querySelector<HTMLElement>(".playback")!;
  const button = controls.querySelector("button")!;
  const icon = button.querySelector("path")!;
  const range = controls.querySelector("input")!;
  const status = controls.querySelector("span")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  let time = reduced.matches ? duration : 0;
  let playing = !reduced.matches;
  let visible = false;
  let frame = 0;
  let last = 0;

  function paint() {
    source.setAttribute("opacity", String(unit((1380 - time) / 300)));
    const cancel = unit((time - 6000) / 850);
    for (const { group, label, tiles } of stacks) {
      let landed = 0;
      for (const { tile, level, start } of tiles) {
        // Each copy starts level. Its squares stop at the stacks below them.
        const fall = unit((time - start - 160) / 580);
        const rest = 14 * (level + 1);
        const height = Math.max(rest, 80 - 66 * fall * fall);
        if (height === rest) landed++;
        const paired = level >= tiles.length % 2;
        const lift = paired ? 18 * cancel * cancel : 0;
        tile.setAttribute("y", String(-height - lift));
        tile.setAttribute("opacity", String(unit((time - start) / 160) * (paired ? 1 - cancel : 1)));
      }
      group.dataset.count = String(landed);
      label.setAttribute("opacity", String(unit((time - 4450) / 160) * (1 - cancel)));
    }
    const phase = time < 1300 ? "Three marks" : time < 2500 ? "First copy" :
      time < 3700 ? "Second copy" : time < 4450 ? "Third copy" :
      time < 6000 ? "Hits per square" : time < 6850 ? "Pairs cancel" : "Three marks remain";
    if (status.textContent !== phase) {
      status.textContent = phase;
      range.setAttribute("aria-valuetext", phase);
    }
    range.value = String(Math.round(time * 1000 / duration));
  }

  function tick(now: number) {
    if (last) time = Math.min(duration, time + Math.min(now - last, 80));
    last = now;
    paint();
    if (time < duration) frame = requestAnimationFrame(tick);
    else {
      playing = false;
      update();
    }
  }

  function update() {
    cancelAnimationFrame(frame);
    last = 0;
    const done = time === duration;
    const action = playing ? "Pause" : done ? "Replay" : "Play";
    button.setAttribute("aria-label", action + " stamp example");
    icon.setAttribute("d", playing ? "M6 5h4v14H6zM14 5h4v14h-4z" :
      done ? "M4 10a8 8 0 1 1 1 7M4 4v6h6" : "M7 5 19 12 7 19Z");
    icon.setAttribute("fill", done ? "none" : "white");
    icon.setAttribute("stroke", done ? "white" : "none");
    icon.setAttribute("stroke-width", "2");
    if (visible && playing) frame = requestAnimationFrame(tick);
  }

  button.addEventListener("click", () => {
    if (time === duration) time = 0;
    playing = !playing;
    update();
  });
  range.addEventListener("input", () => {
    playing = false;
    time = duration * range.valueAsNumber / 1000;
    paint();
    update();
  });
  reduced.addEventListener("change", () => {
    if (!reduced.matches) return;
    playing = false;
    time = duration;
    paint();
    update();
  });
  new IntersectionObserver(([entry]) => {
    visible = entry.intersectionRatio >= .5;
    update();
  }, { threshold: .5 }).observe(figure);
  controls.hidden = false;
  paint();
  update();
}

document.querySelectorAll<HTMLElement>(".stamp-pairs").forEach(setUpPairs);
