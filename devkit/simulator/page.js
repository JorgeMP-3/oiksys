// The page around a tool in the simulator, besides what it has in the portal: it tells the terminal what stopped in the frame,
// and loads the page again when its code changes.
document.addEventListener("oiksys-box:notice", ({ detail }) => {
  fetch("/_sim/notice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(detail) }).catch(() => {});
});
// Vite reloads the page it is in, which here is the frame: for the box, a page that loads twice has gone somewhere else.
addEventListener("message", ({ source, data }) => {
  if (data === "oiksys-sim:reload" && source === document.querySelector("iframe[data-caja]")?.contentWindow) location.reload();
});
