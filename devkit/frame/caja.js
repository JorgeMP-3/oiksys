// The box of a tool (oiksys-caja.v1), in the page of the shell /m/<name>/. The frame has `sandbox="allow-scripts allow-forms"`
// (an opaque origin: no cookies or session) and only talks to the shell through a MessageChannel given to it on its first
// `load`. If the frame loads again (it reloads or tries to navigate), the channel and the box are closed: the new
// document receives nothing. If the relay sees that it can no longer be used (permission withdrawn or a new version),
// it is closed too. The CSP of this page only lets the frame load the folder of its tool.
//
// Besides, inside.js tells this page what stopped in the frame and asks it to print. Those two arrive as plain messages, which
// the tool can write as it likes: they choose one of our sentences or bring a page to print, and open nothing else.
import { ask } from "../_frame/v1/session.js";
import { VERSION, createRelay } from "./rele.js";
import { createConfirmer } from "./dialogo.js";
import { createNotices } from "./notices.js";
import { createPrinter } from "./print.js";
import es from "./es.js";

// Only the surrounding portal holds this document's personal view. Neither the port
// nor the address carries it. A changed scope closes the old page, including its sheet.
export function draftReader(config) {
  if (!config.draftView) return ask;
  return async (url, options = {}) => {
    try {
      const response = await ask(url, { ...options, redirect: "error", cache: "no-store",
        headers: { ...options.headers, "x-private-draft-view": config.draftView } });
      if (response.ok || options.signal?.aborted) return response;
    } catch (error) {
      if (options.signal?.aborted) throw error;
    }
    document.querySelector("iframe[data-caja]")?.remove();
    document.querySelector(".caja-papel")?.remove();
    // A changed scope must land on invented data, even for a remembered version.
    location.replace(location.pathname + "?como=vera");
    throw new Error("draft_view_ended");
  };
}

const placed = document.querySelector("iframe[data-caja]"), data = document.querySelector("[data-caja-config]");
if (placed && data) {
  // The look of the new frame (oiksys-frame.v1, «The bridge»): this page knows it from its first paint (pre.js wrote
  // it on <html>), and the tool cannot read it (no storage in an opaque origin). The frame's name says it, in a fixed
  // form and with nothing else: no person, no session, no address. Without the mark, the frame has no name.
  const { okFrame, okTheme, okMode } = document.documentElement.dataset;
  const look = okFrame === "next" && /^[a-z]{1,32}$/.test(okTheme ?? "") && /^(light|dark)$/.test(okMode ?? "") ? `ok:frame=next;theme=${okTheme};mode=${okMode}` : null;
  // A frame takes its name when it is made: changed afterwards, the name does not reach its document. So with the
  // mark the frame of the markup, which has loaded nothing yet, gives its place to a copy of itself (every
  // attribute, `sandbox` too) that is born with the name and its address: one load, as always.
  const frame = look ? Object.assign(placed.cloneNode(false), { name: look }) : placed;
  const config = JSON.parse(data.textContent);
  const read = draftReader(config);
  let loads = 0, port = null, relay = null, leaving = null;
  // Safari says `load` also when a page goes to a «#…» of its own. The document that got the port knows this mark, and another
  // one does not. It only decides whether the box stays: a new document gets no port, whatever it says.
  const mark = Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(36)).join("");
  const askIfHere = () => { clearTimeout(leaving); leaving = setTimeout(() => close("left"), 500); frame.contentWindow?.postMessage({ v: VERSION, tipo: "oiksys-caja.v1/there" }, "*"); };
  const confirm = createConfirmer(document, frame, config.titulo);
  const close = (why) => {
    clearTimeout(leaving); relay?.close(); port?.close(); relay = port = null;
    window.removeEventListener("message", hear); notices.clear();
    frame.remove();
    if (why === "draft-limit") return;
    const notice = document.querySelector("[data-caja-cerrada]"); if (notice) { notice.textContent = es.closed[why] ?? es.closed.other; notice.hidden = false; }
  };
  if (config.draftFrame) frame.addEventListener("oiksys:draft-limit", () => close("draft-limit"), { once: true });
  const hear = ({ source, data }) => {
    if (source === null || source !== frame.contentWindow || data?.v !== VERSION) return;
    if (data.tipo === "oiksys-caja.v1/notice") notices.say(data.what, data.detail);
    if (data.tipo === "oiksys-caja.v1/print") print(data);
    if (data.tipo === "oiksys-caja.v1/here" && data.mark === mark) clearTimeout(leaving);
  };
  frame.addEventListener("load", () => {
    if (++loads > 1) return askIfHere();
    const channel = new MessageChannel();
    port = channel.port1; relay = createRelay(config, { origin: location.origin, fetchImpl: read, onRevoke: close, confirm });
    port.onmessage = async event => {
      const current = port, answer = await relay?.attend(event.data);
      // The answer goes out through the port that asked for it, also the one that denies because of a revocation just
      // before closing.
      if (answer) try { current?.postMessage(answer); } catch {}
    };
    // An opaque origin: it cannot be named as a destination. Only the document that has just loaded receives the port.
    frame.contentWindow.postMessage({ v: VERSION, tipo: "oiksys-caja.v1/puerto", herramienta: config.nombre, mark }, "*", [channel.port2]);
  });
  frame.src = frame.dataset.src;
  if (frame !== placed) placed.replaceWith(frame);
  const notices = createNotices(document, frame), print = createPrinter(document, frame, notices,
    config.draftView ? () => read(config.acceso).then(r => r.ok, () => false) : null);
  window.addEventListener("message", hear);
  // Firefox refuses to go to another address and leaves the page as it was, with nothing to see.
  document.addEventListener("securitypolicyviolation", ({ effectiveDirective }) => { if (effectiveDirective === "frame-src") notices.say("link"); });
  window.addEventListener("pagehide", () => close(), { once: true });
}
