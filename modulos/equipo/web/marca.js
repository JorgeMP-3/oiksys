// Visible name (oiksys-shell.v1): /_shell/v1/marca.js gives it, which the page loads before the module and which does
// not change during the visit. It is put in the template before putting data in it, so a piece of data with braces does
// not change. Without that script (shell not deployed), the marker stays in view instead of breaking the page.
export const MARCA = globalThis.oiksysMarcar?.("{marca}") ?? "{marca}";
