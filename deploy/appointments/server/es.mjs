// The Spanish text of Citas: what its page shows and what it puts in Inicio and in the page of a client. In the page, a company
// with a word of its own for its clients reads that one (docs/contracts/oiksys-shell-v1.md). What the server says has no such word.
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};
const refused = clientText("Ya no puedes apuntar citas de ese cliente. Lo da quien administra, en Permisos.");

export default {
  title: "Citas", make: "Nueva cita", loading: "Cargando las citas…", home: "Volver a Inicio",
  previous: "Semana anterior", next: "Semana siguiente", today: "Hoy", none: "No hay citas esta semana.", noneToday: "Hoy no hay citas.",
  row: (time, reason) => `${time} · ${reason}`, visit: (day, time, reason) => `${day} · ${time} · ${reason}`,
  last: "Última cita", coming: "Próxima cita", hidden: "Sin nombre",
  arrived: "Ha llegado", registered: "Llegada apuntada", undo: "Deshacer", cancel: "Anular", move: "Mover", moving: (name) => `Mover la cita de ${name}`, keep: "No anular",
  sure: (time, name) => `¿Anular la cita de las ${time} con ${name}?`, sureAbout: "Deja de salir en la agenda y en Inicio.",
  form: { who: "Quién viene", pick: "Elige a alguien", day: "Día", time: "Hora", reason: "Para qué", save: "Guardar cita", move: "Guardar cambio", saving: "Guardando…", close: "Cancelar", leave: "Cerrar" },
  failed: "No se ha podido guardar. Prueba otra vez.",
  refused: { 403: refused, 404: refused, 422: "No se ha guardado. Revisa el día, la hora y para qué es." },
  // Nobody knows whether it was saved: the answer did not come.
  unsure: "No ha llegado la respuesta y no se sabe si la cita se ha guardado. Reintenta: no se apunta dos veces. Si cierras, la agenda te dice si está.",
  unsureMove: "No ha llegado la respuesta y no se sabe si el cambio se ha guardado. Reintenta. Si cierras, la agenda te dice cómo está la cita.",
  onItsWay: "Guardando la cita…",
  // What came of it, beside the appointment and with its day: its heading may be out of sight. `at`: day and time, as they are now.
  at: (day, time, arrived) => `el ${day} a las ${time}${arrived ? ", con la llegada apuntada" : ""}`, unsureUnread: "No se sabe si se ha guardado y no se han podido leer las citas.",
  kept: (at) => `La cita está guardada: es ${at}.`, moved: (at) => `El cambio se ha guardado: la cita es ${at}.`, keptUnread: "Se ha guardado, pero no se han podido leer las citas.", missing: "Esa cita no está apuntada.", unmoved: (at) => `El cambio no se ha guardado: la cita es ${at}.`,
  cancelled: "La cita está anulada.", uncancelled: (at) => `La cita no se ha anulado: es ${at}.`,
  gone: "La cita se guardó y después alguien la anuló. Ya no está.",
  old: "No se han podido poner al día las citas. Puede haber cambiado algo.",
  unread: "No se han podido leer las citas.", changed: (at) => `Otra persona ha cambiado esta cita: es ${at}.`,
  otherDay: (at) => `La llegada se apunta el mismo día, y la cita es ${at}.`, denied: "Ya no tienes permiso para eso. Lo da quien administra, en Permisos.",
  // What was said of an appointment is no longer so when the week is read again.
  since: (name, at) => `La cita de ${name} ha cambiado: ahora es ${at}.`, away: (name) => `La cita de ${name} ya no está en la semana que ves.`,
  retry: "Reintentar", unknown: "Esa cita ya no está.",
  // Appointments still to come of somebody who was archived: they stay in the week until somebody decides. Whoever does not administer does not read the name.
  archived: {
    name: clientText("Cliente archivado"), someone: clientText("un cliente archivado"), badge: agree("Archivado", "Archivada"),
    left: (count, at) => (count === 1 ? `${clientText("Queda una cita de un cliente archivado")}: es ${at}.` : `Quedan ${count} ${clientText("citas de clientes archivados")}. La primera es ${at}.`),
    comes: (count, own) => `Si ${count === 1 ? "" : agree("alguno ", "alguna ")}va a venir, ${own ? `${agree("recupéralo", "recupérala")} ${clientText("en Clientes")}` : `pide a quien administra que ${agree("lo", "la")} recupere`}.`,
    cancel: (count) => (count === 1 ? "Si no, anúlala." : "Si no, anula sus citas."), see: (count) => (count === 1 ? "Ver la cita" : "Ver la primera"),
  },
  // Who may see appointments and has no client yet: the company has none, or none of this person's is active.
  anyone: "quien administra", another: "otra persona que administra",
  waiting: {
    company: { title: clientText("Primero hace falta un cliente"), own: clientText(agree("Cada cita es con un cliente de la empresa, y no hay ninguno en activo. Regístralo en Clientes y vuelve a Citas.", "Cada cita es con un cliente de la empresa, y no hay ninguna en activo. Regístrala en Clientes y vuelve a Citas.")),
      others: (who) => `${clientText("Cada cita es con un cliente de la empresa")}, y no hay ${agree("ninguno", "ninguna")} en activo. Pide a ${who} que ${agree("lo registre", "la registre")}: después, las citas salen aquí.`, go: clientText("Ir a Clientes"), href: "/next/clientes/" },
    person: { title: clientText("No tienes ningún cliente en activo"), own: clientText(agree("Los clientes que tienes en Citas ya no están en activo. Puedes darte otros en Permisos.", "Los clientes que tienes en Citas ya no están en activo. Puedes darte otras en Permisos.")),
      others: (who) => `${clientText("Los clientes que tienes en Citas ya no están en activo")}. Si necesitas ${agree("otros, pídeselos", "otras, pídeselas")} a ${who}.`, go: "Ir a Permisos", href: "/equipo/#permisos" },
  },
};
