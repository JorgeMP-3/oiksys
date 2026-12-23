// Mounting the shell in a page of a module (contract v1, docs/contracts/oiksys-shell-v1.md). The module leaves <div
// class="ox-app" data-oiksys-shell><div class="ox-main">…</div></div>; here the side bar that the build left in
// nav.json is painted and chrome.js brings it to life. Changing the bar does not make the module build again, and the
// module does not pack it.
const host = document.querySelector("[data-oiksys-shell]");
const here = new URL("./", import.meta.url);

async function mount() {
  if (!host || host.querySelector("[data-chrome]")) return;
  const response = await fetch(new URL("nav.json", here), { credentials: "same-origin", cache: "no-cache" });
  if (!response.ok) throw new Error("shell_unavailable");
  const { version, rail } = await response.json();
  if (version !== 1) throw new Error("shell_version");
  host.insertAdjacentHTML("afterbegin", rail);
  await import(new URL("../../chrome.js", here).href);
}

// While the new frame (oiksys-frame.v1) lives beside this one, a person who is using it keeps its rail on this
// page too: the bridge puts it where the v1 rail would go. It asks before touching the page, so if the new frame
// is off, fails or the person is a guest, the v1 rail is painted as always.
const MARK = "ok:frame";
const usesNewFrame = () => { try { return localStorage.getItem(MARK) === "next"; } catch { return false; } };
// pre.js said, before the first paint, that the new rail was coming (data-ok-frame on <html>: shell.css keeps its
// place). Wherever the v1 rail is what the page gets, that is taken back here, and only here, before it is painted.
const v1Rail = () => { delete document.documentElement.dataset.okFrame; return mount(); };
async function mountNewFrame() {
  if (!host || host.querySelector("[data-chrome]")) return void delete document.documentElement.dataset.okFrame;
  // One small question before anything of the new frame is requested: is it on in this installation? Where it is
  // not (/next/ does not exist), the mark is stale and is forgotten, so the next pages cost what the v1 rail costs.
  const frame = await fetch("/next/", { method: "HEAD", credentials: "same-origin", cache: "no-store" });
  if (frame.status === 404) { try { localStorage.removeItem(MARK); } catch { /* private mode */ } }
  if (!frame.ok) throw new Error("frame_off");
  const { bridge } = await import(new URL("../../_frame/v1/bridge.js", here).href);
  await bridge(host);
}

// With no bar, the module goes on: its content does not depend on it.
(usesNewFrame() ? mountNewFrame().catch(v1Rail) : v1Rail()).catch(() => {
  if (!host) return;
  host.setAttribute("data-shell-error", "");
  const link = document.createElement("a");
  link.href = "/";
  link.textContent = "Ir a Inicio";
  host.prepend(link);
});
