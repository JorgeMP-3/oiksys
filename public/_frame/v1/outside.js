// OikSys frame v1 · a page outside the frame (no rail): the «not found» page of the BFF. Its way back is today's
// Inicio; for a browser that is using the new frame, and only where the frame is on, it is the frame's Inicio.
// "/next/" is PAGES.home and "ok:frame" is FRAME_MARK (shell.js): written here so this page loads one small file.
const link = document.querySelector("[data-ok-home]");
let marked = false;
try { marked = localStorage.getItem("ok:frame") === "next"; } catch { /* private mode */ }
if (link && marked) {
  fetch("/next/", { method: "HEAD", credentials: "same-origin", cache: "no-store" })
    .then((frame) => { if (frame.ok) link.setAttribute("href", "/next/"); })
    .catch(() => { /* today's Inicio stays */ });
}
