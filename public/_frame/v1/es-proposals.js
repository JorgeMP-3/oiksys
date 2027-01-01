// OikSys frame v1 · the Spanish text of a list of changes that an agent has prepared, in Inicio (proposals.js).
import { quoted } from "./agent-reads.js";
import { agree, catalogue, phrase } from "./client-words.js";

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// A few are said in words, as a person would.
const FEW = ["", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], few = (n) => FEW[n] || String(n);
const first = (text) => text.replace(/^./, (letter) => letter.toUpperCase());
const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
const called = (name, other) => (name ? `«${name}»` : other);

// What each change is called. One that is not here has the last ones: any program can declare its own.
// `title(name, clients, n, people)`: the clients and the people by their names. `outcomes`: what became of each thing, and what to do about it.
// How what goes to one person or place ended, before anything else of its line: what is over is not taken for what still waits.
const ENDS = { done: "Enviado", none: "No enviado", unknown: "No se sabe si salió" };
// How a letter ended if the provider of the mailbox asked its person before it left, or if the mailbox went before it.
const ASKED = { mailbox_gone: "Esperaba tu sí, y se borró al desconectarse tu correo. En Buzón verás cuándo y por qué.", denied: "Has respondido que no a la pregunta de tu correo.", question_over: "La pregunta de tu correo ya no valía. Pide a tu agente que lo prepare otra vez." };
// It is the agent's change that is complete. The appointment may still be days away.
const MOVED = "Cita movida", BOOKED = "Cita apuntada", UNFINISHED = "Sin terminar";
const KINDS = {
  // `each`: one thing in each part, so the ones of a client are one list, and each one says what became of it.
  "plane-tasks.finish": {
    each: true, label: "Tareas para terminar",
    title: (name, _clients, n) => (n === 1 ? `Terminar ${called(name, "una tarea")}` : `Terminar ${few(n)} tareas`),
    asks: (n, where) => `Tu agente propone terminar ${n === 1 ? "una tarea" : `${few(n)} tareas`}${where}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea terminada", "tareas terminadas"),
    yes: (n) => (n === 1 ? "Terminar la tarea" : `Terminar las ${few(n)} tareas`),
    will: (n, where) => (n === 1 ? `Queda terminada${where} para todo el equipo, con tu nombre. Si hace falta, se vuelve a abrir allí.` : `Quedan terminadas${where} para todo el equipo, con tu nombre. Si hace falta, se vuelven a abrir allí.`),
    doing: (made, all, where) => (made ? `${made} de ${all} tareas ya están terminadas` : `Terminando ${all === 1 ? "la tarea" : `las ${few(all)} tareas`}${where}`),
    done: (n) => (n === 1 ? "La tarea está terminada" : `Las ${few(n)} tareas están terminadas`),
    part: (made, all) => (made ? `Se ha quedado en ${made} de ${all} tareas` : `No se ha terminado ninguna tarea`),
    outcomes: { done: ["Terminada"], differs: ["Terminada"], unknown: ["No se sabe", "Míralo antes de repetirla"], none: ["Sin terminar"] },
  },
  "plane-tasks.handover": {
    each: true, label: "Tareas para pasar", to: (name) => `Para ${name}`,
    title: (name, _clients, n, people) => `Pasar ${n === 1 ? called(name, "una tarea") : `${few(n)} tareas`}${people.length === 1 ? ` a ${people[0]}` : ""}`,
    asks: (n, where) => `Tu agente propone pasar ${n === 1 ? "una tarea tuya" : `${few(n)} tareas tuyas`}${where}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea pasada", "tareas pasadas"),
    yes: (n) => (n === 1 ? "Pasar la tarea" : `Pasar las ${few(n)} tareas`),
    will: (n, where) => (n === 1 ? `Deja de ser tuya y pasa${where} a quien ves aquí, con tu nombre.` : `Dejan de ser tuyas y pasan${where} a quien ves aquí, con tu nombre.`),
    doing: (made, all, where) => (made ? `${made} de ${all} tareas ya están pasadas` : `Pasando ${all === 1 ? "la tarea" : `las ${few(all)} tareas`}${where}`),
    done: (n) => (n === 1 ? "La tarea ya no es tuya" : `Las ${few(n)} tareas ya no son tuyas`),
    part: (made, all) => (made ? `Se ha quedado en ${made} de ${all} tareas` : "No se ha pasado ninguna tarea"),
    outcomes: { done: ["Pasada"], differs: ["Pasada"], unknown: ["No se sabe", "Míralo antes de repetirla"], none: ["Sigue siendo tuya"] },
  },
  "plane-tasks.reschedule": {
    each: true, label: "Tareas para cambiar de día",
    title: (name, _clients, n) => `Cambiar de día ${n === 1 ? called(name, "una tarea") : `${few(n)} tareas`}`,
    asks: (n, where) => `Tu agente propone cambiar de día ${n === 1 ? "una tarea tuya" : `${few(n)} tareas tuyas`}${where}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea cambiada de día", "tareas cambiadas de día"),
    yes: (n) => (n === 1 ? "Cambiar el día" : `Cambiar de día las ${few(n)} tareas`),
    will: (n, where) => `Solo cambia ${n === 1 ? "su día" : "el día de cada una"}${where}, con tu nombre. Lo demás queda igual.`,
    doing: (made, all, where) => (made ? `${made} de ${all} tareas ya tienen su nuevo día` : `Cambiando el día ${all === 1 ? "de la tarea" : `de las ${few(all)} tareas`}${where}`),
    done: (n) => (n === 1 ? "La tarea ya tiene su nuevo día" : `Las ${few(n)} tareas ya tienen su nuevo día`),
    part: (made, all) => (made ? `Se ha quedado en ${made} de ${all} tareas` : "No se ha cambiado ningún día"),
    outcomes: { done: ["Cambiada"], differs: ["Cambiada"], unknown: ["No se sabe", "Míralo antes de repetirla"], none: ["Sin cambiar"] },
  },
  // One new thing for somebody, whose words are of the person who says yes (own-words.js).
  "plane-tasks.give": {
    each: true, label: "Tarea para otra persona", to: (name) => `Para ${name}`,
    title: (name, _clients, _n, people) => `Una tarea para ${people[0] || "otra persona"}${name ? `: «${name}»` : ""}`, when: (day) => (day ? `Para ${day}` : "Sin fecha"),
    has: "La tendrá en su Inicio", title_: "Tarea", text: "Texto, si hace falta",
    asks: (_n, where) => `Tu agente propone poner una tarea${where}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n) => (n ? "Tarea puesta" : "Tarea nueva"),
    yes: () => "Poner la tarea", will: (_n, where) => `Se crea${where} con tu nombre. OikSys no puede deshacerlo después: si sobra, se borra allí.`,
    doing: (_made, _all, where) => `Poniendo la tarea${where}`, done: (_n, where) => `La tarea está${where || " puesta"}`,
    part: (_made, _all, what) => (what === "unknown" ? "No se sabe si la tarea está puesta" : "No se ha puesto la tarea"),
    outcomes: { done: ["Puesta"], differs: ["Puesta", "No la lleva esa persona. Revísala"], unknown: ["No se sabe", "Búscala antes de repetirla"], none: ["No está"] },
    // The same one when its person wanted it for themselves.
    own: {
      label: "Tarea para ti", you: "Para ti", to: () => "Para ti", title: (name) => `Una tarea para ti${name ? `: «${name}»` : ""}`, has: "La tendrás en tu Inicio",
      asks: (_n, where) => `Tu agente propone apuntarte una tarea${where}`, made: (n) => (n ? "Tarea apuntada" : "Tarea nueva"), yes: () => "Apuntar la tarea",
      doing: (_made, _all, where) => `Apuntando la tarea${where}`, done: (_n, where) => `Tu tarea está${where || " apuntada"}`,
      part: (_made, _all, what) => (what === "unknown" ? "No se sabe si la tarea está apuntada" : "No se ha apuntado la tarea"),
      outcomes: { done: ["Apuntada"], differs: ["Apuntada", "No la llevas tú. Revísala"], unknown: ["No se sabe", "Búscala antes de repetirla"], none: ["No está"] },
    },
  },
  "mail.reply": {
    app: "Buzón", icon: "mail", label: "Respuesta preparada", title: subject => subject,
    // Two answers to the same letter are told apart by their words, and the same words for two letters by when each one came.
    ends: { ...ENDS, done: "Enviada", none: "No enviada" }, line: text => text && quoted(text),
    to: "Para", from: "Desde", words: "Tu respuesta", check: { passed: "Firma válida del dominio", failed: "La firma no es válida", unknown: "Remitente sin comprobar" },
    forged: "La firma de este correo no es válida. Puede que no lo haya enviado quien dice. Compruébalo por teléfono antes de contestar.",
    yes: () => "Enviar respuesta", will: () => "Solo se enviará a esta dirección, sin copias ni adjuntos.",
    received: "Mensaje recibido el",
    answered: { sent: on => `Ya respondiste a este mensaje el ${on}. Si envías esta, recibirá dos.`, maybe: on => `Puede que ya respondieras a este mensaje el ${on}. No sabemos si salió. Compruébalo antes en tu correo.`,
      outside: () => "Ya respondiste a este mensaje desde tu correo. Si envías esta, recibirá dos." },
    already: "Ya habías respondido a ese mensaje después de prepararse esta. Si quieres enviar otra, pídela de nuevo.",
    offline: reply => reply.received ? "El envío no estaba conectado al preparar esta respuesta. Descártala, conecta el envío en Buzón y pide otra."
      : "Falta la fecha del mensaje original. Descarta esta respuesta y pide otra.",
    doing: () => "Enviando la respuesta…", done: () => "Tu servidor de correo ha aceptado la respuesta.",
    part: () => "No se ha enviado la respuesta.",
    unknown: "No sabemos si salió. No se volverá a enviar. Compruébalo en tu correo.",
    changed: "El mensaje o la conexión del buzón han cambiado.", access: "Ya no tienes acceso o tu agente se ha desconectado.",
    stopped: "Comprueba la conexión en Buzón.", why: { address_refused: "Tu servidor de correo no acepta esa dirección.", ...ASKED },
  },
  "appointments.move": {
    app: "Citas", icon: "calendar", label: "Cambio de cita propuesto", title: (when) => when ? `Mover la cita ${when}` : "Mover una cita",
    asks: () => "Tu agente propone mover una cita", ends: { done: MOVED, unknown: UNFINISHED },
    things: () => "Citas", made: (n) => n ? MOVED : "Cambio de cita", yes: () => "Mover la cita",
    will: () => "El cambio quedará a tu nombre. Puedes volver a mover la cita en Citas.",
    doing: () => "Moviendo la cita", done: () => MOVED, part: (n) => n ? MOVED : "No se ha podido mover la cita",
    outcomes: { done: ["Movida"], differs: ["La cita ha cambiado"], unknown: ["No se sabe", "Comprueba en Citas si se ha movido"], none: ["Sin mover"] },
  },
  "appointments.make": {
    app: "Citas", icon: "calendar", label: "Cita propuesta", title: (when) => when ? `Cita ${when}` : "Una cita nueva",
    asks: () => "Tu agente propone apuntar una cita", ends: { done: BOOKED, unknown: UNFINISHED },
    things: () => "Citas", made: (n) => n ? BOOKED : "Cita nueva", yes: () => "Apuntar la cita",
    will: () => "Quedará a tu nombre. Puedes moverla o anularla en Citas.",
    doing: () => "Apuntando la cita", done: () => BOOKED, part: (n) => n ? BOOKED : "No se ha podido apuntar la cita",
    outcomes: { done: ["Apuntada"], differs: ["La cita ha cambiado"], unknown: ["No se sabe", "Comprueba en Citas si está apuntada"], none: ["Sin apuntar"] },
  },
  "plane-tasks.copy": {
    label: "Copia preparada", compares: true,
    starts: "Las copias empiezan de cero: no llevan la fecha del original, ni su estado, su prioridad, sus archivos, sus comentarios o el texto de sus pasos.",
    title: (name, clients) => (clients.length === 1 ? [name || "Una pieza", clients[0]].filter(Boolean).join(", para ") : phrase`${name || "Una pieza"}, para ${few(clients.length)} clientes más`),
    asks: (n, where) => `Tu agente propone crear ${n === 1 ? "una tarea" : `${few(n)} tareas`}${where}`,
    things: (n) => count(n, "tarea", "tareas"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "tarea creada", "tareas creadas"),
    yes: (n) => (n === 1 ? "Crear la tarea" : `Crear las ${few(n)} tareas`),
    will: (n, where) => `Se ${n === 1 ? "crea" : "crean"}${where} con tu nombre. OikSys no puede deshacerlo después: lo que sobre se borra allí.`,
    doing: (made, all, where) => (made ? `${made} de ${all} tareas ya están${where || " creadas"}` : `Creando ${all === 1 ? "la tarea" : `las ${few(all)} tareas`}${where}`),
    done: (n, where) => (n === 1 ? `La tarea está${where || " creada"}` : `Las ${few(n)} tareas están${where || " creadas"}`),
    part: (made, all) => (made ? `Se ha quedado en ${made} de ${all} tareas` : "No se ha creado ninguna tarea"),
    outcomes: { done: ["Creada"], differs: ["Creada", "No la llevan esas personas. Revísala"], unknown: ["No se sabe", "Búscala antes de repetirla"], none: ["No está"] },
  },
};
const OTHER = {
  label: "Cambios preparados",
  title: (name, clients) => (clients.length === 1 ? [name || "Cambios", clients[0]].filter(Boolean).join(", en ") : phrase`${name || "Cambios"}, en ${few(clients.length)} clientes`),
  asks: (n, where) => `Tu agente propone ${n === 1 ? "un cambio" : `${few(n)} cambios`}${where}`,
  things: (n) => count(n, "cambio", "cambios"), made: (n, all = n) => (n === all ? "" : `${n} de `) + count(all, "cambio hecho", "cambios hechos"),
  yes: (n) => (n === 1 ? "Hacer el cambio" : `Hacer los ${few(n)} cambios`),
  will: (n, where) => `Se ${n === 1 ? "hace" : "hacen"}${where} con tu nombre. OikSys no puede deshacerlo después.`,
  doing: (made, all) => (made ? `${made} de ${all} cambios ya están hechos` : `Haciendo ${all === 1 ? "el cambio" : `los ${few(all)} cambios`}`),
  done: (n) => (n === 1 ? "El cambio está hecho" : `Los ${few(n)} cambios están hechos`),
  part: (made, all) => (made ? `Se ha quedado en ${made} de ${all} cambios` : "No se ha hecho ningún cambio"),
  outcomes: { done: ["Hecho"], differs: ["Hecho", "No como estaba previsto. Revísalo"], unknown: ["No se sabe", "Míralo antes de repetirlo"], none: ["No hecho"] },
};

/** A message for somebody of the company, that leaves by its bot (oiksys.telegram.v1, section 5). `where`, how they are called, is null for whoever is not told it, as an agent: what became of it is said without a name. */
const personKind = ({ program, where, they = where ?? "Esa persona", them = where ?? "esa persona" }) => ({
  app: program, icon: "chat", label: "Mensaje preparado", title: () => `Mensaje para ${where}`,
  program: `Por ${program}, desde el bot de la empresa`, words: "Tu mensaje", says: (from) => `${from} te escribe:`,
  yes: () => "Enviar mensaje", will: () => "Saldrá una sola vez, con tu nombre. OikSys no puede borrarlo después.",
  ends: ENDS, line: (text) => [text && quoted(text), program].filter(Boolean).join(" · "),
  doing: () => "Enviando el mensaje…", done: () => `Enviado a ${them} por ${program}.`, part: () => "No se ha enviado el mensaje.",
  unknown: `No sabemos si salió. No se volverá a enviar. Pregunta a ${them} si lo tiene.`,
  changed: "Algo ha cambiado después de prepararlo. Pídelo de nuevo.",
  access: "Ya no tienes acceso o tu agente se ha desconectado.", stopped: `${program} no lo ha aceptado.`,
  why: {
    not_linked: `${they} ya no tiene enlazado su ${program}. Escríbele por otro lado.`,
    cannot_receive: `${they} ya no está en la empresa, ya no usa ${program} o ha cambiado de nombre.`,
    sender_name: "Tu nombre ha cambiado o se confunde con el de otra persona, y no se sabría quién escribe. Díselo a quien administra.",
    not_ready: "El bot de la empresa no funciona. Díselo a quien administra.",
    program_off: `La empresa ha desactivado ${program} para los agentes.`,
    try_later: `${program} ha recibido demasiadas peticiones. Pídelo de nuevo dentro de un rato.`, unavailable: `${program} no responde. Pídelo de nuevo más tarde.`,
  },
});
/** A message for a program of outside. Its names come from the card of that program and, `account` and `where`, from what others wrote there: always between «». Neither is in what became of it. */
export const messageKind = ({ program, from, account, where }) => (from ? personKind({ program, where }) : {
  app: program, icon: "chat", label: "Mensaje preparado", title: () => `Mensaje para ${quoted(where)}`,
  // Without a name, OikSys does not know whose account it is: somebody may have come in where a colleague had left theirs open.
  program: account ? `En ${program}, con tu cuenta` : `En ${program}`, words: "Tu mensaje",
  yes: (_, calls, everybody) => (everybody ? "Enviar y avisar a todo el mundo" : calls ? "Enviar y avisar" : "Enviar mensaje"),
  will: () => `Saldrá una sola vez, con ${account ? "tu nombre" : `el nombre de la cuenta con la que entraste en ${program}`}. OikSys no puede borrarlo después.`,
  // The words that call one person or a group are codes of the program, and nothing here says whose they are.
  calls: (words, everybody) => `${list(words.map(quoted))} ${words.length === 1 ? "avisa" : "avisan"} ${everybody ? `a todas las personas de ${quoted(where)}` : `a una persona o a un grupo de ${program}. Aquí no se ve a quién`}.`,
  // In the list: the words, because two messages for the same place are told apart by them.
  ends: ENDS, line: (text) => [text && quoted(text), program].filter(Boolean).join(" · "),
  doing: () => "Enviando el mensaje…", done: () => `Enviado. Ya está en ${program}.`, part: () => "No se ha enviado el mensaje.",
  unknown: `No sabemos si salió. No se volverá a enviar. Compruébalo en ${program}.`,
  changed: "Algo ha cambiado después de prepararlo: el nombre de ese sitio, si es tuyo o la cuenta. Pídelo de nuevo.",
  access: "Ya no tienes acceso o tu agente se ha desconectado.", stopped: `${program} no lo ha aceptado.`,
  why: {
    reconnect: `${program} ya no acepta la conexión de tu cuenta. Conéctala otra vez en «${program}», en el menú, y pídelo de nuevo.`,
    not_connected: `Tu cuenta de ${program} no está conectada. Conéctala en «${program}», en el menú, y pídelo de nuevo.`,
    action_closed: `La empresa no tiene activada esta acción de ${program}. La activa quien administra, en «Programas para agentes».`,
    program_off: `La empresa ha desactivado ${program} para los agentes.`,
    try_later: `${program} ha recibido demasiadas peticiones. Pídelo de nuevo dentro de un rato.`, unavailable: `${program} no responde. Pídelo de nuevo más tarde.`,
  },
});
/** A new letter. A contact has the name that the team wrote. Whoever only wrote gave their own, so in the list and in the title they are their address. */
export const letterKind = ({ to, contact, wrote, why }) => ({
  app: "Buzón", icon: "mail", label: "Correo preparado", title: () => (why === "client" || !(contact ?? to) ? "Correo para alguien que ya no ves" : `Correo para ${contact ? `${contact.name}, de ${contact.client.name}` : to}`),
  // Two for the same person are told apart by their subject and by how they begin.
  ends: ENDS, line: (subject, text) => [subject, text && quoted(text)].filter(Boolean).join(" · "),
  to: "Para", from: "Desde", subject: "Asunto", words: "Tu correo", check: KINDS["mail.reply"].check, forged: KINDS["mail.reply"].forged,
  card: ({ role, client }) => first([role, `en la ficha de ${client.name}`].filter(Boolean).join(", ")),
  before: "Su dirección cuando se preparó",
  wrote: (name) => `Te escribió${name ? ` como ${quoted(name)}` : ""} el`, known: ({ name, client, also }) => (also.length ? `Es la dirección de varios contactos: ${[{ name, client }, ...also].map((one) => `${one.name}, de ${one.client.name}`).join("; ")}.` : `Es la dirección de ${name} en la ficha de ${client.name}.`),
  repeats: { sent: (on) => `Un correo igual ya salió hacia esta dirección el ${on}. Si envías este, recibirá dos.`, maybe: (on) => `Puede que un correo igual ya saliera hacia esta dirección el ${on}. No sabemos si salió. Compruébalo antes en tu correo.` },
  stranger: phrase`No está en la ficha de ${agree("ningún", "ninguna")} cliente que veas.`,
  yes: () => "Enviar correo", will: () => "Saldrá una sola vez, solo a esta dirección, sin copias ni adjuntos.",
  offline: () => "El envío de tu buzón no estaba conectado al prepararlo. Descártalo, conéctalo en Buzón y pídelo otra vez.",
  doing: () => "Enviando el correo…", done: () => "Tu servidor de correo ha aceptado el correo.", part: () => "No se ha enviado el correo.",
  unknown: "No sabemos si salió. No se volverá a enviar. Compruébalo en tu correo.",
  changed: contact ? "La conexión de tu buzón ha cambiado. Pídelo otra vez." : "El mensaje o la conexión del buzón han cambiado. Pídelo otra vez.",
  access: "Ya no tienes acceso o tu agente se ha desconectado.", stopped: "Comprueba la conexión en Buzón.",
  why: {
    contact: contact ? `Los datos de ${contact.name} han cambiado en la ficha de ${contact.client.name}, o ya no está. Míralo y pide el correo otra vez.` : "Los datos de ese contacto han cambiado, o ya no está. Míralo y pide el correo otra vez.",
    interrupted: "Se cortó a medias.",
    client: phrase`Ya no ves a ${agree("ese", "esa")} cliente, así que no puede salir.`,
    address_refused: contact ? "Tu servidor de correo no acepta esa dirección. Compruébala en la ficha." : "Tu servidor de correo no acepta esa dirección.",
    has_key: "Llevaba dentro la clave de tu buzón. Quítala y pídelo otra vez.",
    reconnect: "Tu correo ha rechazado la clave. Conéctalo otra vez en Buzón.", unavailable: "Tu servidor de correo no responde. Pídelo otra vez más tarde.",
    program_off: "La empresa ha desactivado Buzón para los agentes.", ...ASKED,
  },
});
// Without the letter in front, as when what stopped it is told, nobody is named.
KINDS["mail.write"] = letterKind({ to: null, contact: null, wrote: null, why: null });
/** `own`: what is prepared is for the person themselves, and nobody was named. */
export const kindOf = (operation, own = false) => { const kind = KINDS[operation.split("@")[0]] ?? OTHER; return own && kind.own ? { ...kind, ...kind.own } : kind; };
export default catalogue({
  list,
  where: (program) => (program ? ` en ${program}` : ""),
  running: "En marcha", refusing: "No se va a enviar", over: "Terminado", half: UNFINISHED,
  many: (n, things) => (FEW[n] ? first(things.replace(String(n), n === 1 && things.endsWith("o") ? "un" : FEW[n])) : things),
  nobody: "Sin nadie", noDay: "Sin fecha", until: (day) => `Para ${day}`,
  // The day that it has, or null, and the new one, as it is read before the yes and after it.
  moves: (was, due) => `${was ? (was.startsWith("el ") ? "Del " + was.slice(3) : `De ${was},`) : "Sin fecha. Pasa"} ${due.startsWith("el ") ? "al " + due.slice(3) : "a " + due}`,
  labelled: (names) => (names.length === 1 ? `Etiqueta «${names[0]}»` : `Etiquetas ${list(names.map((name) => `«${name}»`))}`), hidden: phrase`${agree("Un", "Una")} cliente que ya no ves`,
  compared: phrase`Lo subrayado cambia de ${agree("un", "una")} cliente a ${agree("otro", "otra")}.`,
  // What does not go to the other side.
  without: {
    name: "No se copia", other: "No va",
    person: (who) => `${who} no está en ese proyecto`,
    label: (name) => `La etiqueta «${name}» no existe allí.`,
    pictures: (n) => (n === 1 ? "La imagen del texto." : `Las ${n} imágenes del texto.`),
    mentions: (n) => (n === 1 ? "Una mención a alguien que no está allí." : `${n} menciones a personas que no están allí.`),
    links: (n) => (n === 1 ? "Un enlace que solo sirve en el proyecto de origen." : `${n} enlaces que solo sirven en el proyecto de origen.`),
  },
  // The company can turn a program off for every agent. What was prepared is seen, and nobody can say yes to it.
  off: { label: (program) => `${program ?? "Programa"} desactivado para agentes`, note: (program) => `La empresa ha desactivado ${program ?? "este programa"} para los agentes. Queda pendiente hasta que caduque.` },
  // The provider of a mailbox asks its person before a letter of an agent leaves. What it asks, and the answers, come in its words.
  question: { label: (name) => `${name} te pregunta`, before: (name) => `Aún no se ha enviado. ${name} te pregunta antes.`, title: (name) => `${name} pregunta`,
    cut: (name) => `La pregunta de ${name} no se ve entera aquí. Por eso no puedes permitirlo para siempre.`,
    said: (name, label) => `A ${name} le has respondido «${label}».`, how: (at) => `Si lo permites, saldrá una sola vez, tal como lo has aprobado. Si no respondes, caducará ${at ? `${at} ` : ""}sin enviarse.`,
    // What an answer that lasts is for, by its own words, and what it does not change.
    lasts: (name, labels) => `Si eliges ${list(labels.map((one) => `«${one}»`)).replace(/ y (?=«[^»]*»$)/, " o ")}, ${name} dejará de preguntarte por eso. Cada correo seguirá esperando tu «Enviar» en Inicio.` },
  // A letter that waited when somebody else ended the mailbox: nothing of it is left but this.
  wiped: { reply: "Una respuesta que esperaba tu sí", letter: "Un correo que esperaba tu sí" },
  // The yes is already kept. For a few seconds nothing begins, and it can be taken back.
  held: "Has dicho que sí", soon: "Empieza dentro de un momento.", heldNote: "Aún no se ha tocado nada.", undo: "Deshacer",
  alone: "Puedes cerrar OikSys: sigue sin ti, y aquí verás cómo ha acabado.",
  // For an agent, beside the subject of the letter that is answered.
  answers: (at) => `Asunto del correo al que contesta${at ? `, que llegó el ${at}` : ""}`,
  accepted: (at) => `Lo aceptaste ${at}`, both: (at) => `Lo preparó tu agente y lo aceptaste tú ${at}`,
  states: { stopping: "Comprobando", waiting: "Ahora", next: "Después", missing: "Falta" },
  // Why it waits, and until when it goes on by itself.
  waits: { program_off: (program) => `La empresa ha desactivado ${program ?? "este programa"} para los agentes`, no_key: (program) => `Falta tu cuenta${program ? ` de ${program}` : ""}`, unavailable: (program) => `${program ?? "El programa"} no responde` },
  meanwhile: { program_off: (until) => `Seguirá sin que hagas nada si lo activa antes de ${until}`, no_key: (until) => `Conéctala en «Tareas» antes de ${until} y seguirá sin que digas nada más`, unavailable: (until) => `Se vuelve a intentar sin ti, hasta ${until}` },
  // What is left, client by client: how many are not there, and of how many it is not known.
  left: (name, none, unknown) => (none ? `En ${name} ${none === 1 ? "falta una" : `faltan ${few(none)}`}${unknown ? `, y de ${unknown === 1 ? "otra" : `otras ${few(unknown)}`} no se sabe` : ""}` : `En ${name} no se sabe de ${unknown === 1 ? "una" : few(unknown)}`),
  // For the agent of this person, in the words of a person: only what is not there.
  errand: { name: "Copiar el encargo para tu agente", done: "Copiado. Pégaselo a tu agente", note: "El encargo pide solo lo que no está.",
    says: (what, lines) => [`De «${what}» no está todo.`, ...lines, "Prepara solo lo que no esté."].join("\n"),
    one: (title, day) => `«${title}»${day ? ` (para ${day})` : ""}`, none: (name, them) => `En ${name} falta: ${them.join(", ")}.`, unknown: (name, them) => `En ${name} no se sabe si está: ${them.join(", ")}. Compruébalo antes.` },
  // An application changed what a permission says, and it has to be given again. `names`: which ones, as Mi perfil calls them. Of something that only waited there was no yes.
  reworded: (names = []) => (names.length > 1 ? `${first(FEW[names.length] || String(names.length))} permisos de tu agente tienen palabras nuevas y hay que darlos otra vez: ${list(names.map((name) => `«${name}»`))}. Están en Mi perfil, en «Tu agente».`
    : `Un permiso de tu agente tiene palabras nuevas y hay que darlo otra vez${names.length ? `: «${names[0]}»` : ""}. Está en Mi perfil, en «Tu agente».`) + " Después, pídeselo de nuevo.",
  waited: "Esperaba tu sí", permits: "Ver sus permisos",
  // Why it stopped.
  stops: {
    appointment_moved: "Alguien ya ha cambiado el día o la hora de la cita.", appointment_cancelled: "Alguien ha anulado la cita.",
    appointment_arrived: "Ya se ha apuntado la llegada.", past_slot: "La hora propuesta ya ha pasado.",
    slot_taken: "Alguien ha apuntado otra cita a esa hora. Pide a tu agente que lo prepare de nuevo si quieres que coincidan.",
    client: phrase`Ya no tienes permiso para esto en ${agree("este", "esta")} cliente, así que no se ha seguido.`, access: "Ya no tienes el permiso, o el agente ya no está conectado, así que no se ha seguido.",
    program_off: (program) => `La empresa desactivó ${program ?? "este programa"} para los agentes y no se ha podido terminar en un día.`, late: "No se ha podido terminar en un día.", unavailable: (program) => `${program ?? "El programa"} no ha respondido en un día.`, no_key: (program) => `Tu cuenta${program ? ` de ${program}` : ""} ha estado un día sin conectar.`,
    outside: (program) => `Ya no estás en ese proyecto${program ? ` de ${program}` : ""}, o ahí solo puedes mirar, así que no se ha seguido. Pide a quien lo administra que te añada.`,
    withdrawn: "Tu agente lo ha retirado. Esto es lo que habías escrito tú.",
    not_theirs: "Ya no es tuya, así que no se ha tocado.", is_over: "Ya estaba cerrada, así que no se ha tocado.", other_day: "Alguien le ha puesto otro día después de prepararlo, y se ha quedado con ese.",
    cannot_receive: "Esa persona ya no puede recibirla.", same_title: "Ya hay otra tarea abierta con ese nombre, que no estaba cuando se preparó o que no habías visto. Si quieres las dos, pídeselo a tu agente.", already_copied: "Esta pieza ya se copió aquí después de prepararlo, y no se ha copiado otra vez.", changed: "Algo ha cambiado después de prepararlo. No se ha hecho lo que no habías visto.", other: (program) => `${program ?? "El programa"} no lo ha aceptado.`,
  },
  discard: "Descartar", understood: "Entendido", busy: "Un momento…",
  moved: "Algo ha cambiado mientras escribías. Tu texto sigue como lo dejaste: mira a quién va antes de decir que sí.",
  // The same, when what changed is what the agent prepared.
  // What came by itself to the place of what was being read takes no press for a moment (home-view.js), and this is over its button: the same one, that its agent changed or that something changed; or another one.
  turned: { rewritten: "Tu agente lo ha cambiado. Léelo otra vez antes de decir que sí.", changed: "Algo de esto ha cambiado. Léelo otra vez antes de decir que sí.", other: "Esto es otra cosa: lo que leías ya no está. Léelo antes de decir que sí." },
  rewritten: "Tu agente lo ha cambiado. Aquí siguen tus palabras, y las suyas están en «Volver a las de tu agente». Mira a quién va antes de decir que sí.",
  problems: {
    reply: "Escribe la respuesta en texto sencillo, sin caracteres ocultos y con un máximo de 2048 caracteres.",
    letter: "Escribe el asunto en una línea y el correo en texto sencillo, sin caracteres ocultos y con un máximo de 200 y 2048 caracteres.",
    words: "Escribe qué hay que hacer en una sola línea, y el texto sin caracteres ocultos.",
    message: "Escribe el mensaje en texto sencillo, sin caracteres ocultos y con un máximo de 2048 caracteres.",
    everybody: "Esas palabras avisan a otras personas, y no se ha enviado nada. Léelo antes de decidir.",
    changed: "Algo ha cambiado desde que lo abriste, y no se ha hecho nada. Esto es lo que hay ahora: míralo antes de decidir.",
    // The same, when what is in the box is what they wrote, and not what there is now.
    kept: "Algo ha cambiado desde que lo abriste, y no se ha hecho nada. Tu texto sigue como lo dejaste: mira a quién va antes de decir que sí.",
    begun: "Ya había empezado, así que no se ha podido deshacer. Esto es lo que hay.",
    unsent: "No se sabe si ha llegado tu respuesta. Puedes repetirla: nada se hace dos veces.",
  },
});
