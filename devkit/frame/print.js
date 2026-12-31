// Prints a page of a tool (oiksys-caja.v1, «Printing»). The tool's own frame may not open the print dialog: whoever may open
// it may also stop the whole portal with `alert`. So the page around puts a copy of the page in a frame of its own, where
// only paper.js runs, and it is that one that prints. Only just after a press: without one, the person is asked with a button.
import { VERSION } from "./rele.js";

const MAX_PAGE = 8 * 1024 * 1024, LONGEST_MS = 60_000, NO_SHEET_MS = 2000;

export function createPrinter(page, frame, notices) {
  const view = page.defaultView;
  let busy = false;
  function print({ title, html }) {
    if (busy) return;
    busy = true;
    const paper = page.createElement("iframe");
    let loads = 0, timer;
    paper.setAttribute("sandbox", "allow-scripts allow-modals");
    paper.className = "caja-papel"; paper.tabIndex = -1; paper.setAttribute("aria-hidden", "true"); paper.referrerPolicy = "no-referrer";
    const last = (ms, what) => { view.clearTimeout(timer); timer = view.setTimeout(what, ms); };
    const failed = () => { notices.say("paper", "", true); end(); }, end = () => { busy = false; view.clearTimeout(timer); view.removeEventListener("message", hear); paper.remove(); };
    const hear = ({ source, data }) => {
      if (source === null || source !== paper.contentWindow || data?.v !== VERSION) return;
      if (data.tipo === "oiksys-caja.v1/laying") last(LONGEST_MS, end);
      if (data.tipo === "oiksys-caja.v1/not-printed") failed();
      // Some browsers go on printing after `print()` returns, and lose the sheet if it goes away at once.
      if (data.tipo === "oiksys-caja.v1/printed") last(1000, end);
    };
    view.addEventListener("message", hear);
    paper.addEventListener("load", () => {
      if (++loads > 1) return end();
      // Without a session or the permission, what loads is not our sheet, and it answers nothing.
      last(NO_SHEET_MS, failed);
      paper.contentWindow.postMessage({ v: VERSION, tipo: "oiksys-caja.v1/paper", title, html }, "*");
    });
    last(LONGEST_MS, failed);
    paper.src = new URL("~paper.html", new URL(frame.dataset.src, view.location.href)).href;
    frame.after(paper);
  }
  return ({ title, html }) => {
    if (typeof title !== "string" || typeof html !== "string") return;
    if (html.length > MAX_PAGE) return notices.say("paper", "", true);
    const sheet = { title: title.slice(0, 120), html };
    if (view.navigator.userActivation?.isActive) return print(sheet);
    notices.offer("print", () => print(sheet));
  };
}
