// What the page around a tool says to the person when something of the tool stops (oiksys-caja.v1, «What stops, and what it
// says»). The words are always ours (es.js): from the tool only comes which of them. Each is said once, and again when the
// person presses something and it stops again: what a page does by itself, over and over, does not come back once closed.
import es from "./es.js";

export function createNotices(page, frame) {
  const said = new Set(), closed = new Set(), shown = (what) => strip.querySelector(`[data-what="${what}"]`), strip = page.createElement("div");
  strip.className = "caja-avisos"; strip.setAttribute("role", "status");
  frame.after(strip);
  const make = (tag, text, more = {}) => Object.assign(page.createElement(tag), { textContent: text }, more);
  function line(what, { said: fact, instead = "" }, button) {
    shown(what)?.remove();
    const row = page.createElement("div"), text = page.createElement("p"), close = make("button", "×", { type: "button", className: "caja-aviso-cerrar" });
    row.className = button ? "caja-aviso is-offer" : "caja-aviso"; row.dataset.what = what;
    text.append(make("b", fact), ` ${instead}`);
    close.setAttribute("aria-label", es.close); close.addEventListener("click", () => { closed.add(what); row.remove(); });
    row.append(text, ...(button ? [button] : []), close); strip.append(row);
    return row;
  }
  return {
    say(what, detail = "", pressed = false) {
      if (typeof what !== "string" || !Object.hasOwn(es.notices, what) || shown(what) || (said.has(what) && pressed !== true)) return;
      said.add(what);
      const notice = es.notices[what], more = typeof detail === "string" ? detail.replace(/[^\x20-\x7e\u00a0-\u024f]/g, "").slice(0, 200) : "";
      if (notice.said) line(what, notice);
      // For whoever writes the page: in the console, and in the terminal of the kit, which listens to this event.
      const { console } = page.defaultView;
      console.warn(es.forTheAuthor(notice, more));
      page.dispatchEvent(new page.defaultView.CustomEvent("oiksys-box:notice", { detail: { what, detail: more } }));
    },
    /** Something that needs a press of the person here, in the page around, because the tool did not have one. */
    offer(what, act) {
      if (closed.has(what)) return;
      const { said: fact, button: label } = es.offers[what], button = make("button", label, { type: "button", className: "caja-aviso-hacer" });
      const row = line(what, { said: fact }, button);
      button.addEventListener("click", (event) => { if (!event.isTrusted) return; row.remove(); act(); });
    },
    clear() { strip.replaceChildren(); },
  };
}
