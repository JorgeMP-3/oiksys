// The Spanish text of Tareas: what its page shows and what it puts in Inicio. In the page, a company with a word of its own for
// its clients reads that one (docs/contracts/oiksys-shell-v1.md). What the server says has no such word.
const { clientText = (text) => text, agree = (masculine) => masculine } = globalThis.oiksysWords ?? {};
const day = (value) => new Date(value + "T12:00:00Z").toLocaleDateString("es-ES", { timeZone: "UTC", day: "numeric", month: "long" });

export default {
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
    renew: (until) => `Renueva tu conexión con Plane antes del ${day(until)}`, renewAbout: "Después dejarás de ver tus tareas",
  },
  title: "Tareas", loading: "Cargando tus tareas…", all: "Todas mis tareas", retry: "Reintentar",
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
    not: { changed: "Alguien la ha cambiado antes. Mírala otra vez.", shared: "Esta tarea es de varias personas. Quién la lleva se cambia en Plane.", cannot_receive: "Esa persona ya no puede recibirla. Elige a otra.", forbidden: "Ya no tienes permiso para pasar tareas de aquí.", no_key: "No se ha pasado: tu cuenta de Plane ya no está conectada.", failed: "No se ha pasado. Vuelve a intentarlo." },
    unknown: "No se sabe si se ha pasado. Si la ves aquí, sigue siendo tuya.",
  },
  fields: { client: clientText("Cliente"), due: "Fecha", state: "Estado", priority: "Prioridad" }, open: "Abrir en Plane", openAbout: "Se abre Plane. Puede pedirte que entres.",
  // What there is to say of what was read. `who`, the names, already joined.
  missing: (who) => `Faltan tareas: no se han podido leer las de ${who}.`, outside: (who) => `En Plane no estás en el proyecto de ${who}. Pide a quien administra Plane que te añada.`,
  unlinked: (n) => clientText(n === 1 ? agree("Uno de tus clientes no tiene proyecto en Plane. Lo enlaza quien administra, en Clientes.", "Una de tus clientes no tiene proyecto en Plane. La enlaza quien administra, en Clientes.") : `${n} de tus clientes no tienen proyecto en Plane. Los enlaza quien administra, en Clientes.`),
  renew: (until) => `Tu conexión con Plane se acaba el ${day(until)}.`, renewDo: "Renovarla",
  // Why there is nothing to read yet, and what to do about it.
  states: {
    not_named: { title: "Falta saber cuál es tu cuenta de Plane", text: "Pide a quien administra que diga cuál es la tuya. Después podrás conectarla.", go: "Ver la conexión" },
    named: { title: "Conecta tu cuenta de Plane", text: "Tus tareas salen aquí en cuanto la conectes. Se hace una vez.", go: "Conectar" },
    refused: { title: "Vuelve a conectar con Plane", text: "Plane ya no acepta tu clave. Puede haber caducado, o la has borrado allí.", go: "Conectar" },
    ended: { title: "Vuelve a conectar con Plane", text: "Tu conexión se ha cerrado. Pide a quien administra que vuelva a decir cuál es tu cuenta.", go: "Ver la conexión" },
  },
  waiting: {
    company: { title: clientText("Primero hace falta un cliente"), text: clientText(agree("Cada tarea es de un cliente de la empresa, y no hay ninguno en activo. Lo registra quien administra.", "Cada tarea es de un cliente de la empresa, y no hay ninguna en activo. La registra quien administra.")) },
    person: { title: clientText("No tienes ningún cliente que ver aquí"), text: clientText("Los clientes que tienes en Tareas ya no están en activo, o faltan en tu lista de Clientes. Lo arregla quien administra, en Permisos.") },
  },
};
