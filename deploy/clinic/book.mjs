// Day offsets keep the same story when the demo is reopened on another date, on days the clinic is open (../calendar.mjs).
import { workday } from "../calendar.mjs";
import { patients, staff } from "./day.mjs";

const slots = [
  // Patient, offset, time, reason, vet, instructions for the family, private clinical note.
  [0, -3, "09:15", "Operación de la pata", "lara"],
  [1, -8, "17:00", "Consulta previa", "lara"],
  [2, -7, "10:00", "Primera revisión", "lara"],
  [3, -15, "16:15", "Alta y cartilla", "lara"],
  [4, -2, "12:30", "Toma de muestras", "hugo"],
  [5, -12, "18:00", "Consulta de piel", "hugo"],
  [6, -1, "11:00", "Control de peso", "hugo"],
  [7, -4, "16:30", "Exploración", "lara"],
  [0, 0, "09:15", "Cura de la herida", "lara", "", "Comprobar que apoya la pata delantera y que la herida está seca."],
  [1, 0, "10:30", "Analítica de control", "lara", "en ayunas", "Comparar el hemograma con el último control."],
  [4, 0, "11:15", "Revisión anual", "hugo", "", "Valorar la pérdida de peso de este mes."],
  [2, 0, "12:00", "Revisión dental", "lara", "sala tranquila", "Comprobar el desgaste de los incisivos."],
  [5, 0, "16:30", "Control de piel", "hugo", "", "Revisar la evolución de la dermatitis."],
  [3, 1, "09:30", "Primera vacuna", "lara", "trae la cartilla"],
  [6, 1, "11:00", "Consulta de exóticos", "hugo"],
  [7, 2, "10:15", "Ecografía", "lara"],
  [0, 9, "10:30", "Retirada de puntos", "lara"],
  [1, 4, "11:30", "Revisión de resultados", "lara"],
  [4, 5, "17:00", "Control de peso", "hugo"],
  [2, 6, "12:15", "Segunda revisión dental", "lara"],
  [5, 7, "16:45", "Seguimiento", "hugo"],
];

export const addDays = (date, offset) => new Date(Date.parse(date + "T12:00:00Z") + 86400000 * offset).toISOString().slice(0, 10);
export function book(clients, visible, notes, now = new Date()) {
  const local = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(now);
  const today = local.slice(0, 10);
  const items = [];
  for (const [index, offset, time, reason, vet, preparation = "", note] of slots) {
    const client = visible.find(item => clients[index].id === item.id);
    if (!client) continue;
    const date = workday(today, offset, { saturdays: true, time }), patient = patients[index];
    items.push({ id: `${date}-${time.replace(":", "")}`, date, time, reason, vet: staff[vet].name, preparation,
      client: { id: client.id, name: client.name }, name: client.name.split(" · ")[0], species: patient.species, age: patient.age,
      ...(note && notes.has(client.id) ? { note } : {}) });
  }
  return { today, local, items: items.sort((a, b) => a.id.localeCompare(b.id)) };
}
