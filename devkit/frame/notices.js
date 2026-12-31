// What the page around a tool says to the person when something of the tool stops (oiksys-caja.v1, «What stops, and what it
// says»). The words are always ours (es.js): from the tool only comes which of them. Each is said once, and again when the
// person presses something in the page and it stops again: what a page does by itself, over and over, does not come back once closed.
import es from "./es.js";

const MOST = 2, SOON_MS = 1000; // all of them at once are taller than a telephone

export function createNotices(page, frame) {
  const view = page.defaultView, now = () => view.performance.now(), said = new Map(), closed = new Set(), acts = new Map(), shown = (what) => strip.querySelector(`[data-what="${what}"]`), strip = page.createElement("div");
  strip.className = "caja-avisos"; strip.setAttribute("role", "status");
  frame.after(strip);
  // The browser tells this page that the person has pressed something, and not where; what the page of the tool says of it counts
  // for nothing. A press takes the focus with it: after one here, as on the × of a notice, the focus is not in the page.
  const pressed = () => view.navigator.userActivation?.isActive === true && page.activeElement === frame;
  const make = (tag, text, more = {}) => Object.assign(page.createElement(tag), { textContent: text }, more);
  function line(what, { said: fact, instead = "" }, button) {
    const row = page.createElement("div"), text = page.createElement("p"), close = make("button", "×", { type: "button", className: "caja-aviso-cerrar" });
    row.className = button ? "caja-aviso is-offer" : "caja-aviso"; row.dataset.what = what;
    text.append(make("b", fact), ` ${instead}`);
    close.setAttribute("aria-label", es.close); close.addEventListener("click", () => { closed.add(what); said.set(what, -Infinity); row.remove(); });
    row.append(text, ...(button ? [button] : []), close); strip.append(row);
    if (strip.children.length > MOST) strip.querySelector(".caja-aviso:not(.is-offer)").remove();
    return row;
  }
  return {
    /** `sure`: this page knows that it answers a press, wherever it was. */
    say(what, detail = "", sure = false) {
      if (typeof what !== "string" || !Object.hasOwn(es.notices, what) || shown(what)) return;
      const notice = es.notices[what];
      // What only the author hears is not closed by anybody, so it is not said again: a page could fill the console with it.
      if (said.has(what) && !sure && !(notice.said && pressed() && now() - said.get(what) > SOON_MS)) return;
      said.set(what, now());
      const more = typeof detail === "string" ? detail.replace(/[^\x20-\x7e\u00a0-\u024f]/g, "").slice(0, 200) : "";
      if (notice.said) line(what, notice);
      // For whoever writes the page: in the console, and in the terminal of the kit, which listens to this event.
      view.console.warn(es.forTheAuthor(notice, more));
      page.dispatchEvent(new view.CustomEvent("oiksys-box:notice", { detail: { what, detail: more } }));
    },
    /** Something that needs a press of the person here, in the page around, because the tool did not have one. */
    offer(what, act) {
      if (closed.has(what) && !pressed()) return;
      acts.set(what, act); // the last one, on the button that is there: a new button each time could not be pressed
      if (shown(what)) return;
      const { said: fact, button: label } = es.offers[what], button = make("button", label, { type: "button", className: "caja-aviso-hacer" });
      const row = line(what, { said: fact }, button);
      button.addEventListener("click", (event) => { if (!event.isTrusted) return; row.remove(); closed.delete(what); acts.get(what)(); });
    },
    refused: (what) => closed.has(what),
    clear() { strip.replaceChildren(); },
  };
}
