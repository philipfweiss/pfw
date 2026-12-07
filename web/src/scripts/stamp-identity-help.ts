let openHelp: HTMLElement | undefined;

function dismissHelp() {
  if (openHelp) openHelp.hidden = true;
  openHelp = undefined;
}

if (typeof document !== "undefined") {
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") dismissHelp();
  });
  document.addEventListener("pointerdown", event => {
    if (!openHelp || !(event.target instanceof Element)) return;
    const trigger = event.target.closest("[aria-describedby]");
    if (!openHelp.contains(event.target) && trigger?.getAttribute("aria-describedby") !== openHelp.id) dismissHelp();
  });
}

export function identityExplanation(size: number) {
  return `Round ${size} is the identity. Round ${size + 1} repeats round 1, so ${size} more presses bring every pattern in the cycle back to itself.`;
}

export function setUpIdentityHelp(group: HTMLElement, initialSize: number) {
  group.dataset.identityHelp = "";
  const help = group.querySelector<HTMLElement>("[role=tooltip]")!;
  const triggers = [...group.querySelectorAll<HTMLButtonElement>(`button[aria-describedby="${help.id}"]`)];
  let hideTimer: number;
  function show() {
    window.clearTimeout(hideTimer);
    if (openHelp !== help) dismissHelp();
    openHelp = help;
    help.hidden = false;
    const bounds = group.getBoundingClientRect();
    const below = window.innerHeight - bounds.bottom;
    help.toggleAttribute("data-above", below < help.offsetHeight + 6 && bounds.top > below);
  }
  function hideAfterLeave() {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (openHelp === help && !help.matches(":hover") && !triggers.some(button => button.matches(":hover, :focus-visible"))) dismissHelp();
    }, 180);
  }
  help.addEventListener("pointerenter", () => window.clearTimeout(hideTimer));
  help.addEventListener("pointerleave", hideAfterLeave);
  for (const button of triggers) {
    button.addEventListener("pointerenter", event => { if (event.pointerType !== "touch") show(); });
    button.addEventListener("pointerleave", event => { if (event.pointerType !== "touch") hideAfterLeave(); });
    button.addEventListener("pointerdown", event => { if (event.pointerType === "touch") show(); });
    button.addEventListener("focus", show);
    button.addEventListener("blur", hideAfterLeave);
    if (button.hasAttribute("data-identity-mark")) {
      button.removeAttribute("title");
      button.addEventListener("click", show);
    }
  }
  function updateSize(size: number) {
    help.textContent = identityExplanation(size);
  }
  updateSize(initialSize);
  return updateSize;
}
