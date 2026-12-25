// Pretend shell · pre.js: the theme kept in this browser, before painting (like /_shell/v1/pre.js).
try {
  const theme = localStorage.getItem("oiksys-sim-tema");
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
} catch {
  /* no storage: the system's theme */
}
