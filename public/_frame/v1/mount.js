// OikSys frame v1 · the frame around a page the shell did not render: a module or a team tool
// (docs/contracts/oiksys-frame-v1.md, «A page of a module»). The page leaves
//   <body class="ok"><main data-ok-frame data-ok-current="ads">…its content…</main></body>
// and this script puts the rail and the top bar around that content, from the markup the build published in
// frame.json, and starts the same shell.js as the pages of the shell. Changing the frame does not rebuild the
// module, and the module does not bundle it.
import { startFrame } from "./shell.js";

const host = document.querySelector("[data-ok-frame]");

async function mount() {
  if (!host || document.querySelector(".ok-app")) return;
  const response = await fetch(new URL("frame.json", import.meta.url), { credentials: "same-origin", cache: "no-cache" });
  if (!response.ok) throw new Error("frame_unavailable");
  const frame = await response.json();
  if (frame.version !== 1) throw new Error("frame_version");
  // The markup is the build's own (src/render-frame.mjs), same origin: it is not data from a person or an API.
  const app = document.createElement("div"), main = document.createElement("div");
  app.className = "ok-app";
  main.className = "ok-main";
  app.insertAdjacentHTML("afterbegin", frame.rail);
  main.insertAdjacentHTML("afterbegin", frame.top);
  host.replaceWith(app);
  host.classList.add("ok-sheet");
  host.id ||= "ok-main";
  main.append(host);
  app.append(main);
  document.body.dataset.okIssues = frame.issues ? "1" : "0";
  await startFrame();
}

// Without the frame the module keeps working: its content does not depend on it.
mount().catch(() => {
  if (!host) return;
  host.setAttribute("data-ok-frame-error", "");
  const link = document.createElement("a");
  link.className = "ok-link";
  link.href = "/";
  link.textContent = "Ir a Inicio";
  host.prepend(link);
});
