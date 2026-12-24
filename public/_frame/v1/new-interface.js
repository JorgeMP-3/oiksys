// OikSys frame v1 · the line of Inicio for the first days of the new interface (docs/contracts/oiksys-frame-v1.md,
// «The line of the first week»): one sentence and the link to the written guide. It is shown until the day the
// installation names (data-ok-until, a local date), and until the person closes it: closed, it does not come back
// for that person in this browser. Past the day it never shows again, closed or not.
const KEY = (id) => `ok:new-interface:${id}`;
const pad = (n) => String(n).padStart(2, "0");
const day = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** Whether `until` (YYYY-MM-DD, the last day it shows) has not passed; anything else is no day at all. */
export const stillNew = (until, now = new Date()) => /^\d{4}-\d{2}-\d{2}$/.test(until ?? "") && day(now) <= until;

export function mountNewInterface({ line, user, now = new Date(), store = globalThis.localStorage, focus }) {
  if (!line || !user?.id || !stillNew(line.getAttribute("data-ok-until"), now)) return false;
  let closed = false;
  try { closed = store.getItem(KEY(user.id)) === "1"; } catch { /* private mode: it shows, and closing lasts the visit */ }
  if (closed) return false;
  line.hidden = false;
  line.querySelector("[data-ok-new-interface-close]").addEventListener("click", () => {
    try { store.setItem(KEY(user.id), "1"); } catch { /* private mode */ }
    line.hidden = true;
    // The button that had the focus is gone: the page takes it, so the keyboard goes on from the top of Inicio.
    focus?.focus();
  });
  return true;
}
