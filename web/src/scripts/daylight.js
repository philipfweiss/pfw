/* ---- the day's light: the painting (and its pane, via CSS [data-tod])
   follow the visitor's hour. ?tod=morning|day|golden|night forces one. ---- */
function todBucket() {
  const forced = new URLSearchParams(location.search).get("tod");
  if (["morning", "day", "golden", "night"].includes(forced)) return forced;
  const h = new Date().getHours();
  if (h >= 20 || h < 6) return "night";
  if (h < 11) return "morning";
  if (h >= 17) return "golden";
  return "day";
}
export const TOD = todBucket();
document.documentElement.dataset.tod = TOD;
