// OikSys frame v1 · the page of a tool of the team: the frame of every page, and the box the tool runs in, isolated.
import { ask } from "./session.js";
import { startFrame } from "./work-frame.js";
import "../../herramientas/caja.js";

startFrame();

// A private draft keeps its address across edits. Only the authenticated outer frame checks
// the displayed revision. An unsuccessful build leaves this tab and the current sheet alone.
if (document.querySelector("[data-private-draft]")) {
  const { acceso, version } = JSON.parse(document.querySelector("[data-caja-config]").textContent);
  const frame = document.querySelector("iframe[data-caja]");
  // The untrusted box can reveal only these fixed sentences to the person looking at it.
  // Never send a message, the warning state or its timing to the portal.
  function warn({ source, origin, data }) {
    if (!source || source !== frame?.contentWindow || origin !== "null" || data?.tipo !== "oiksys.draft-warning.v1") return;
    const warning = document.querySelector("[data-draft-warning]");
    if (data.unreadable !== true && data.overflow !== true && data.error !== true) return;
    removeEventListener("message", warn);
    warning.querySelector("[data-unreadable]").hidden = data.unreadable !== true;
    warning.querySelector("[data-overflow]").hidden = data.overflow !== true;
    warning.querySelector("[data-error]").hidden = data.error !== true;
    warning.querySelector("[data-tell]").hidden = false;
  }
  addEventListener("message", warn);
  async function check() {
    try {
      if (!document.hidden) {
        const response = await ask(acceso, { cache: "no-store", redirect: "error" });
        if ([401, 403, 404].includes(response.status) || response.ok && (await response.json()).version !== version) {
          location.reload();
          return;
        }
      }
    } catch { /* A lost connection changes nothing. */ }
    setTimeout(check, 4000);
  }
  setTimeout(check, 4000);
}
