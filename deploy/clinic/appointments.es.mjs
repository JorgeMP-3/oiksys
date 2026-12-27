// The consultation's words. Names, hours and reasons come from the appointment book.
export default {
  day: "Día", week: "Semana", today: "Hoy", previous: weekly => weekly ? "Semana anterior" : "Día anterior", next: weekly => weekly ? "Semana siguiente" : "Día siguiente", dates: "Fechas de consulta",
  all: "Ver toda la agenda", unknown: "Ese paciente no está entre los que puedes ver.", none: "Sin citas.",
  count: n => n === 1 ? "1 cita" : `${n} citas`,
  last: "Última cita", nextVisit: "Próxima cita", patient: "Paciente",
  absent: "Sin cita registrada", note: "Nota clínica",
  arrived: "Ha llegado", mark: "Marcar llegada", undo: "Deshacer", registered: name => `${name} ha llegado`, takenBack: name => `${name}: llegada deshecha`, hasNote: "hay nota clínica",
  saveFailed: "No se pudo confirmar la llegada. Actualiza la agenda para comprobarla.",
  changed: "La cita ha cambiado. Actualiza la agenda para verla.", refresh: "Actualizar agenda",
  waiting: (name, at, preparation) => `${name} ha llegado a las ${at}${preparation ? ": " + preparation : ""}`, at: time => `Cita a las ${time}.`,
  arrival: (name, time, preparation) => `${name} llega a las ${time}${preparation ? ": " + preparation : ""}`,
};
