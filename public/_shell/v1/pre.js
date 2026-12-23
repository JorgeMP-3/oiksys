// Before painting a page of a module: theme, folded bar and the mark that there is JavaScript. It goes in <head> and is
// external because the CSP does not admit inline JavaScript.
const root = document.documentElement;
root.dataset.nexoJs = "";
try {
  const theme = localStorage.getItem("theme");
  if (theme === "light" || theme === "dark") root.dataset.theme = theme;
  if (localStorage.getItem("oiksys:rail") === "mini") root.dataset.rail = "mini";
  // This browser is using the new frame (oiksys-frame.v1, «The bridge»): shell.css keeps the place of its rail.
  if (localStorage.getItem("ok:frame") === "next") root.dataset.okFrame = "next";
} catch {}
