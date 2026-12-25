// Before painting a page of a module (oiksys-shell.v1): the mark that there is JavaScript and, outside a frame, that the
// portal's rail is coming (oiksys-frame.v1, «The bridge»). A team tool runs in a frame, its box, where no rail comes.
// It goes in <head> and is external because the CSP does not admit inline JavaScript. The build puts after it the theme
// and the mode (src/frame-first-paint.mjs).
const root = document.documentElement;
root.dataset.nexoJs = "";
if (globalThis.parent === globalThis) root.dataset.okFrame = "next";
