// OikSys frame v1 · the Spanish text of a piece in large (layer.js), in whatever page it opens.
const list = (name) => name || "la aplicación";

export default {
  of: (n, all) => `${n} de ${all}`, before: "La anterior", next: "La siguiente", close: "Cerrar", esc: "Esc", enter: "Intro",
  // The two versions of a piece that has come back with what was asked for.
  was: "Antes", is: "Ahora", versions: "Versiones", space: "espacio",
  for: (day) => `Es ${day}`, wasFor: (day) => day[0].toUpperCase() + day.slice(1),
  yours: "Pediste un cambio", theirs: (name) => `${name} pidió un cambio`, someone: "Pidieron un cambio",
  you: "Tú", now: "Ahora mismo", onItsWay: "Enviando…",
  send: (name) => (name ? `Enviar a ${name}` : "Enviar"), back: "Volver", resume: "Seguir con tu cambio",
  lacks: "Escribe antes qué cambiarías.", long: (over) => `Sobran ${over} caracteres.`,
  open: (app) => `Abrir en ${list(app)}`,
  upNext: "Siguiente", ready: "Listo",
  sending: "Enviando tu respuesta…", undone: (title) => `«${title}» te sigue esperando.`,
  unseen: "La imagen no se ha podido cargar, y sin verla no se puede responder.", loading: "Cargando la imagen…",
  // What was in front is not what waits now.
  changed: "Ha cambiado mientras la mirabas. Esto es lo que hay ahora.",
  noPicture: "Sin imagen", gone: "Ya no se puede ver",
};
