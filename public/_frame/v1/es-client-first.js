// The first steps on a client's own page.
import { agree, clientText } from "./client-words.js";

const names = new Intl.ListFormat("es", { type: "conjunction" });
const actions = { leer: "ver", editar: "editar", borrar: "borrar" };
const action = ({ id, label }) => label ? label[0].toLowerCase() + label.slice(1).replace(/\bmis\b/g, "sus").replace(/\bmi\b/g, "su") : actions[id] ?? id;
const applications = apps => names.format(apps.map(app => `${app.label} (${names.format(app.actions.map(action))})`));
const page = "la página y los contactos";
export default {
  title: "Todavía no sabemos nada de ellos",
  count: n => n === 1 ? "Ya sabemos una cosa de ellos" : `Ya sabemos ${["", "", "dos", "tres", "cuatro", "cinco"][n] ?? n} cosas de ellos`,
  call: "¿A quién llamamos allí?", name: "Su nombre", role: "Qué hace allí", phone: "Su teléfono", save: "Guardar", saved: "Guardado. Lo lee quien ve lo que sabemos de ellos.",
  made: when => `Lo has creado ${when}`, logo: "Poner su logo", replace: "Cambiar su logo",
  starts: "Tu agente puede empezar por ti", give: "Dale una conversación con ellos: un correo, un chat o tus notas.",
  prompt: name => `Lee la conversación que te pego debajo. Propón hasta diez datos que convenga saber para trabajar con ${name}: quién aprueba, qué tono les gusta, cómo pagan. Una frase cada uno, con quién lo dijo y cuándo. Solo lo que siga siendo verdad dentro de unos meses.`,
  copy: "Copiar el encargo", copied: "Copiado", failed: "No se ha podido copiar. Selecciona el encargo y cópialo.", see: "Ver lo que propone",
  paste: "Pégalo en tu agente, con la conversación detrás. Lo que proponga sale aquí, y tú dices sí o no a cada cosa.",
  mine: "Prefiero escribirlo yo", agent: "Que empiece mi agente", none: "Todavía no hay propuestas.", check: "No se han podido leer las propuestas.",
  proposals: "No se guarda ninguno hasta que digas que sí", open: "Verlos uno a uno",
  known: "Lo primero que te han contado",
  example: count => count ? "Otra cosa que te hayan contado. Escríbela como se la dirías a un compañero." : "Lo primero que te hayan contado. Escríbelo como se lo dirías a un compañero.",
  easier: "Con un agente, esto sale de una conversación y tú solo dices sí o no.", connect: "Conectar el mío",
  empty: "Nadie ha apuntado nada todavía. ¿Sabes algo de esto?", cues: ["Quién aprueba", "Cuándo llamar", "Cómo pagan", "Lo que no les gusta"],
  another: "Apunta algo nuevo", write: "Apunta algo que haya que saber", change: "Cambiar el título",
  who: people => people.length ? `${agree("Lo veis", "La veis")} ${names.format(["tú", ...people])}` : "Quién ve esta página",
  hint: "Pulsa una cara para dar o quitar acceso a la página y los contactos.", granted: agree("Ya lo ve", "Ya la ve"), denied: agree("No lo ve", "No la ve"), all: clientText("Ve todos los clientes"), someone: "Alguien del equipo",
  project: "Por Plane", alsoProject: "También por Plane",
  throughPlane: people => `Según el último dato de Plane, ${names.format(people)} ${people.length === 1 ? "ve" : "ven"} ${page} por el proyecto. Aquí no se cambia.`,
  own: people => `Si eliges a ${names.format(people)}, ${people.length === 1 ? "tendrá una lista propia y dejará" : "tendrán listas propias y dejarán"} de seguir la de su puesto.`,
  opens: (people, apps) => `Si das acceso a ${names.format(people)}, ${people.length === 1 ? "podrá" : "podrán"} usar también ${names.format(apps.map(app => app.label))}.`,
  opened: apps => `También puede usar ${applications(apps)}.`,
  listed: (who, client) => `${client} ya está en la lista de ${who}.`,
  unlisted: (who, client) => `${client} ya no está en la lista de ${who}. Según el último dato de Plane, sigue viendo ${page} por el proyecto.`,
  gave: (who, client) => `${who} ya ve ${client}.`, took: (who, client) => `${who} deja de ver ${client}. Lo que escribió se queda.`,
  changed: "Algo ha cambiado. Comprueba quién lo ve antes de volver a pulsar.", unknown: "No se ha podido comprobar el cambio. Vuelve a abrir la página.",
  work: "El trabajo", campaigns: ["Su primera pieza", "Se sube en Campañas"], appointments: ["Su primera cita", "Se apunta en Citas"],
  tasks: "Sus tareas", plane: "Se ven en Tareas", link: "Falta unirlo a Plane",
};
