// The Spanish text of Citas: what its page shows and what it puts in Inicio and in the page of a client.
export default {
  title: "Citas", make: "Nueva cita", loading: "Cargando las citas…", home: "Volver a Inicio",
  previous: "Semana anterior", next: "Semana siguiente", today: "Hoy", none: "No hay citas esta semana.", noneToday: "Hoy no hay citas.",
  row: (time, reason) => `${time} · ${reason}`, visit: (day, time, reason) => `${day} · ${time} · ${reason}`,
  last: "Última cita", coming: "Próxima cita", hidden: "Sin nombre",
  arrived: "Ha llegado", registered: "Llegada apuntada", undo: "Deshacer", cancel: "Anular", move: "Mover", moving: (name) => `Mover la cita de ${name}`, keep: "No anular",
  sure: (time, name) => `¿Anular la cita de las ${time} con ${name}?`, sureAbout: "Deja de salir en la agenda y en Inicio.",
  form: { who: "Quién viene", pick: "Elige a alguien", day: "Día", time: "Hora", reason: "Para qué", save: "Guardar cita", move: "Guardar cambio", saving: "Guardando…", close: "Cancelar", leave: "Cerrar" },
  failed: "No se ha podido guardar. Prueba otra vez.",
  refused: { 403: "Ya no puedes apuntar citas de ese cliente. Lo da quien administra, en Permisos.", 404: "Ya no puedes apuntar citas de ese cliente. Lo da quien administra, en Permisos.", 422: "No se ha guardado. Revisa el día, la hora y para qué es." },
  // Nobody knows whether it was saved: the answer did not come.
  unsure: "No ha llegado la respuesta y no se sabe si la cita se ha guardado. Reintenta: no se apunta dos veces. Si cierras, la agenda te dice si está.",
  unsureMove: "No ha llegado la respuesta y no se sabe si el cambio se ha guardado. Reintenta. Si cierras, la agenda te dice cómo está la cita.",
  onItsWay: "Guardando la cita…",
  lost: "No ha llegado la respuesta. Así están las citas ahora.", unsureUnread: "No se sabe si se ha guardado y no se han podido leer las citas.",
  kept: "La cita está guardada. Ya ves cómo ha quedado.", keptUnread: "Se ha guardado, pero no se han podido leer las citas.", missing: "Esa cita no está apuntada.", unmoved: "El cambio no se ha guardado. Ya ves cómo está la cita ahora.",
  gone: "La cita se guardó y después alguien la anuló. Ya no está.",
  old: "No se han podido poner al día las citas. Puede haber cambiado algo.",
  unread: "No se han podido leer las citas.", changed: "Otra persona ha cambiado esta cita. Ya ves cómo está ahora.",
  retry: "Reintentar", unknown: "Esa cita ya no está.",
  // Who may see appointments and has no client yet: the company has none, or none of this person's is active.
  anyone: "quien administra", another: "otra persona que administra",
  waiting: {
    company: { title: "Primero hace falta un cliente", own: "Cada cita es con un cliente de la empresa, y no hay ninguno en activo. Regístralo en Clientes y vuelve a Citas.",
      others: (who) => `Cada cita es con un cliente de la empresa, y no hay ninguno en activo. Pide a ${who} que lo registre: después, las citas salen aquí.`, go: "Ir a Clientes", href: "/next/clientes/" },
    person: { title: "No tienes ningún cliente en activo", own: "Los clientes que tienes en Citas ya no están en activo. Puedes darte otros en Permisos.",
      others: (who) => `Los clientes que tienes en Citas ya no están en activo. Si necesitas otros, pídeselos a ${who}.`, go: "Ir a Permisos", href: "/equipo/#permisos" },
  },
};
