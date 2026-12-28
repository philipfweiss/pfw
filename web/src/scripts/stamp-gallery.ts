import { setUpStampCard } from "./stamp-card";

// One interactive board serves the whole gallery. The tiles stay static,
// including while a large round or a 3D replay is running.
export function setUpGallery() {
  const dialog = document.querySelector<HTMLDialogElement>("#stamp-inspector")!;
  const links = [...document.querySelectorAll<HTMLAnchorElement>(".stamp-grid a")];
  const title = dialog.querySelector("h3")!;
  const shape = dialog.querySelector("[data-selected-shape]")!;
  const editor = document.querySelector("[data-editor-options]")!;
  const preferences = editor.querySelector(".stamp-options")!;
  const drawer = dialog.querySelector("[data-inspector-options]")!;
  const draw = setUpStampCard(dialog.querySelector<HTMLElement>(".stamp-card")!);
  let index = 0;

  function select(next: number) {
    index = (next + links.length) % links.length;
    const link = links[index];
    const name = link.dataset.stampName!;
    title.textContent = name;
    shape.replaceChildren(link.querySelector("svg")!.cloneNode(true));
    draw(JSON.parse(link.dataset.cells!), name);
    dialog.scrollTop = 0;
  }
  links.forEach((link, i) => {
    link.setAttribute("aria-haspopup", "dialog");
    link.addEventListener("click", event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      drawer.append(preferences);
      select(i);
      dialog.showModal();
    });
  });
  dialog.querySelector<HTMLButtonElement>("[data-previous]")!.onclick = () => select(index - 1);
  dialog.querySelector<HTMLButtonElement>("[data-next]")!.onclick = () => select(index + 1);
  dialog.querySelector<HTMLButtonElement>("[data-close]")!.onclick = () => dialog.close();
  dialog.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.target instanceof HTMLInputElement) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      select(index + (event.key === "ArrowRight" ? 1 : -1));
    }
  });
  dialog.addEventListener("click", event => {
    if (event.target !== dialog) return;
    const { left, top, right, bottom } = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
  dialog.addEventListener("close", () => {
    if (dialog.open) return;
    draw([]);
    editor.append(preferences);
  });
}
