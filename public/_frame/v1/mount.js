// OikSys frame v1 · a module owns its content even when the frame is unavailable.
const host = document.querySelector("body [data-ok-frame]");

async function mount() {
  if (!host || globalThis.parent !== globalThis) return;
  const { bridge } = await import("./bridge.js");
  await bridge(host, failed);
}

function failed(error) {
  host.setAttribute("data-ok-frame-error", "");
  const link = document.createElement("a");
  link.className = "ok-link";
  link.href = "/";
  link.textContent = "Ir a Inicio";
  if (error.notice) host.prepend(Object.assign(document.createElement("p"), { role: "status", textContent: error.notice }));
  host.prepend(link);
}

mount().catch(failed);
