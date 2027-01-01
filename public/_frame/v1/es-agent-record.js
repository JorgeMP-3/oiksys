// OikSys frame v1 · the Spanish text of what each agent has done (agent-record-view.js), in Mi perfil and in Administración.
import { catalogue, phrase } from "./client-words.js";

const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${/^h?[ií](?![aeo])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);
const nobody = "alguien sin nombre", first = (text) => text.replace(/^./, (letter) => letter.toUpperCase()), one = (n, single, many) => (n === 1 ? single : many);
// What each change is, and how it is said that nobody knows whether it was done. One that is not here has the words of its program: any of them can declare its own.
const CHANGES = {
  "plane-tasks.finish": {
    what: (n) => one(n, "Terminar una tarea", `Terminar ${n} tareas`), doubt: (clients, n) => one(n, `De una tarea de ${clients} no se sabe si se ha terminado`, `De ${n} tareas de ${clients} no se sabe si se han terminado`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 terminada", `${n} terminadas`), left: (n) => one(n, "1 sin terminar", `${n} sin terminar`),
  },
  "plane-tasks.handover": {
    what: (n, to) => `Pasar ${one(n, "una tarea", `${n} tareas`)} a ${to || "otra persona"}`, doubt: (clients, n, to) => one(n, `De una tarea de ${clients} no se sabe si ha pasado a ${to || "otra persona"}`, `De ${n} tareas de ${clients} no se sabe si han pasado a ${to || "otra persona"}`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 pasada", `${n} pasadas`), left: (n) => one(n, "1 sin pasar", `${n} sin pasar`),
  },
  "plane-tasks.reschedule": {
    what: (n) => `Cambiar de día ${one(n, "una tarea", `${n} tareas`)}`, doubt: (clients, n) => one(n, `De una tarea de ${clients} no se sabe si ha cambiado de día`, `De ${n} tareas de ${clients} no se sabe si han cambiado de día`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 cambiada", `${n} cambiadas`), left: (n) => one(n, "1 sin cambiar", `${n} sin cambiar`),
  },
  // `own`: whoever asked for it is who has it. Of one that was discarded nobody knows for whom it was.
  "plane-tasks.give": { what: (_n, to, own) => (own ? "Apuntarse una tarea" : `Poner una tarea${to ? ` a ${to}` : ""}`), doubt: (clients, _n, to) => `De una tarea ${to ? `para ${to}, ` : ""}de ${clients}${to ? "," : ""} no se sabe si está en Plane`, look: "Buscarla en Plane" },
  "plane-tasks.copy": {
    what: (n) => one(n, "Crear una tarea", `Crear ${n} tareas`), doubt: (clients, n) => one(n, `De una tarea de ${clients} no se sabe si está en Plane`, `De ${n} tareas de ${clients} no se sabe si están en Plane`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 está", `${n} están`), left: (n) => one(n, "1 no está", `${n} no están`),
  },
  "appointments.move": { what: () => "Mover una cita", doubt: (clients) => `De una cita de ${clients} no se sabe si se ha movido`, look: "Abrirla" },
  "appointments.make": { what: () => "Apuntar una cita", doubt: (clients) => `De una cita de ${clients} no se sabe si se ha apuntado`, look: "Abrirla" },
};
/** What one person sends to others, through their mail or a program of outside: that a card says that it is only theirs is enough to have these words. The ones of Inicio (es-proposals.js). */
const sent = (o, what, check) => ({ what: () => `Enviar un${o === "a" ? "a" : ""} ${what}`, prepared: `L${o} preparó tu agente`, check,
  is: { waiting: "Aún no ha salido", doing: "Aún no consta si ha salido", done: `Enviad${o}`, refused: `No enviad${o}`, unknown: "No se sabe si salió" } });
const MESSAGE = { ...sent("o", "mensaje", (app) => `No se volverá a enviar. Compruébalo en ${app}.`), doubt: (app) => `De un mensaje de ${app} no se sabe si salió` };
CHANGES["mail.reply"] = { ...sent("a", "respuesta", () => "No se volverá a enviar. Compruébalo en tu correo."), doubt: () => "De una respuesta de tu correo no se sabe si salió" };
CHANGES["mail.write"] = { ...sent("o", "correo", () => "No se volverá a enviar. Compruébalo en tu correo."), doubt: () => "De un correo tuyo no se sabe si salió" };
const OTHER = { doubt: (clients, n) => one(n, `De un cambio de ${clients} no se sabe si se ha hecho`, `De ${n} cambios de ${clients} no se sabe si se han hecho`), look: "Abrirlo" };
const MADE = { made: (n) => one(n, "1 hecho", `${n} hechos`), left: (n) => one(n, "1 sin hacer", `${n} sin hacer`) }, of = (change, personal) => ({ ...MADE, ...OTHER, ...(personal ? MESSAGE : {}), ...CHANGES[change.split("@")[0]] });
const is = ({ change, personal }, state) => of(change, personal).is?.[state];
/** What an application was asked for, and what that does not say. */
const ASKED = { "plane-tasks": phrase`Se sabe que preguntó por las tareas de este cliente, no cuáles vio.`, appointments: phrase`Se sabe que consultó las citas de este cliente, no si había alguna.`,
  oiksys: phrase`Se sabe que en su búsqueda salió algo de este cliente, no qué.`, "oiksys-activity": phrase`Leyó en Actividad algo de este cliente, no se sabe qué.`, "oiksys-home": phrase`Se sabe que leyó en Inicio algo de este cliente, no qué.` };

export default catalogue({
  list,
  whose: (name) => `El agente de ${name || nobody}`, yours: "Tu agente",
  what: ({ change, personal, purpose, app, things, to, for_you: own }) => of(change, personal).what?.(things, to, own) ?? purpose ?? `Un cambio en ${app}`,
  doubt: ({ change, personal, clients, count, to }) => of(change, personal).doubt(list(clients), count, to), look: (change, n) => { const { look } = of(change); return typeof look === "string" ? look : look(n); },
  // `who`: the name of its person, or null when it is whoever looks.
  yes: {
    yes: (who) => (who === null ? "Dijiste que sí" : `${first(who || nobody)} dijo que sí`), no: (who) => (who === null ? "Dijiste que no" : `${first(who || nobody)} dijo que no`),
    waiting: (who) => (who === null ? "Falta tu sí" : `Falta el sí de ${who || nobody}`), again: (who) => (who === null ? "Falta otro sí tuyo" : `Falta otro sí de ${who || nobody}`), closed: () => "Ahora no puedes contestar", expired: () => "Nadie contestó", withdrawn: () => "Nadie contestó", taken: (who) => `Lo retiró ${who === null ? "tu" : "su"} agente`,
  },
  changed: (who, at) => `Lo cambió ${who === null ? "tu" : "su"} agente ${at}`,
  when: { waiting: (at) => `Caduca ${at}`, again: (at) => `Caduca ${at}`, closed: (at) => `Caduca ${at}`, expired: (at) => `Caducó ${at}`, withdrawn: (at) => `Dejó de valer ${at}` },
  result: {
    waiting: (o) => is(o, "waiting") ?? "Aún no se ha hecho", doing: (o) => is(o, "doing") ?? (o.things > 1 ? `En marcha: ${o.made} de ${o.things}` : "Aún no consta si se ha hecho"), done: (o) => is(o, "done") ?? "Hecho", refused: (o) => is(o, "refused") ?? "No se hizo",
    off: (o) => `${is(o, "refused") ?? "No se hizo"}: ${o.app} no estaba activado para los agentes`, unknown: (o) => is(o, "unknown") ?? (o.things > 1 ? "No se sabe si se hicieron" : "No se sabe si se hizo"),
    partly: ({ change, things, made, unknown }) => { const k = of(change), left = things - made - unknown; return [made && k.made(made), left && k.left(left), unknown && `De ${unknown} no se sabe`].filter(Boolean).map((part) => part + ".").join(" ").replace(/\.$/, ""); },
  },
  marks: ({ things, made, unknown }) => `${made} de ${things}${unknown ? `, y de ${unknown} no se sabe` : ""}`,
  prepared: (change) => of(change, true).prepared, check: (change, app) => of(change, true).check(app),
  proposed: (name) => (name === null ? "La propuso tu agente" : `La propuso el agente de ${name || nobody}`),
  // One logo of the table, said whole: whose agent, of which client, which day.
  picked: { of: (who, client, day) => `${who}, en ${client}, ${day}.`, at: (what, n, hour) => (n > 1 ? `${what}, ${n} veces, la última a las ${hour}.` : `${what}, a las ${hour}.`), known: "Lo que sabemos", question: "Una pregunta", questions: "Preguntas",
    both: (known, questions, hour) => `Lo que sabemos${known > 1 ? `, ${known} veces,` : ""} y ${questions > 1 ? `preguntas, ${questions} veces` : "una pregunta"}, la última vez a las ${hour}.` },
  asked: (app) => ASKED[app] ?? phrase`Se sabe que preguntó por este cliente, no qué encontró.`,
  askedOwn: "Se sabe que lo pidió, no si leyó algo.",
  cell: (client, day, hour) => `${client}, ${day}, la última vez a las ${hour}`,
  logos: "Cada logo es un cliente.", today: "Hoy", before: "Días anteriores", after: "Días siguientes", every: (n) => `Ver los ${n} agentes`, all: (n) => `Ver los ${n} cambios`,
  tones: { all: "Todo", open: "Sin terminar", done: "Hecho", no: "No se hizo" }, which: "Cuáles se ven", search: "Un cliente, una persona, una tarea…", searchName: "Buscar en lo que han pedido cambiar", noMatch: "Nada con eso.",
  own: {
    title: "Lo que ha hecho tu agente", last: (when) => `La última vez, ${when}`, nothing: "Nada en los últimos 30 días", read: "Lo que ha consultado", asked: "Lo que ha pedido cambiar", note: "Quien administra ve el resultado. Solo tú puedes abrir la propuesta.",
    closed: "Ahora no se pueden conectar agentes desde aquí. Lo que hizo el tuyo sigue a la vista.",
    // `clients`, `alone`: whether there is something of a client, and something that is only of this person.
    seen: (clients, alone) => [clients && (alone ? "Cada logo es un cliente, y quien administra también lo ve." : "Cada logo es un cliente. Quien administra ve esto mismo."), alone && "Cada icono es algo solo tuyo, y quien administra no lo ve."].filter(Boolean).join(" "),
    alone: "Solo lo ves tú", mail: "Desde tu buzón", lost: "De un cliente que ya no ves", apart: "Quien administra ve los resultados de los cambios en clientes. Solo tú puedes abrir las propuestas.",
    none: "Nada en los últimos 30 días, de los clientes que ves ahora. Lo que haga saldrá aquí. Quien administra verá lo de los clientes, y no lo que es solo tuyo.",
    older: "Hay más de estos 30 días que no cabe aquí.", down: "No se ha podido leer qué ha hecho tu agente.",
  },
  everybody: {
    read: "Lo que han consultado", asked: "Lo que han pedido cambiar", note: "Solo salen los clientes que tú puedes ver.",
    none: ["Ningún agente ha hecho nada", "En los últimos 30 días, de los clientes que tú puedes ver en cada aplicación."],
    older: "Hay más de estos 30 días que no cabe aquí. Abre un agente para verlo.", down: "No se ha podido leer qué han hecho los agentes.",
    gone: ["Nada de este agente", "En los últimos 30 días, de los clientes que tú puedes ver."],
  },
  /** One agent alone, for whoever administers. */
  card: {
    read: "Lo que ha consultado", asked: "Lo que ha pedido cambiar",
    back: "Todos los agentes", program: "Programa", may: "Permiso", since: "Conectado", from: (when) => `Desde ${when}`, last: "Entró", never: "Todavía no ha entrado", ended: "Ya no está conectado. Lo que hizo sigue aquí.", unknown: "Ahora no se puede saber si sigue conectado.",
    end: "Desconectarlo", after: (name) => `Deja de leer y de proponer, y lo que hizo sigue aquí. Para que vuelva, ${name || "su persona"} tiene que conectarlo otra vez.`,
  },
});
