// OikSys frame v1 · the Spanish text of a list of changes that an agent has prepared, in Inicio (proposals.js).
import { agree, catalogue, phrase } from "./client-words.js";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
const called = (name, other) => (name ? `«${name}»` : other);

// What each change is called. One that is not here has the last ones: any program can declare its own.
const KINDS = {
  // `each`: one thing in each part, so the ones of a client are one list, and each one says what became of it.
  "plane-tasks.finish": {
    each: true, label: "Tareas para terminar",
    title: (name, _clients, n) => (n === 1 ? `Terminar ${called(name, "una tarea")}` : `Terminar ${n} tareas`),
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea terminada", "tareas terminadas"),
    yes: (n) => (n === 1 ? "Terminar la tarea" : `Terminar las ${n} tareas`),
    will: (n, where) => `Al decir que sí, ${n === 1 ? "la tarea queda terminada" : `las ${n} tareas quedan terminadas`}${where} para todo el equipo, con tu nombre. Si hace falta, se ${n === 1 ? "vuelve" : "vuelven"} a abrir allí.`,
    doing: (made, all) => `Terminando las tareas: ${made} de ${all}.`,
    done: (n, where) => (n === 1 ? `Hecho. La tarea está terminada${where}.` : `Hecho. Las ${n} tareas están terminadas${where}.`),
    part: (made, all) => (made ? `${made === 1 ? "Se ha terminado 1 tarea" : `Se han terminado ${made} tareas`} de ${all}. Aquí ves cuáles.` : "No se ha terminado ninguna tarea."),
    outcomes: { done: "Terminada", differs: "Terminada", unknown: "No se sabe si se terminó. Míralo antes de repetirla", none: "Sin terminar" },
  },
  "plane-tasks.handover": {
    each: true, label: "Tareas para pasar", to: (name) => `Para ${name}`,
    title: (name, _clients, n) => (n === 1 ? `Pasar ${called(name, "una tarea")}` : `Pasar ${n} tareas`),
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea pasada", "tareas pasadas"),
    yes: (n) => (n === 1 ? "Pasar la tarea" : `Pasar las ${n} tareas`),
    will: (n, where) => `Al decir que sí, ${n === 1 ? "la tarea deja de ser tuya y pasa" : `las ${n} tareas dejan de ser tuyas y pasan`}${where} a quien ves aquí, con tu nombre.`,
    doing: (made, all) => `Pasando las tareas: ${made} de ${all}.`,
    done: (n, where) => (n === 1 ? `Hecho. La tarea ya es de esa persona${where}.` : `Hecho. Las ${n} tareas ya son de quien ves aquí${where}.`),
    part: (made, all) => (made ? `${made === 1 ? "Se ha pasado 1 tarea" : `Se han pasado ${made} tareas`} de ${all}. Aquí ves cuáles.` : "No se ha pasado ninguna tarea."),
    outcomes: { done: "Pasada", differs: "Pasada", unknown: "No se sabe si se pasó. Míralo antes de repetirla", none: "Sigue siendo tuya" },
  },
  "mail.reply": {
    app: "Buzón", icon: "mail", label: "Respuesta preparada", title: subject => subject,
    to: "Para", from: "Desde", words: "Tu respuesta", check: { passed: "Firma válida del dominio", failed: "La firma no es válida", unknown: "Remitente sin comprobar" },
    yes: () => "Enviar respuesta", will: () => "Solo se enviará a esta dirección, sin copias ni adjuntos.",
    received: "Mensaje recibido el",
    offline: reply => reply.received ? "El envío no estaba conectado al preparar esta respuesta. Descártala, conecta el envío en Buzón y pide otra."
      : "Falta la fecha del mensaje original. Descarta esta respuesta y pide otra.",
    doing: () => "Enviando la respuesta…", done: () => "Tu servidor de correo ha aceptado la respuesta.",
    part: () => "No se ha enviado la respuesta.", again: "",
    unknown: "No sabemos si salió. No se volverá a enviar. Compruébalo en tu correo.",
    changed: "El mensaje o la conexión del buzón han cambiado.", access: "Ya no tienes acceso o tu agente se ha desconectado.",
    stopped: "Comprueba la conexión en Buzón.",
  },
  "appointments.move": {
    app: "Citas", icon: "calendar", label: "Cambio de cita propuesto", title: (when) => when ? `Mover la cita ${when}` : "Mover una cita",
    things: () => "Citas", made: (n) => n ? "Cita movida" : "Cambio de cita", yes: () => "Mover la cita",
    will: () => "El cambio quedará a tu nombre. Puedes volver a mover la cita en Citas.",
    doing: () => "Moviendo la cita…", done: () => "Cita movida.", part: (n) => n ? "Cita movida." : "No se ha podido mover la cita.", again: "",
    outcomes: { done: "Movida", differs: "La cita ha cambiado", unknown: "Comprueba en Citas si se ha movido", none: "Sin mover" },
  },
  "plane-tasks.copy": {
    label: "Copia preparada", compares: true,
    starts: "Las copias empiezan de cero: no llevan la fecha del original, ni su estado, su prioridad, sus archivos, sus comentarios o el texto de sus pasos.",
    title: (name, n) => phrase`Copiar ${called(name, "una pieza")} a ${n} ${n === 1 ? phrase`cliente` : phrase`clientes`}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea creada", "tareas creadas"),
    yes: (n) => (n === 1 ? "Crear la tarea" : `Crear las ${n} tareas`),
    will: (n, where) => `Al decir que sí, OikSys crea ${n === 1 ? "esta tarea" : `estas ${n} tareas`}${where}, con tu nombre. No puede deshacerlo: si luego te sobra algo, lo borras allí.`,
    doing: (made, all) => `Creando las tareas: ${made} de ${all}.`,
    done: (n, where) => (n === 1 ? `Hecho. La tarea está${where}.` : `Hecho. Las ${n} tareas están${where}.`),
    part: (made, all) => (made ? `Se ${made === 1 ? "ha creado 1 tarea" : `han creado ${made} tareas`} de ${all}. Aquí ves cuáles.` : "No se ha creado ninguna tarea."),
    outcomes: { done: "Creada", differs: "Creada, pero no la llevan esas personas. Revísala", unknown: "No se sabe si se creó. Búscala antes de repetirla", none: "No creada" },
  },
};
const OTHER = {
  label: "Cambios preparados",
  title: (name, n) => phrase`${called(name, "Cambios")} en ${n} ${n === 1 ? phrase`cliente` : phrase`clientes`}`,
  things: (n) => count(n, "cambio", "cambios"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "cambio hecho", "cambios hechos"),
  yes: (n) => (n === 1 ? "Hacer el cambio" : `Hacer los ${n} cambios`),
  will: (n, where) => `Al decir que sí, OikSys hace ${n === 1 ? "este cambio" : `estos ${n} cambios`}${where}, con tu nombre. No puede deshacerlo.`,
  doing: (made, all) => `Haciendo los cambios: ${made} de ${all}.`,
  done: (n) => (n === 1 ? "Hecho." : `Hecho. Están los ${n} cambios.`),
  part: (made, all) => (made ? `Se ${made === 1 ? "ha hecho 1 cambio" : `han hecho ${made} cambios`} de ${all}. Aquí ves cuáles.` : "No se ha hecho ningún cambio."),
  outcomes: { done: "Hecho", differs: "Hecho, pero no como estaba previsto. Revísalo", unknown: "No se sabe si se hizo. Míralo antes de repetirlo", none: "No hecho" },
};

export const kindOf = (operation) => KINDS[operation.split("@")[0]] ?? OTHER;
export default catalogue({
  list,
  where: (program) => (program ? ` en ${program}` : ""),
  by: "Lo preparó", when: (who, at) => `${who} · ${at}`,
  running: "En marcha", over: "Terminado", half: "Sin terminar",
  progress: (made, all) => `${made} de ${all}`,
  nobody: "Sin nadie", noDay: "Sin fecha", until: (day) => `Para ${day}`,
  words: "Texto", hidden: phrase`${agree("Un", "Una")} cliente que ya no ves`,
  compared: phrase`Lo subrayado cambia de ${agree("un", "una")} cliente a ${agree("otro", "otra")}.`,
  // What does not go to the other side.
  without: {
    name: "Lo que no va",
    person: (who, title, alone) => (title ? `${who} no está en ese proyecto: «${title}» queda ${alone ? "sin nadie" : "con las demás personas"}.` : `${who} no está en ese proyecto.`),
    label: (name) => `La etiqueta «${name}» no existe allí.`,
    pictures: (n) => (n === 1 ? "La imagen del texto." : `Las ${n} imágenes del texto.`),
    mentions: (n) => (n === 1 ? "Una mención a alguien que no está allí." : `${n} menciones a personas que no están allí.`),
    links: (n) => (n === 1 ? "Un enlace que solo sirve en el proyecto de origen." : `${n} enlaces que solo sirven en el proyecto de origen.`),
  },
  // The company can turn a program off for every agent. What was prepared is seen, and nobody can say yes to it.
  off: { label: (program) => `${program ?? "Programa"} desactivado para agentes`, note: (program) => `La empresa ha desactivado ${program ?? "este programa"} para los agentes. La lista queda pendiente hasta que caduque.` },
  // The yes is already kept. For a few seconds nothing begins, and it can be taken back.
  held: "Has dicho que sí. Empieza dentro de un momento.", undo: "Deshacer",
  alone: "Puedes cerrar esta página: sigue sin ti.",
  states: { done: "Hecho", stopped: "Parado", stopping: "Comprobando", waiting: "En marcha", next: "En espera" },
  // Why it waits, and it goes on by itself.
  waits: { program_off: (program) => `La empresa ha desactivado ${program ?? "este programa"} para los agentes. Seguirá sin que hagas nada cuando lo active.`, no_key: (program) => `Falta tu cuenta${program ? ` de ${program}` : ""}. Conéctala en «Tareas» y seguirá sin que digas nada más.`, unavailable: (program) => `${program ?? "El programa"} no responde. Se vuelve a intentar sin que hagas nada.` },
  // Why it stopped.
  stops: {
    appointment_moved: "Alguien ya ha cambiado el día o la hora de la cita.", appointment_cancelled: "Alguien ha anulado la cita.",
    appointment_arrived: "Ya se ha apuntado la llegada.", past_slot: "La hora propuesta ya ha pasado.",
    slot_taken: "Alguien ha apuntado otra cita a esa hora. Pide a tu agente que prepare el cambio de nuevo si quieres que coincidan.",
    client: phrase`Ya no tienes permiso para esto en ${agree("este", "esta")} cliente, así que no se ha seguido.`, access: "Ya no tienes el permiso, o el agente ya no está conectado, así que no se ha seguido.",
    program_off: (program) => `La empresa desactivó ${program ?? "este programa"} para los agentes y no se ha podido terminar en un día.`, late: "No se ha podido terminar en un día.", unavailable: (program) => `${program ?? "El programa"} no ha respondido en un día.`, no_key: (program) => `Tu cuenta${program ? ` de ${program}` : ""} ha estado un día sin conectar.`,
    cannot_receive: "Esa persona ya no puede recibirla.", changed: "Algo ha cambiado después de prepararlo. No se ha hecho lo que no habías visto.", other: (program) => `${program ?? "El programa"} no lo ha aceptado.`,
  },
  again: "Para lo que falta, pide a tu agente que lo prepare otra vez solo con eso.",
  discard: "Descartar", understood: "Entendido", busy: "Un momento…",
  problems: {
    reply: "Escribe la respuesta en texto sencillo, sin caracteres ocultos y con un máximo de 2048 caracteres.",
    changed: "Algo ha cambiado desde que lo abriste, y no se ha hecho nada. Esto es lo que hay ahora: míralo antes de decidir.",
    begun: "Ya había empezado, así que no se ha podido deshacer. Esto es lo que hay.",
    unsent: "No se sabe si ha llegado tu respuesta. Puedes repetirla: nada se hace dos veces.",
  },
});
