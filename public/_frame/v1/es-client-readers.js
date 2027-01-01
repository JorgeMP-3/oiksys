// OikSys frame v1 · the other readers of a client's texts (client-readers-view.js).
const and = new Intl.ListFormat("es"), states = new Map([["Por aprobar", "Subió"], ["Aprobada", "Aprobó"], ["Cambios pedidos", "Pidió cambios en"]]);
const visits = new Map([["La movió", "Movió"], ["La anuló", "Anuló"]]);
/** The action as it appears beside the name of the person on the client page. */
export const activityVerb = (state, visit) => (visit ? visits : states).get(state);
export const awaitingApproval = (state) => state === "Por aprobar" || state === "Cambios pedidos";
const date = new Intl.DateTimeFormat("es", { timeZone: "UTC", day: "numeric", month: "long" });
export default {
  title: "Quién más puede leer «Lo que sabemos»",
  also: (count) => count === 1 ? "También puede leer «Lo que sabemos»" : "También pueden leer «Lo que sabemos»",
  reads: "Lee los textos",
  solo: "Solo tú puedes leer «Lo que sabemos»",
  card: "Otras personas podrían ver la página y los contactos.",
  give: "{who} puede dar acceso a los textos.",
  own: "Puedes dar acceso a los textos.",
  others: (n) => `${n} más`, more: (n) => `y ${n} más`,
  count: (n) => n === 1 ? "Una persona" : `${n} personas`, join: (names) => and.format(names),
  when: (what, day) => `${typeof what === "function" ? what(day) : what} ${day}`,
  confirmed: (title) => `Confirmó «${title}»`, wrote: (title) => `Escribió «${title}»`,
  asked: (day) => day === "hoy" ? "Te ha preguntado" : "Te preguntó", answered: (day) => day === "hoy" ? "Te ha contestado" : "Te contestó", said: "Escribió en una conversación",
  piece: ({ state, name }, app) => app === "app:campaigns" && states.has(state) ? `${states.get(state)} «${name}»` : `«${name}» · ${state}`,
  last: ({ last: { did }, name, due }, app) => app === "app:appointments" && due && visits.has(did) ? `${visits.get(did)} la cita del ${date.format(new Date(due))}` : `«${name}» · ${did}`,
};
