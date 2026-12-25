// The box of a tool (oiksys-caja.v1), in the page of the shell /m/<name>/. The frame has `sandbox="allow-scripts"` (an
// opaque origin: no cookies or session) and only talks to the shell through a MessageChannel given to it on its first
// `load`. If the frame loads again (it reloads or tries to navigate), the channel and the box are closed: the new
// document receives nothing. If the relay sees that it can no longer be used (permission withdrawn or a new version),
// it is closed too. The CSP of this page only lets the frame load the folder of its tool.
import { ask } from "../_frame/v1/session.js";
import { VERSION, createRelay } from "./rele.js";
import { createConfirmer } from "./dialogo.js";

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
  // The host chooses the person and the tool, never the isolated document. The
  // portal clears ok:draft: on sign-out. Older hosts without a person offer no slot.
  const person = config.propia && JSON.parse(document.querySelector("#ok-data")?.textContent ?? "{}").person?.id;
  const draft = person && config.id && config.version ? { person, save(value) {
    const key = `ok:draft:${person}:caja:${config.id}:${config.version}`;
    if (value === null) return sessionStorage.getItem(key);
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
    return null;
  } } : null;
  let loads = 0, port = null, relay = null;
  const confirm = createConfirmer(document, frame, config.titulo);
  const close = () => {
    relay?.close(); port?.close(); relay = port = null;
    frame.remove();
    const notice = document.querySelector("[data-caja-cerrada]"); if (notice) notice.hidden = false;
  };
  frame.addEventListener("load", () => {
    if (++loads > 1) return close();
    const channel = new MessageChannel();
    port = channel.port1; relay = createRelay(config, { origin: location.origin, fetchImpl: ask, onRevoke: close, confirm, draft });
    port.onmessage = async event => {
      const current = port, answer = await relay?.attend(event.data);
      // The answer goes out through the port that asked for it, also the one that denies because of a revocation just
      // before closing.
      if (answer) try { current?.postMessage(answer); } catch {}
    };
    // An opaque origin: it cannot be named as a destination. Only the document that has just loaded receives the port.
    frame.contentWindow.postMessage({ v: VERSION, tipo: "oiksys-caja.v1/puerto", herramienta: config.nombre }, "*", [channel.port2]);
  });
  frame.src = frame.dataset.src;
  if (frame !== placed) placed.replaceWith(frame);
  window.addEventListener('pagehide', close, { once: true });
}
