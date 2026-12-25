// OikSys frame v1 · the preview of «Tu empresa»: OikSys itself, in a frame, as somebody else of the company would open it with
// what is being tried. Each change opens beside the one that is seen and takes its place when it is ready, so nothing blinks.
const COMPUTER = { width: 1280, height: 800 };

export function createLook() {
  const place = document.createElement("div");
  place.className = "ok-look";
  let shown = null, next = null, asked = "", device = "phone";
  // A computer does not fit beside the form: it is drawn whole and then made smaller.
  function fit() {
    const scale = device === "computer" ? Math.min(1, place.clientWidth / COMPUTER.width) : 1;
    for (const frame of place.children) Object.assign(frame.style, device === "computer" ? { width: `${COMPUTER.width}px`, height: `${Math.max(COMPUTER.height, place.clientHeight / scale)}px`, transform: `scale(${scale})` } : { width: "", height: "", transform: "" });
  }
  new ResizeObserver(fit).observe(place);
  /** Where the person was inside it: it goes on there. */
  const at = () => { try { const { pathname, search } = shown.contentWindow.location, query = new URLSearchParams(search); query.delete("vista"); return pathname.startsWith("/") ? [pathname, query] : null; } catch { return null; } };
  return {
    place,
    /** @param {{ preview: string, as: string, device: "phone" | "computer", title: string }} o */
    show(o) {
      device = o.device;
      place.dataset.device = device;
      const vista = `${o.preview}.${o.as}`;
      if (vista !== asked) {
        const [path, query] = at() ?? ["/next/", new URLSearchParams()];
        asked = vista;
        query.set("vista", vista);
        next?.remove();
        next = Object.assign(document.createElement("iframe"), { title: o.title, src: `${path}?${query}` });
        next.dataset.next = "";
        const mine = next;
        mine.addEventListener("load", () => setTimeout(() => { if (mine !== next) return; shown?.remove(); shown = mine; next = null; delete mine.dataset.next; }, 250), { once: true });
        place.append(mine);
      }
      if (shown) shown.title = o.title;
      fit();
    },
  };
}
