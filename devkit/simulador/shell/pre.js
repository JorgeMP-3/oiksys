// Pretend shell · pre.js: the theme kept in this browser, before painting (like /_shell/v1/pre.js).
try {
  const tema = localStorage.getItem("oiksys-sim-tema");
  if (tema === "light" || tema === "dark") document.documentElement.dataset.theme = tema;
} catch {
  /* no storage: the system's theme */
}
