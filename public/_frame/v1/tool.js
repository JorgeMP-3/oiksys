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
  const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  async function report({ source, origin, data }) {
    if (!source || source !== frame?.contentWindow || origin !== "null" || data?.tipo !== "oiksys.draft-check.v1") return;
    const { low, examples, overflow, errors, empty } = data;
    if (!count(low, 2000) || !count(errors, 99) || typeof overflow !== "boolean" || typeof empty !== "boolean" ||
      !Array.isArray(examples) || examples.length > Math.min(5, low) || examples.some(n => !count(n, 127))) return;
    removeEventListener("message", report);
    const device = innerWidth < 768 ? "phone" : "computer";
    try {
      const { csrf_token } = await (await ask("/auth/session")).json();
      await ask(acceso + "/" + version + "/inspection", {
        method: "POST", redirect: "error", headers: { "content-type": "application/json", "x-csrf-token": csrf_token },
        body: JSON.stringify({ device, low, examples, overflow, errors, empty }),
      });
    } catch { /* No check is better than a claim about a page we did not see. */ }
  }
  addEventListener("message", report);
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
