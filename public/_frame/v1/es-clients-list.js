// The directory, its search and the invitation to ask for clients.
import { agree, catalogue, phrase } from "./client-words.js";
import { COMPANY as office } from "./es-known-topics.js";

const count = (n) => [agree("Ninguno", "Ninguna"), agree("Uno", "Una"), "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"][n] ?? String(n);
const results = (n) => n === 0 ? phrase`Ningún cliente` : n === 1 ? phrase`Un cliente` : phrase`${count(n)} clientes`;
export default catalogue({
  search: "Nombre, persona o teléfono…", chosen: "El cliente elegido",
  all: agree("Todos", "Todas"), waiting: "Te esperan", active: "En marcha", others: agree("Los demás", "Las demás"), figures: "Cifras de Anuncios",
  results, pending: (n) => n ? `${n === 1 ? "Te espera" : "Te esperan"} ${results(n).toLocaleLowerCase("es")}` : phrase`Ningún cliente te espera`,
  going: (n) => `${count(n)} en marcha`, alphabet: (n) => `${n}, de la A a la Z`,
  archived: (n) => `${count(n)} ${n > 1 ? agree("archivados", "archivadas") : agree("archivado", "archivada")}`,
  none: "Nadie se llama así, ni hay ese teléfono.", notMine: agree("Entre los tuyos nadie se llama así, ni hay ese teléfono. Si te falta un cliente, pídeselo a {who}.",
    "Entre las tuyas nadie se llama así, ni hay ese teléfono. Si te falta un cliente, pídesela a {who}."),
  create: (name) => `Crear «${name}»`, open: "Abrir su página", enter: "Intro", escape: "Esc", more: (n) => n === 1 ? "y otra cosa" : `y ${n} cosas más`,
  at: (hour) => `a las ${hour}`, visit: (day, hour) => `Cita ${day}, a las ${hour}`, late: "con retraso",
  until: (hours, minutes) => `Dentro de ${[hours && hours + " h", minutes && minutes + " min"].filter(Boolean).join(" ")}`,
  noWork: "No tienes nada pendiente de este cliente.", noContact: "Nadie ha apuntado aún a quién llamar.", write: "Escribirlo",
  calendarDown: "No se han podido leer las próximas citas.",
  contactsDown: "No se han podido leer los contactos.", piecesDown: "No se han podido leer las piezas.",
  office, officeLine: "Cómo hacemos las cosas aquí", officeOpen: `Abrir ${office}`, officeEmpty: "Se llena con lo que preguntáis",
  found: "Está en ", officeMatch: (title) => `${office}: «${title}»`, written: (who, day) => `${who ? who + " lo escribió" : "Lo escribiste"} ${day}`,
  someone: "Alguien del equipo", archivedBy: (who, day) => `${who ? agree("Lo archivó ", "La archivó ") + who : agree("Lo archivaste tú", "La archivaste tú")}, ${day}`,
  archivedNote: agree("No se ha borrado nada. Nadie lo ve en sus listas.", "No se ha borrado nada. Nadie la ve en sus listas."), recover: agree("Recuperarlo", "Recuperarla"), since: (day) => `En el archivo desde ${day}`,
  recovering: (name) => `${name} vuelve a las listas, con todo lo suyo.`, archiving: (name) => `${name} sale de las listas de todos. No se borra nada.`,
  new: "Un cliente nuevo", name: "Cómo se llama", example: "Taberna del Puerto", line: "Qué es", description: "Taberna con terraza",
  details: agree("Su logo, a quién llamar y quién más lo ve van en su página.", "Su logo, a quién llamar y quién más la ve van en su página."),
  similar: agree("¿Es este?", "¿Es esta?"), several: agree("¿Es alguno de estos?", "¿Es alguna de estas?"),
  existing: agree("Ir a él", "Ir a ella"), archivedOne: "En el archivo", cancel: "Dejarlo", creating: (name) => `Creando «${name}»…`,
  deniedLine: "No puedes editar la ficha. Para dar de alta solo el nombre, deja «Qué es» en blanco.",
  invalidLine: "Escribe «Qué es» en una sola línea, con 100 letras como máximo.",
  empty: "Todavía no te han dado ningún cliente", givenBy: (names) => names.length > 1 ? `${agree("Te los dan", "Te las dan")} ${names.slice(0, 2).join(/^h?[oó]/i.test(names[1]) ? " u " : " o ")}${names.length > 2 ? " y " + (names.length - 2) + " más" : ""}` : `${agree("Te los da", "Te las da")} ${names[0] ?? "quien administra"}`,
  administers: (several, company) => `Administra${several ? "n" : ""} OikSys${company ? " en " + company : ""}`, meanwhile: "Mientras tanto",
  ask: (name) => name ? `${agree("Pídeselos", "Pídeselas")} a ${name} con este mensaje` : agree("Pídeselos con este mensaje", "Pídeselas con este mensaje"),
  reaches: (one) => one ? "Le llega a su Inicio" : "Les llega a su Inicio", text: "El mensaje",
  message: (name) => name ? phrase`Hola, ${name}. Ya he entrado, y todavía no veo ningún cliente. ${agree("¿Me das los que voy a llevar?", "¿Me das las que voy a llevar?")}` : phrase`Hola. Ya he entrado, y todavía no veo ningún cliente. ${agree("¿Me dais los que voy a llevar?", "¿Me dais las que voy a llevar?")}`,
  copy: "Copiar el mensaje", copied: "Mensaje copiado", manually: "Mándaselo por donde habléis",
  sentTo: (names) => names.length ? `Se lo has pedido a ${new Intl.ListFormat("es").format(names)}.` : "Tu mensaje ha llegado a quien administra.",
  connected: "Tu agente",
  send: (name) => name ? `Enviárselo a ${name}` : "Enviárselo", change: "Cambiarlo", sent: "Ya has pedido tus clientes", sentDetail: "Su respuesta saldrá en tu Inicio",
  failed: "No se ha podido confirmar el envío. El mensaje sigue aquí.", sending: "Enviando el mensaje…", requested: "Solicitud de clientes",
  photo: "Pon tu foto", initial: "Hoy te ven con tus iniciales", profile: "Mi perfil", agent: "Conecta tu agente", agentAbout: "Lee lo que tú ves y te propone. Decides tú.",
});
