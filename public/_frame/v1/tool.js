// OikSys frame v1 · the page of a tool of the team: the frame of every page, and the box the tool runs in, isolated.
import { startFrame } from "./work-frame.js";
import "../../herramientas/caja.js";

startFrame();

// A private draft keeps its address across edits. Only the authenticated outer frame checks
// the displayed revision. An unsuccessful build leaves this tab and the current sheet alone.
if (document.querySelector("[data-private-draft]")) {
  const { acceso, version } = JSON.parse(document.querySelector("[data-caja-config]").textContent);
  async function check() {
    try {
      if (!document.hidden) {
        const response = await fetch(acceso, { cache: "no-store", redirect: "error" });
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
