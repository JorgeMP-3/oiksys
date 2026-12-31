// The Spanish text of Citas: what its page shows and what it puts in Inicio and in the page of a client. In the page, a company
// with a word of its own for its clients reads that one (docs/contracts/oiksys-shell-v1.md). What the server says has no such word.
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};
const refused = clientText("Ya no puedes apuntar citas de ese cliente. Lo da quien administra, en Administración.");
const dayOf = (date, other = "") => new Date(date + "T12:00:00Z").toLocaleDateString("es-ES",
  { timeZone: "UTC", weekday: "long", day: "numeric", ...(date.slice(0, 7) !== other.slice(0, 7) && { month: "long" }),
    ...(date.slice(0, 4) !== other.slice(0, 4) && { year: "numeric" }) }).replace(",", "");

export default {
  title: "Citas", make: "Nueva cita", loading: "Cargando las citas…", home: "Volver a Inicio",
  previous: "Semana anterior", next: "Semana siguiente", today: "Hoy", none: "No hay citas esta semana.", noneToday: "Hoy no hay citas.",
  row: (time, reason) => `${time} · ${reason}`, visit: (day, time, reason) => `${day} · ${time} · ${reason}`,
  reschedule: (from, to) => from.date === to.date ? `del ${dayOf(from.date)}, de las ${from.time} a las ${to.time}`
    : `del ${dayOf(from.date, to.date)} a las ${from.time} al ${dayOf(to.date)} a las ${to.time}`,
  // The month always, and the year only when it is not this one.
  on: ({ date, time }, today) => `el ${dayOf(date, today.slice(0, 4))} a las ${time}`, clash: (time) => `Coincidirá con otra cita a las ${time}.`,
  // Of a client that this person does not see, or that was archived: nobody looks for one that is not in their week.
  clashUnseen: (time) => `Coincidirá con otra cita a las ${time}, que no puedes ver en Citas.`,
  overlap: (reason, time) => `«${reason}» coincidirá con otra cita a las ${time}.`, overlapUnseen: (reason, time) => `«${reason}» coincidirá con otra cita a las ${time}, que no puedes ver en Citas.`,
  last: "Última cita", unmarked: "Última sin marcar", coming: "Próxima cita", off: "Anulada",
  // Who did the last thing with one, and when. `didMove` and `didCancel` go before a name that the portal writes.
  didMove: "La movió", didCancel: "La anuló", did: (what, name, when) => `${what} ${name}, ${when}`, moment: { today: (time) => `hoy a las ${time}`, yesterday: (time) => `ayer a las ${time}`, day: (day, time) => `el ${day} a las ${time}` }, hidden: "Sin nombre",
  // What the search of the portal says of one. `kind`: any of them is found by it.
  found: { kind: "cita", came: "Vino", unmarked: "Sin marcar si vino" },
  arrived: "Ha llegado", registered: "Llegada apuntada", undo: "Deshacer", cancel: "Anular", move: "Mover", moving: (name) => `Mover la cita de ${name}`, going: (day) => `Se anula la cita del ${day}.`, cancelling: "Anulando la cita…",
  // What leads the day: who comes next, or that nobody does.
  tomorrow: "Mañana", comes: (name, time) => (name ? `${name}, hoy a las ${time}` : `La próxima, hoy a las ${time}`), noMore: "Hoy no queda ninguna cita.", nextWeek: "La semana que viene", before: "Antes, esta semana", by: (name) => `La apuntó ${name}`,
  form: { who: "Quién viene", pick: "Elige a alguien", day: "Día", time: "Hora", reason: "Para qué", save: "Guardar cita", move: "Guardar cambio", saving: "Guardando…", close: "Cancelar", leave: "Cerrar" },
  failed: "No se ha podido guardar. Prueba otra vez.",
  refused: { 403: refused, 404: refused, 422: "No se ha guardado. Revisa el día, la hora y para qué es." },
  // Nobody knows whether it was saved: the answer did not come.
  unsure: "No ha llegado la respuesta y no se sabe si la cita se ha guardado. Reintenta: no se guarda dos veces. Si cierras, la agenda te dice si está.",
  unsureMove: "No ha llegado la respuesta y no se sabe si el cambio se ha guardado. Reintenta. Si cierras, la agenda te dice cómo está la cita.",
  onItsWay: "Guardando la cita…",
  // What came of it, beside the appointment and with its day: its heading may be out of sight. `at`: day and time, as they are now.
  at: (day, time, arrived) => `el ${day} a las ${time}${arrived ? ", con la llegada apuntada" : ""}`, unsureUnread: "No se sabe si se ha guardado y no se han podido leer las citas.",
  kept: (at) => `La cita está guardada: es ${at}.`, moved: (at) => `El cambio se ha guardado: la cita es ${at}.`, keptUnread: "Se ha guardado, pero no se han podido leer las citas.", missing: "Esa cita no está apuntada.", unmoved: (at) => `El cambio no se ha guardado: la cita es ${at}.`,
  cancelled: "La cita está anulada.", uncancelled: (at) => `La cita no se ha anulado: es ${at}.`,
  gone: "La cita se guardó y después alguien la anuló. Ya no está.",
  old: "No se han podido poner al día las citas. Puede haber cambiado algo.",
  unread: "No se han podido leer las citas.", changed: (at) => `Otra persona ha cambiado esta cita: es ${at}.`,
  otherDay: (at) => `La llegada se apunta el mismo día, y la cita es ${at}.`, denied: "Ya no tienes permiso para eso. Lo da quien administra, en Administración.",
  // What was said of an appointment is no longer so when the week is read again.
  since: (name, at) => `La cita de ${name} ha cambiado: ahora es ${at}.`, away: (name) => `La cita de ${name} ya no está en la semana que ves.`,
  retry: "Reintentar", unknown: "Esa cita ya no está.",
  // Who may see appointments and has no client yet: the company has none, or none of this person's is active.
  anyone: "quien administra", another: "otra persona que administra",
  waiting: {
    company: { title: clientText("Primero hace falta un cliente"), own: clientText(agree("Cada cita es con un cliente de la empresa, y no hay ninguno en activo. Créalo en Clientes y vuelve a Citas.", "Cada cita es con un cliente de la empresa, y no hay ninguna en activo. Créala en Clientes y vuelve a Citas.")),
      others: (who) => `${clientText("Cada cita es con un cliente de la empresa")}, y no hay ${agree("ninguno", "ninguna")} en activo. Pide a ${who} que ${agree("lo cree", "la cree")}: después, las citas salen aquí.`, go: clientText("Ir a Clientes"), href: "/next/clientes/" },
    person: { title: clientText("No tienes ningún cliente en activo"), own: clientText(agree("Los clientes que tienes en Citas ya no están en activo. Puedes darte otros en Administración.", "Los clientes que tienes en Citas ya no están en activo. Puedes darte otras en Administración.")),
      others: (who) => `${clientText("Los clientes que tienes en Citas ya no están en activo")}. Si necesitas ${agree("otros, pídeselos", "otras, pídeselas")} a ${who}.`, go: "Ir a Administración", href: "/equipo/" },
  },
};
