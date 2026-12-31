// Pretend shell · pre.js: light or dark before painting, as /_shell/v1/pre.js does. The page around keeps it in this browser
// and tells the frame of a tool, that has no storage, in its name (oiksys-caja.v1, «The look of the frame»).
{
  const root = document.documentElement;
  let mode;
  try { mode = localStorage.getItem("oiksys-sim-tema"); } catch { mode = /^ok:frame=next;theme=[a-z]{1,32};mode=(light|dark)$/.exec(String(globalThis.name))?.[1]; }
  if (mode === "light" || mode === "dark") root.dataset.theme = mode;
  if (root.dataset.okFrame) root.dataset.okMode = root.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}
