// OikSys frame v1 · the last things somebody has opened in this tab: a client, a piece, a person. A page says what is
// open in its title («Name · Page · OikSys»), and that is all that is kept, beside what is half written (work-frame.js):
// of this person only, and gone when they sign out.
const KEEPS = 6, keyOf = (id) => `ok:draft:${id}:recent`;

/** @returns {{ title: string, context: string, url: string }[]}  the last one first; without the one in front */
export function recents(id, here = location.pathname + location.search) {
  try { return JSON.parse(sessionStorage.getItem(keyOf(id)) ?? "[]").filter((one) => one.url.startsWith("/") && one.url !== here); } catch { return []; }
}
/** Notes what is opened from now on. */
export function remember(id) {
  let last = "";
  const note = () => {
    const parts = document.title.split(" · "), url = location.pathname + location.search;
    if (parts.length < 3 || parts.at(-1) !== "OikSys" || !location.search || last === document.title) return;
    last = document.title;
    const one = { title: parts.slice(0, -2).join(" · "), context: parts.at(-2), url }, rest = recents(id, url).filter((other) => other.title !== one.title || other.context !== one.context);
    try { sessionStorage.setItem(keyOf(id), JSON.stringify([one, ...rest].slice(0, KEEPS))); } catch { /* private mode */ }
  };
  new MutationObserver(note).observe(document.querySelector("title"), { childList: true });
  note();
}
