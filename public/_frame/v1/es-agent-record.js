// OikSys frame v1 · the Spanish text of what each agent has done (agent-record-view.js), in Mi perfil and in Administración.
import { catalogue, phrase } from "./client-words.js";
import { kindOf } from "./es-proposals.js";

const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} ${/^h?[ií](?![aeo])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);
const times = (n) => (n > 1 ? `, ${n} veces` : "");
const tasks = (n) => (n > 1 ? `${n} tareas` : "una tarea");
// What each change does. One that is not here has the words of its program: any of them can declare its own.
const TITLES = {
  "plane-tasks.finish": (clients, to, n) => `Terminar ${tasks(n)} de ${clients}`,
  "plane-tasks.handover": (clients, to, n) => `Pasar a ${to || "otra persona"} ${tasks(n)} de ${clients}`,
  "plane-tasks.copy": (clients) => `Copiar una pieza a ${clients}`,
  "appointments.move": (clients) => `Mover una cita de ${clients}`,
};
const nobody = "alguien sin nombre", first = (text) => text.replace(/^./, (letter) => letter.toUpperCase());

export default catalogue({
  list,
  of: (name) => `El agente de ${name || nobody}`,
  title: ({ change, purpose, app, clients, to, things = 1 }) => TITLES[change.split("@")[0]]?.(list(clients), to, things) ?? `${purpose ?? `Un cambio en ${app}`}: ${list(clients)}`,
  // `who`: the name of its person, or nothing when it is whoever looks.
  steps: {
    prepared: () => "Lo preparó", yes: ({ who }) => (who === null ? "Dijiste que sí" : `${first(who || nobody)} dijo que sí`), no: ({ who }) => (who === null ? "Dijiste que no" : `${first(who || nobody)} dijo que no`),
    waiting: ({ who }) => (who === null ? "Falta tu sí" : "Nadie ha dicho que sí todavía"), again: ({ who }) => (who === null ? "Falta otro sí tuyo" : "Falta otro sí"),
    off: ({ app }) => `No se hizo: ${app} no estaba activado para los agentes`, nobody: () => "Nadie dijo que sí",
    expired: () => "Caducó a las 24 horas", withdrawn: () => "Dejó de valer",
    doing: ({ things, made, change }) => (things > 1 ? `En marcha: ${kindOf(change).made(made, things)}` : "Aún no consta si se ha hecho"),
    done: ({ things, change }) => (things > 1 ? first(kindOf(change).made(things)) : "Hecho"),
    partly: ({ things, made, unknown, change }) => `A medias: ${kindOf(change).made(made, things)}${unknown ? `, y de ${unknown} no se sabe` : ""}`,
    refused: () => "No se hizo", unknown: ({ things }) => (things > 1 ? "No se sabe si se hicieron" : "No se sabe si se hizo"),
  },
  part: ({ name, things, made, unknown }) => `${name}: ${made} de ${things}${unknown ? `, y de ${unknown} no se sabe` : ""}`,
  // What was asked of an application says of whom, and never what there was.
  asked: (app, clients, n) => `Preguntó en ${app} por ${clients}${times(n)}`, more: (names, n) => `${names.join(", ")} y ${n} más`, everyone: (n) => phrase`Ver los ${n} clientes`,
  known: (client, n) => `Leyó lo que sabemos de ${client}${times(n)}`, questions: (client, n) => (n > 1 ? `Leyó preguntas sobre ${client}, ${n} veces` : `Leyó una pregunta sobre ${client}`),
  both: (client, n, m) => `Leyó lo que sabemos de ${client}${n > 1 ? `, ${n} veces,` : ""} y ${m > 1 ? `preguntas, ${m} veces` : "una pregunta"}`,
  last: (hour) => `La última, ${hour}`,
  days: (n) => (n === 1 ? "Ver un día más" : `Ver ${n} días más`),
  own: {
    title: "Lo que ha hecho", closed: "Ahora no se pueden conectar agentes desde aquí. Lo que hizo el tuyo sigue a la vista.",
    note: "De los últimos 30 días. De cada aplicación dice por qué clientes preguntó, no qué encontró. Quien administra también lo ve.",
    none: "Nada en los últimos 30 días, de los clientes que ves ahora. Lo que haga saldrá aquí, y quien administra también lo verá.",
    older: "Hay más de estos 30 días que no cabe aquí.", down: "No se ha podido leer qué ha hecho tu agente.",
  },
  everybody: {
    mode: "Lo que hacen los agentes", agent: "Agente", client: "Cliente", anyAgent: "Cualquier agente", anyClient: "Cualquier cliente",
    option: (person, agent) => `${person || "Alguien sin nombre"}: ${agent}`,
    note: "De los últimos 30 días, y solo de los clientes que tú puedes ver en cada aplicación. Dice por qué clientes preguntó cada agente, no qué encontró. Entre comillas va el nombre que dice tener.",
    none: ["Ningún agente ha hecho nada", "En los últimos 30 días, de los clientes que tú puedes ver en cada aplicación."], noMatch: "Nada de eso en los últimos 30 días.",
    older: "Hay más de estos 30 días que no cabe aquí. Elige un agente y un cliente para verlo.", down: "No se ha podido leer qué han hecho los agentes.",
  },
});
