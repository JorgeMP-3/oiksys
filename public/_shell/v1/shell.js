// The portal's rail in a page of a module (oiksys-shell.v1). The module leaves <div class="ox-app" data-oiksys-shell>
// <div class="ox-main">…</div></div>; the bridge of the frame puts the rail beside its content, and shell.css keeps its
// place until then. A change of the rail does not make the module build again, and the module does not pack it.
const host = document.querySelector("[data-oiksys-shell]");

async function mount() {
  if (!host || globalThis.parent !== globalThis || host.hasAttribute("data-ok-bridge")) return;
  const { bridge } = await import(new URL("../../_frame/v1/bridge.js", import.meta.url).href);
  await bridge(host, failed);
}

// With no rail, the module goes on: its content does not depend on it.
function failed(error) {
  if (!host) return;
  host.setAttribute("data-shell-error", "");
  const link = document.createElement("a");
  link.href = "/";
  link.textContent = "Ir a Inicio";
  if (error.notice) host.prepend(Object.assign(document.createElement("p"), { role: "status", textContent: error.notice }));
  host.prepend(link);
}

mount().catch(failed);
