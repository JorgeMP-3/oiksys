// OikSys frame v1 · the other readers of one client (client-readers-view.js).
import { agree } from "./client-words.js";

const and = new Intl.ListFormat("es"), states = new Map([["Por aprobar", "Subió"], ["Aprobada", "Aprobó"], ["Cambios pedidos", "Pidió cambios en"]]);
const visits = new Map([["La movió", "Movió"], ["La anuló", "Anuló"]]);
const date = new Intl.DateTimeFormat("es", { timeZone: "UTC", day: "numeric", month: "long" });
export default {
  title: agree("Quién más lo ve", "Quién más la ve"),
  also: (count) => count === 1 ? agree("También lo ve", "También la ve") : agree("También lo ven", "También la ven"),
  solo: agree("Solo lo ves tú", "Solo la ves tú"),
  give: agree("{who} puede dárselo a alguien más.", "{who} puede dársela a alguien más."),
  own: agree("Puedes dárselo a alguien más.", "Puedes dársela a alguien más."),
  others: (n) => `${n} más`, more: (n) => `y ${n} más`,
  count: (n) => n === 1 ? "Una persona" : `${n} personas`, join: (names) => and.format(names),
  when: (what, day) => `${typeof what === "function" ? what(day) : what} ${day}`,
  confirmed: (title) => `Confirmó «${title}»`, wrote: (title) => `Escribió «${title}»`,
  asked: (day) => day === "hoy" ? "Te ha preguntado" : "Te preguntó", answered: (day) => day === "hoy" ? "Te ha contestado" : "Te contestó", said: "Escribió en una conversación",
  piece: ({ state, name }, app) => app === "app:campaigns" && states.has(state) ? `${states.get(state)} «${name}»` : `«${name}» · ${state}`,
  last: ({ last: { did }, name, due }, app) => app === "app:appointments" && due && visits.has(did) ? `${visits.get(did)} la cita del ${date.format(new Date(due))}` : `«${name}» · ${did}`,
};
