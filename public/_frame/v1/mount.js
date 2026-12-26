// OikSys frame v1 · a module owns its content even when the frame is unavailable.
const host = document.querySelector("body [data-ok-frame]");

async function mount() {
  if (!host || globalThis.parent !== globalThis) return;
  const { bridge } = await import("./bridge.js");
  await bridge(host, failed);
}

// The menu can be asked for again without loading the page, so what the module was doing stays.
let asked = false;
function failed(error) {
  host.setAttribute("data-ok-frame-error", "");
  const link = document.createElement("a");
  link.className = "ok-link";
  link.href = "/";
  link.textContent = "Ir a Inicio";
  const notice = error.notice && Object.assign(document.createElement("p"), { role: "status", textContent: error.notice });
  const again = error.over ? null : Object.assign(document.createElement("button"), { className: "ok-btn", type: "button", textContent: "Reintentar" });
  const said = [link, again, notice].filter(Boolean);
  again?.addEventListener("click", () => {
    for (const node of said) node.remove();
    host.removeAttribute("data-ok-frame-error");
    asked = true;
    mount().then(() => { asked = false; }, failed);
  });
  host.prepend(...[again, notice].filter(Boolean));
  host.prepend(link);
  if (asked) (again ?? link).focus();
  asked = false;
}

mount().catch(failed);
