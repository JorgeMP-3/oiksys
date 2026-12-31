// OikSys frame v1 · what Administración says of the actions of a program of outside, in «Programas para agentes» (admin-programs-view.js).
const TYPES = { string: "texto", number: "número", integer: "número entero", boolean: "sí o no", array: "lista", object: "varios datos" };
const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
export default {
  allow: "Dejar entrar a los agentes", allowIn: name => `Dejar entrar a los agentes en ${name}`, pending: "Sin guardar",
  title: (program) => `Qué pueden hacer en ${program}`,
  seen: (when) => `Vistas ${when}`,
  old: (program) => `Puede que ya no sean así. Para ver las de ahora, conecta tu cuenta de ${program}. Si ya la tienes conectada, ${program} no responde.`,
  unseen: (program) => `Todavía no se sabe cómo son. Conecta tu cuenta de ${program} y vuelve aquí para activarlas.`, connect: (program) => `Conectar mi cuenta de ${program}`,
  denied: (program) => `Para verlas necesitas permiso para usar ${program}. Te lo puede dar otra persona que administre.`,
  down: (program) => `No se ha podido leer qué acciones tiene ${program}.`,
  bot: (program) => `El bot de ${program}`, botPage: "Ver el bot", botAbout: "Por él salen los avisos y los mensajes. Si lo desactivas, los avisos van por correo y no sale ningún mensaje.",
  botOff: "Está desactivado: los avisos van por correo y no sale ningún mensaje. Los enlaces de cada persona se conservan.",
  turnedOff: (program) => `${program} está desactivado para los agentes: ahora no pasa ninguna.`,
  alert: (names, program) => (names.length === 1 ? `${program} ha cambiado la acción ${names[0]}. Está cerrada para todo el mundo hasta que decidas.` : `${program} ha cambiado ${names.length} acciones: ${list(names)}. Están cerradas para todo el mundo hasta que decidas.`),
  writes: { true: "Escribe. Cada persona lo lee y dice que sí antes", false: "Solo lee" },
  states: { off: "Desactivada", on: "Activada", changed: "Ha cambiado. Cerrada para todo el mundo", missing: (program) => `${program} ya no la ofrece, así que no pasa`, unseen: "Sin ver todavía" },
  since: (day) => `Activada ${day}`,
  on: "Activar", off: "Desactivar", accept: "Aceptar el cambio", leave: "Dejarla desactivada",
  // Everything under these is text of the program.
  says: (program) => `Cómo la explica ${program}`, whose: (program) => `Esto lo escribe ${program}, no OikSys.`, apart: "Lo subrayado es lo distinto.",
  before: (day) => (day ? `Lo que se aceptó ${day}` : "Lo que se aceptó"), now: "Lo que hay ahora",
  asks: "Pide", nothing: "No pide nada", none: "Sin explicación", needed: "obligatorio", free: "opcional", type: (type) => TYPES[type] ?? type,
  deep: "La explicación es la misma. Cambia el detalle de lo que pide:",
  hidden: "Lo que cambia no se puede enseñar aquí: es un carácter que no se ve o está más allá de lo que cabe. Si no sabes a qué se debe, déjala desactivada.",
  back: (program) => `${program} la cambió y después la dejó como estaba cuando se aceptó. Sigue cerrada hasta que alguien la active.`,
  others: (n, program) => (n === 1 ? `${program} tiene otra acción más. OikSys no la usa, y ningún agente puede.` : `${program} tiene otras ${n} acciones. OikSys no las usa, y ningún agente puede.`),
  // In the list of settings, where only the programs that are off were said.
  changed: (names) => `Hay acciones que han cambiado en ${list(names)}`,
  problems: {
    changed: "Ha vuelto a cambiar mientras la leías, y no se ha activado. Esto es lo que hay ahora.", denied: "No se ha guardado: ya no tienes permiso.",
    unsaved: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Vuelve a leerlas antes de repetir.",
  },
};
