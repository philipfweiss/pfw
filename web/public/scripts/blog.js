// Keep the blog in the same light as the homepage portrait.
function todBucket() {
  const forced = new URLSearchParams(location.search).get("tod");
  if (["morning", "day", "golden", "night"].includes(forced)) return forced;
  const h = new Date().getHours();
  if (h >= 20 || h < 6) return "night";
  if (h < 11) return "morning";
  if (h >= 17) return "golden";
  return "day";
}
document.documentElement.dataset.tod = todBucket();

const menu = document.querySelector(".blog-mobile-contents");
if (menu) {
  document.addEventListener("click", event => {
    if (!menu.contains(event.target) || event.target.closest("a")) menu.open = false;
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && menu.open) {
      menu.open = false;
      menu.querySelector("summary").focus();
    }
  });
}
