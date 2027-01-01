// OikSys frame v1 · the page of a tool of the team: the frame of every page, and the box the tool runs in, isolated.
import { startFrame } from "./work-frame.js";
import { draftReader } from "../../herramientas/caja.js";

startFrame();

// A private draft keeps its address across edits. Only the authenticated outer frame checks
// the displayed revision. An unsuccessful build leaves this tab and the current sheet alone.
if (document.querySelector("[data-private-draft]")) {
  const config = JSON.parse(document.querySelector("[data-caja-config]").textContent);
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
    warning.hidden = false;
  }
  addEventListener("message", warn);
  const read = draftReader(config), button = document.querySelector("[data-with-clients]");
  // A second pointer press belongs to the old position. The keyboard follows focus.
  let position, moved = -Infinity;
  function checkPosition() {
    const next = button.getBoundingClientRect();
    if (position && (position.x !== next.x || position.y !== next.y)) moved = performance.now();
    position = next;
  }
  if (button) new ResizeObserver(checkPosition).observe(button.closest("[data-private-draft]"));
  button?.addEventListener("click", event => {
    checkPosition();
    if (event.detail && event.timeStamp - moved < 500) return;
    if (!event.isTrusted || !navigator.userActivation?.isActive || window.top !== window || button.disabled) return;
    button.disabled = true;
    const field = document.createElement("input");
    field.type = "hidden";
    field.name = "view";
    field.value = button.dataset.withClients;
    button.form.append(field);
    button.form.requestSubmit();
  });
  // A refresh or a return through history must check the saved choice and permissions afresh.
  if (config.draftView) {
    history.replaceState(null, "", location.pathname);
    addEventListener("pageshow", event => { if (event.persisted) location.replace(location.pathname); });
  }
  let timer;
  async function check() {
    clearTimeout(timer);
    try {
      if (!document.hidden) {
        const headers = button?.isConnected ? { "x-private-draft-offer": button.dataset.withClients } : {};
        const response = await read(config.acceso, { cache: "no-store", redirect: "error", headers });
        const answer = response.ok && await response.json();
        if ([401, 403, 404].includes(response.status) || answer && answer.version !== config.version) {
          location.replace(location.pathname + (config.draftView ? "" : location.search));
          return;
        }
        if (answer) document.querySelector("[data-draft-until]").textContent = answer.expiry_notice ?? "";
        if (answer && answer.offered === false) {
          button?.remove();
          document.querySelector("[data-before-clients]")?.remove();
        }
      }
    } catch { /* The personal reader already closes on failure. */ }
    clearTimeout(timer);
    timer = setTimeout(check, 4000);
  }
  document.addEventListener("visibilitychange", check);
  timer = setTimeout(check, 4000);
}
