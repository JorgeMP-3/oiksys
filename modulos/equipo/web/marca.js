// Nombre visible (oiksys-shell.v1): lo da /_shell/v1/marca.js, que la página carga antes que el módulo y que
// no cambia durante la visita. Se pone en la plantilla antes de meter datos en ella, así un dato con llaves no
// cambia. Sin ese script (shell sin desplegar), el marcador queda a la vista en lugar de romper la página.
export const MARCA = globalThis.oiksysMarcar?.("{marca}") ?? "{marca}";
