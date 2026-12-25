// The consultation's words. Names, hours and reasons come from the appointment book.
export default {
  day: "Día", week: "Semana", today: "Hoy", previous: "Anterior", next: "Siguiente", dates: "Fechas de consulta",
  all: "Ver toda la agenda", none: "Sin citas para esta fecha.",
  count: n => n === 1 ? "1 cita" : `${n} citas`,
  last: "Última cita", nextVisit: "Próxima cita", patient: "Paciente",
  absent: "Sin cita registrada", note: "Nota clínica",
  arrival: (name, time, preparation) => `${name} llega a las ${time}${preparation ? ": " + preparation : ""}`,
};
