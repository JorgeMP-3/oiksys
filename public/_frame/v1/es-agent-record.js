// OikSys frame v1 · the Spanish text of what each agent has done (agent-record-view.js), in Mi perfil and in Administración.
import { catalogue, phrase } from "./client-words.js";

const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${/^h?[ií](?![aeo])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);
const nobody = "alguien sin nombre", first = (text) => text.replace(/^./, (letter) => letter.toUpperCase()), one = (n, single, many) => (n === 1 ? single : many);
// What each change is, and how it is said that nobody knows whether it was done. One that is not here has the words of its program: any of them can declare its own.
const CHANGES = {
  "plane-tasks.finish": {
    what: (n) => one(n, "Dar una tarea por hecha", `Dar ${n} tareas por hechas`), doubt: (clients, n) => one(n, `De una tarea de ${clients} no se sabe si se ha dado por hecha`, `De ${n} tareas de ${clients} no se sabe si se han dado por hechas`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 hecha", `${n} hechas`), left: (n) => one(n, "1 sin terminar", `${n} sin terminar`),
  },
  "plane-tasks.handover": {
    what: (n, to) => `Pasar ${one(n, "una tarea", `${n} tareas`)} a ${to || "otra persona"}`, doubt: (clients, n, to) => one(n, `De una tarea de ${clients} no se sabe si ha pasado a ${to || "otra persona"}`, `De ${n} tareas de ${clients} no se sabe si han pasado a ${to || "otra persona"}`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 pasada", `${n} pasadas`), left: (n) => one(n, "1 sin pasar", `${n} sin pasar`),
  },
  "plane-tasks.copy": {
    what: (n) => one(n, "Crear una tarea", `Crear ${n} tareas`), doubt: (clients, n) => one(n, `De una tarea de ${clients} no se sabe si está en Plane`, `De ${n} tareas de ${clients} no se sabe si están en Plane`), look: (n) => one(n, "Buscarla en Plane", "Buscarlas en Plane"),
    made: (n) => one(n, "1 está", `${n} están`), left: (n) => one(n, "1 no está", `${n} no están`),
  },
  "appointments.move": { what: () => "Mover una cita", doubt: (clients) => `De una cita de ${clients} no se sabe si se ha movido`, look: "Abrirla" },
};
const OTHER = { doubt: (clients, n) => one(n, `De un cambio de ${clients} no se sabe si se ha hecho`, `De ${n} cambios de ${clients} no se sabe si se han hecho`), look: "Abrirlo" };
const MADE = { made: (n) => one(n, "1 hecho", `${n} hechos`), left: (n) => one(n, "1 sin hacer", `${n} sin hacer`) }, of = (change) => ({ ...MADE, ...OTHER, ...CHANGES[change.split("@")[0]] });
/** What an application was asked for, and what that does not say. */
const ASKED = { "plane-tasks": phrase`Se sabe que preguntó por las tareas de este cliente, no cuáles vio.`, appointments: phrase`Se sabe que preguntó por la próxima cita de este cliente, no si había alguna.`,
  oiksys: phrase`Se sabe que en su búsqueda salió algo de este cliente, no qué.` };

export default catalogue({
  list,
  whose: (name) => `El agente de ${name || nobody}`, yours: "Tu agente",
  what: ({ change, purpose, app, things, to }) => of(change).what?.(things, to) ?? purpose ?? `Un cambio en ${app}`,
  doubt: ({ change, clients, count, to }) => of(change).doubt(list(clients), count, to), look: (change, n) => { const { look } = of(change); return typeof look === "string" ? look : look(n); },
  // `who`: the name of its person, or null when it is whoever looks.
  yes: {
    yes: (who) => (who === null ? "Dijiste que sí" : `${first(who || nobody)} dijo que sí`), no: (who) => (who === null ? "Dijiste que no" : `${first(who || nobody)} dijo que no`),
    waiting: (who) => (who === null ? "Falta tu sí" : `Falta el sí de ${who || nobody}`), again: (who) => (who === null ? "Falta otro sí tuyo" : `Falta otro sí de ${who || nobody}`), expired: () => "Nadie contestó", withdrawn: () => "Nadie contestó",
  },
  when: { waiting: (at) => `Caduca ${at}`, again: (at) => `Caduca ${at}`, expired: (at) => `Caducó ${at}`, withdrawn: (at) => `Dejó de valer ${at}` },
  result: {
    waiting: () => "Aún no se ha hecho", doing: ({ things, made }) => (things > 1 ? `En marcha: ${made} de ${things}` : "Aún no consta si se ha hecho"), done: () => "Hecho", refused: () => "No se hizo",
    off: ({ app }) => `No se hizo: ${app} no estaba activado para los agentes`, unknown: ({ things }) => (things > 1 ? "No se sabe si se hicieron" : "No se sabe si se hizo"),
    partly: ({ change, things, made, unknown }) => { const k = of(change), left = things - made - unknown; return [made && k.made(made), left && k.left(left), unknown && `De ${unknown} no se sabe`].filter(Boolean).map((part) => part + ".").join(" ").replace(/\.$/, ""); },
  },
  marks: ({ things, made, unknown }) => `${made} de ${things}${unknown ? `, y de ${unknown} no se sabe` : ""}`,
  proposed: (name) => (name === null ? "La propuso tu agente" : `La propuso el agente de ${name || nobody}`),
  // One logo of the table, said whole: whose agent, of which client, which day.
  picked: { of: (who, client, day) => `${who}, en ${client}, ${day}.`, at: (what, n, hour) => (n > 1 ? `${what}, ${n} veces, la última a las ${hour}.` : `${what}, a las ${hour}.`), known: "Lo que sabemos", question: "Una pregunta", questions: "Preguntas",
    both: (known, questions, hour) => `Lo que sabemos${known > 1 ? `, ${known} veces,` : ""} y ${questions > 1 ? `preguntas, ${questions} veces` : "una pregunta"}, la última vez a las ${hour}.` },
  asked: (app) => ASKED[app] ?? phrase`Se sabe que preguntó por este cliente, no qué encontró.`,
  cell: (client, day, hour) => `${client}, ${day}, la última vez a las ${hour}`,
  logos: "Cada logo es un cliente.", today: "Hoy", before: "Días anteriores", after: "Días siguientes", every: (n) => `Ver los ${n} agentes`, all: (n) => `Ver los ${n} cambios`,
  tones: { all: "Todo", open: "Sin terminar", done: "Hecho", no: "No se hizo" }, which: "Cuáles se ven", search: "Un cliente, una persona, una tarea…", searchName: "Buscar en lo que han pedido cambiar", noMatch: "Nada con eso.",
  own: {
    title: "Lo que ha hecho tu agente", last: (when) => `La última vez, ${when}`, nothing: "Nada en los últimos 30 días", read: "Lo que ha consultado", asked: "Lo que ha pedido cambiar", note: "Quien administra ve esto mismo.",
    closed: "Ahora no se pueden conectar agentes desde aquí. Lo que hizo el tuyo sigue a la vista.",
    none: "Nada en los últimos 30 días, de los clientes que ves ahora. Lo que haga saldrá aquí, y quien administra también lo verá.",
    older: "Hay más de estos 30 días que no cabe aquí.", down: "No se ha podido leer qué ha hecho tu agente.",
  },
  everybody: {
    mode: "Lo que hacen los agentes", read: "Lo que han consultado", asked: "Lo que han pedido cambiar", note: "Solo salen los clientes que tú puedes ver.",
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
