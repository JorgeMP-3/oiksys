// The Spanish text of Tareas: what its page shows and what it puts in Inicio. In the page, a company with a word of its own for
// its clients reads that one (docs/contracts/oiksys-shell-v1.md). What the server says has no such word.
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};
const sameYear = (value, today) => value.slice(0, 4) === today.slice(0, 4);
const day = (value, today, month = "long") => new Date(value + "T12:00:00Z").toLocaleDateString("es-ES", {
  timeZone: "UTC", day: "numeric", month, year: sameYear(value, today) ? undefined : "numeric",
});
const brief = (value, today) => day(value, today, "short");
/** The day of a moment where this runs, as Plane writes one. */
export const onDay = (at) => [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
const hours = (at) => `${at.getHours() === 1 ? "la" : "las"} ${at.toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit" })}`;
/** Since when, as it is said: the hour if it was today or yesterday, and the day if it was before. `said`, how a day is written. */
function sinceWhen(moment, today, said = day) {
  const at = new Date(moment);
  const before = new Date(today + "T12:00:00");
  before.setDate(before.getDate() - 1);
  return onDay(at) === today ? "desde " + hours(at) : sameYear(onDay(at), today) && onDay(at) === onDay(before) ? "desde ayer a " + hours(at) : "desde el " + said(onDay(at), today);
}
const dated = (due, today) => (!due ? "sin fecha" : due === today ? "vence hoy" : `${due < today ? "venció" : "vence"} el ${brief(due, today)}`);
const and = (names) => new Intl.ListFormat("es").format(names);

export default {
  day,
  // Any of them is found by it in the search of the portal.
  kind: "tarea",
  team: {
    looking: "Mirando si el equipo lleva retraso…", open: "Todas las tareas en Plane",
    error: "No se ha podido comprobar si el equipo lleva retraso.",
    missing: (names) => `Falta por leer el trabajo de ${names}.`,
    say({ late, assignees, unassigned }) {
      if (!late) return "El equipo no tiene tareas atrasadas en tus proyectos.";
      const what = late === 1 ? "Una tarea del equipo va con retraso" : `${late} tareas del equipo van con retraso`;
      const who = new Intl.ListFormat("es").format(assignees);
      if (!who) return what + (late === 1 ? " y está sin asignar." : " y están sin asignar.");
      return what + ", de " + who + (unassigned ? " o sin asignar." : ".");
    },
  },
  readOnly: "Puedes consultar tus tareas. Ahora no se pueden guardar cambios ni ver las tareas que se quedaron a medias. Avisa a quien administra OikSys.",
  // A step whose turn has come, in Inicio: where its piece goes out, since when it waits, and its day. A phone shows one line, so what matters most goes first. With `most`, only the places that fit, and it is said that there are more.
  ready({ since, where }, due, today, most = Infinity) {
    for (let n = where.length; ; n--) { const text = [n < where.length ? [...where.slice(0, n), "y más"].join(", ") : and(where), "espera " + sinceWhen(since, today, brief), dated(due, today)].filter(Boolean).join(" · "); if (text.length <= most || !n) return text; }
  },
  readyShort: ({ since, where }, today) => ["Te espera " + sinceWhen(since, today), and(where)].filter(Boolean).join(" · "),
  waits: (steps) => `Espera a ${and(steps)}`, left: (steps) => `Pasos sin terminar: ${and(steps)}`, more: (n) => `${n} más`, several: "Es de varias personas",
  inPlane: (number) => `${number} en Plane`, sharedDay: (number) => `${number} · Nuevo día para todos`,
  // Before the yes to a copy. With its day and never «hoy»: a list may be read the day after it was prepared.
  copied: ({ at, made, total }, today) => `Ya se copió aquí el ${day(onDay(new Date(at)), today)} a ${hours(new Date(at))}${made < total ? `, con ${made} de sus ${total} tareas` : ""}. Si dices que sí, habrá otra copia.`,
  // Before the yes to a new one for somebody else.
  another: "Ya hay otra tarea abierta con ese nombre. Si dices que sí, habrá dos.",
  untitled: "Tarea sin nombre", nameless: "Persona sin nombre en Plane",
  // The rows of Inicio that are not a task.
  home: {
    // What the button of Inicio says, what is said afterwards, and what is told before.
    completion: { label: "Terminar", past: "Terminada", about: "Queda terminada en Plane para todo el equipo, con tu nombre." },
    unnamed: "Tus tareas de Plane aún no están conectadas", unnamedAbout: "Ábrelo para ver quién lo arregla",
    connect: "Conecta tu cuenta de Plane", connectAbout: "Para ver aquí tus tareas",
    again: "Vuelve a conectar con Plane", againAbout: "Hasta entonces no se ven tus tareas",
    missing: "Faltan tareas: no se ha podido leer todo de Plane", missingAbout: "Ábrelo para ver de quién", more: (n) => `Tienes ${n} tareas abiertas. Ábrelo para verlas todas`,
    outside: "Plane no te deja ver ninguno de tus proyectos", outsideAbout: "Ábrelo para ver qué hacer",
    renew: (until, today) => `Renueva tu conexión con Plane antes del ${day(until, today)}`, renewAbout: "Después dejarás de ver tus tareas",
  },
  // What follows the one that leads.
  title: "Tareas", after: "Después", loading: "Cargando tus tareas…", all: "Todas mis tareas", retry: "Reintentar",
  none: "No tienes tareas abiertas.", unread: "No se han podido leer tus tareas de Plane.", old: "No se han podido poner al día tus tareas. Puede haber cambiado algo.",
  gone: "Esa tarea ya no está, o ya no es tuya.", handedOver: "Esa tarea ya no es tuya.", hidden: clientText(agree("un cliente que no ves en Clientes", "una cliente que no ves en Clientes")), connection: "Tu conexión con Plane",
  count: (n) => (n === 1 ? "1 tarea abierta" : `${n} tareas abiertas`), late: (on) => `Venció el ${on}`, due: (on) => `Vence el ${on}`, dueToday: "Vence hoy", noDue: "Sin fecha",
  priority: { urgent: "Urgente", high: "Alta", medium: "Media", low: "Baja", none: "Sin prioridad" }, closed: "Ya no está abierta",
  // Handing a task over, with the question before and what is said afterwards.
  hand: {
    start: "Pasar a otra persona", title: (task) => `¿A quién le pasas «${task}»?`, who: "Persona", pick: "Elige a la persona", about: "Sale de tu lista y entra en la suya. En Plane queda a su nombre, y su historial dice que se la has pasado tú.",
    send: "Pasar", sending: "Pasando…", cancel: "Cancelar", done: (task, name) => `«${task}» es ahora de ${name}.`, loading: "Mirando quién puede recibirla…",
    nobody: clientText(agree("Nadie más puede recibirla todavía. Hace falta que esa persona haya conectado su cuenta de Plane, esté en este proyecto y vea a este cliente en OikSys.", "Nadie más puede recibirla todavía. Hace falta que esa persona haya conectado su cuenta de Plane, esté en este proyecto y vea a esta cliente en OikSys.")),
    unread: "No se ha podido mirar quién puede recibirla.", shared: "Esta tarea es de varias personas. Quién la lleva se cambia en Plane.",
    // Why it was not handed over, by what is answered.
    not: { changed: "Alguien la ha cambiado antes. Mírala otra vez.", shared: "Esta tarea es de varias personas. Quién la lleva se cambia en Plane.", cannot_receive: "Esa persona ya no puede recibirla. Elige a otra.", forbidden: "Ya no tienes permiso para pasar tareas de aquí. Lo da quien administra, en Administración.", no_key: "No se ha pasado: tu cuenta de Plane ya no está conectada.", failed: "No se ha pasado. Prueba otra vez." },
    unknown: "No se sabe si se ha pasado. Si la ves aquí, sigue siendo tuya.",
  },
  // Creating a piece with its steps, and copying one to another client. The words of each kind and of its steps are of the company, in its own file.
  piece: {
    start: "Crear", copy: clientText("Copiar a otro cliente"), create: "Crear una tarea con sus pasos", copying: (title) => `Copiar «${title}»`, back: "Volver", loading: "Mirando lo que hay en Plane…",
    client: clientText("Cliente"), clients: clientText("A qué clientes"), pickClient: clientText(agree("Elige el cliente", "Elige la cliente")), kind: "Tipo", pickKind: "Elige el tipo", title: "Título", due: "Fecha", who: "Quién hace cada paso", pick: "Elige a la persona", nobody: "Nadie todavía",
    dueAbout: "Es la fecha de todos los pasos.", dueCopy: "La copia no lleva la fecha del original. Sin fecha, los pasos quedan al final de Inicio.", mine: "Queda a tu nombre. Puedes dar un paso a cualquiera del proyecto en Plane, aunque no use esta página.",
    away: (who) => `En el original lo hace ${who}, que no está en este proyecto.`, someone: "otra persona", goes: "Se copian el título, el texto y los pasos, sin empezar. No se copian los archivos, las fechas, el mes ni los comentarios.", left: (names, client) => `Tampoco pasan estas etiquetas${client ? ` a ${client}` : ""}: ${names}.`,
    instead: (step, client) => `${step}, en ${client}`, notThere: (who) => `${who} no está en ese proyecto.`, without: (client, names) => `${client} no tiene ${names} en Plane: allí va sin eso.`, stay: "No cierres esta página hasta que termine.", see: "Ver aquí",
    missing: (names) => `A este proyecto de Plane le falta la etiqueta ${names}. La crea quien lo administra en Plane.`, noSteps: "Este original no tiene pasos.", unread: "No se ha podido leer lo que hay en Plane.", none: clientText(agree("Ahora no hay ningún otro cliente donde puedas copiarla.", "Ahora no hay ninguna otra cliente donde puedas copiarla.")), nowhere: clientText("Ahora no hay ningún cliente donde puedas crear."),
    send: "Crear", sendCopy: "Copiar", working: (made, of) => (of ? `Creando… ${made} de ${of}` : "Creando…"), go: "Seguir", busy: "Plane admite pocas peticiones por minuto. Sigue solo dentro de un momento.",
    done: (title, client, steps) => `«${title}» ya está en Plane${client ? `, en ${client}` : ""}${steps ? `, con ${steps === 1 ? "su paso" : `sus ${steps} pasos`}` : ""}.`, given: (steps) => `Plane ha dado ${steps} a la persona que el proyecto tiene por defecto.`, kept: (steps) => `No se ha podido poner a la persona elegida en ${steps}. Ponla en Plane.`, from: "Copia de", fromWhere: (title, client) => (client ? `«${title}», de ${client}` : `«${title}»`),
    // What was left half way. Going on creates only what is missing.
    half: (title, made, of) => (made < of ? `«${title}» se quedó a medias: hay ${made} de ${of} en Plane.` : `«${title}» se quedó a medias: está en Plane, pero falta poner a las personas en sus pasos.`), halfAbout: "Seguir hace solo lo que falta.", leave: "Dejarla así",
    unknown: "No se sabe si ha terminado. Pulsa «Seguir»: lo que ya está creado no se repite.",
    not: { title_too_long: "El título es demasiado largo para Plane. Acórtalo.", text_too_long: "El texto del original es demasiado largo para copiarlo desde aquí. No se ha creado nada.", cannot_do_it: "Alguna de esas personas ya no está en el proyecto. Elige a otra.", label_gone: "Una de esas etiquetas ya no está en Plane. Vuelve a elegirlas.",
      label_missing: "A este proyecto de Plane le falta una etiqueta de ese tipo. La crea quien lo administra en Plane.", kind_gone: "Los tipos han cambiado. Vuelve a abrir esta página.", outside: "En Plane no estás en ese proyecto, o no puedes crear en él. Pide a quien lo administra que te añada.", forbidden: "Ya no tienes permiso para crear ahí. Lo da quien administra, en Administración.",
      not_found: "Ya no se puede: ha cambiado tu permiso, o el original ya no es tuyo.", is_a_step: "Es un paso de otra tarea. Se copia la tarea entera.", no_key: "Tu cuenta de Plane ya no está conectada.", kinds_unreadable: "El archivo con los tipos de esta empresa no se entiende. Lo arregla quien lleva el servidor.", refused: "Plane no lo ha admitido, y no se ha creado nada.", half_refused: "Plane no ha admitido uno de los pasos. Lo que ya estaba creado se queda allí.", different: "Esta ya se empezó con otros datos. Vuelve a la lista: ahí puedes seguirla.", failed: "No se ha creado. Prueba otra vez." },
  },
  fields: { client: clientText("Cliente"), due: "Fecha", state: "Estado", priority: "Prioridad" }, open: "Abrir en Plane", openAbout: "Se abre Plane. Puede pedirte que entres.",
  // What there is to say of what was read. `who`, the names, already joined.
  missing: (who) => `Faltan tareas: no se han podido leer las de ${who}.`, outside: (who) => `En Plane no estás en el proyecto de ${who}. Pide a quien administra Plane que te añada.`,
  // `own`: whoever reads it administers, and has the button beside it.
  unlinked: (n, own) => clientText(n === 1 ? agree("Uno de tus clientes no tiene", "Una de tus clientes no tiene") : `${n} de tus clientes no tienen`) + ` proyecto en Plane, así que aquí no salen sus tareas.${own ? "" : clientText(n === 1 ? agree(" Lo enlaza", " La enlaza") : agree(" Los enlaza", " Las enlaza")) + " quien administra."}`,
  // Linking a client to its project, that is for ever: with the address that the browser shows in Plane.
  link: {
    start: "Enlazar con Plane", client: clientText("Cliente"), pick: clientText("Elige el cliente"), address: "Dirección de su proyecto en Plane", example: (place) => `${place}/projects/…`,
    about: "Abre el proyecto en Plane y copia la dirección que sale arriba, en el navegador.", see: "Abrir Plane", forever: clientText("Comprueba antes el proyecto: se queda con ese cliente para siempre, también si después se quita el enlace."),
    send: "Enlazar", sending: "Enlazando…", cancel: "Cancelar", loading: clientText("Mirando qué clientes faltan…"), unread: clientText("No se han podido leer los clientes."), done: (name) => `${name} ya tiene su proyecto de Plane.`, none: agree("Ya no falta ninguno: alguien lo ha enlazado antes.", "Ya no falta ninguna: alguien la ha enlazado antes."),
    // What is missing, each beside its field.
    missing: { client: clientText("Elige el cliente."), address: "Pega la dirección del proyecto.", wrong: (place) => `Esa no es la dirección de un proyecto de este Plane. Empieza por ${place}/projects/.` },
    not: { taken: (name) => (name ? `Ese proyecto es, o fue, de ${name}. Un proyecto no cambia de cliente.` : clientText(agree("Ese proyecto es, o fue, de otro cliente. Un proyecto no cambia de cliente.", "Ese proyecto es, o fue, de otra cliente. Un proyecto no cambia de cliente."))),
      changed: clientText(agree("Alguien ha cambiado ese cliente antes. Mira cómo está y prueba otra vez.", "Alguien ha cambiado esa cliente antes. Mira cómo está y prueba otra vez.")), agent: "Un agente de la empresa ya tiene permiso en ese proyecto. Lo enlaza un propietario.", forbidden: "Ya no administras, así que no se ha enlazado.", failed: "No se ha enlazado. Prueba otra vez.", unknown: "No ha llegado la respuesta y no se sabe si se ha enlazado. Prueba otra vez: no se hace dos veces." },
  },
  renew: (until, today) => `Tu conexión con Plane se acaba el ${day(until, today)}.`, renewDo: "Renovarla",
  // Why there is nothing to read yet, and what to do about it.
  states: {
    not_named: { title: "Falta saber cuál es tu cuenta de Plane", text: "Pide a quien administra que diga cuál es la tuya. Después podrás conectarla.", go: "Ver la conexión" },
    named: { title: "Conecta tu cuenta de Plane", text: "Tus tareas salen aquí en cuanto la conectes. Se hace una vez.", go: "Conectar" },
    refused: { title: "Vuelve a conectar con Plane", text: "Plane ya no acepta tu clave. Puede haber caducado, o la has borrado allí.", go: "Conectar" },
    ended: { title: "Vuelve a conectar con Plane", text: "Tu conexión se ha cerrado. Pide a quien administra que vuelva a decir cuál es tu cuenta.", go: "Ver la conexión" },
  },
  waiting: {
    company: { title: clientText("Primero hace falta un cliente"), text: clientText(agree("Cada tarea es de un cliente de la empresa, y no hay ninguno en activo. Lo crea quien administra.", "Cada tarea es de un cliente de la empresa, y no hay ninguna en activo. La crea quien administra.")) },
    person: { title: clientText("No tienes ningún cliente que ver aquí"), text: clientText("Los clientes que tienes en Tareas ya no están en activo, o faltan en tu lista de Clientes. Lo arregla quien administra, en Administración.") },
  },
};
