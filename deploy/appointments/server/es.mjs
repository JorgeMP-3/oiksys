// The Spanish text of Citas: what its page shows and what it puts in Inicio and in the page of a client.
export default {
  title: "Citas", make: "Nueva cita", loading: "Cargando las citas…", home: "Volver a Inicio",
  previous: "Semana anterior", next: "Semana siguiente", today: "Hoy", none: "No hay citas esta semana.", noneToday: "Hoy no hay citas.",
  row: (time, reason) => `${time} · ${reason}`, visit: (day, time, reason) => `${day} · ${time} · ${reason}`,
  last: "Última cita", coming: "Próxima cita", hidden: "Sin nombre",
  arrived: "Ha llegado", registered: "Llegada apuntada", undo: "Deshacer", cancel: "Anular", keep: "No anular",
  sure: (time, name) => `¿Anular la cita de las ${time} con ${name}?`, sureAbout: "Deja de salir en la agenda y en Inicio.",
  form: { who: "Quién viene", pick: "Elige a alguien", day: "Día", time: "Hora", reason: "Para qué", save: "Guardar cita", saving: "Guardando…", close: "Cancelar" },
  failed: "No se ha podido guardar. Prueba otra vez.", unread: "No se han podido leer las citas.", changed: "Otra persona ha cambiado esta cita. Ya ves cómo está ahora.",
  retry: "Reintentar", nobody: "Todavía no puedes apuntar citas de nadie. Lo da quien administra, en Permisos.", unknown: "Esa cita ya no está.",
};
