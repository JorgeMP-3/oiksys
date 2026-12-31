// The directory, its search and the invitation to ask for clients.
import { agree, catalogue, phrase } from "./client-words.js";
import { COMPANY as office } from "./es-known-topics.js";

const count = (n) => ["Ningún", "Un", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"][n] ?? String(n);
const results = (n) => n === 0 ? phrase`Ningún cliente` : n === 1 ? phrase`Un cliente` : phrase`${count(n)} clientes`;
export default catalogue({
  search: "Nombre, persona o teléfono…", chosen: "El cliente elegido",
  all: agree("Todos", "Todas"), waiting: "Te esperan", active: "En marcha", others: agree("Los demás", "Las demás"), figures: "Cifras de Anuncios",
  results, pending: (n) => n ? `${n === 1 ? "Te espera" : "Te esperan"} ${results(n).toLocaleLowerCase("es")}` : phrase`Ningún cliente te espera`,
  going: (n) => `${n ? count(n) : "Ninguno"} en marcha`, alphabet: (n) => `${n}, de la A a la Z`,
  archived: (n) => `${n ? count(n) : "Ninguno"} archivado${n === 1 || !n ? "" : "s"}`,
  none: "Nadie se llama así, ni hay ese teléfono.", notMine: "Entre los tuyos nadie se llama así, ni hay ese teléfono. Si te falta un cliente, pídeselo a {who}.",
  create: (name) => `Crear «${name}»`, open: "Abrir su página", enter: "Intro", escape: "Esc", more: (n) => n === 1 ? "y otra cosa" : `y ${n} cosas más`,
  at: (hour) => `a las ${hour}`, visit: (day, hour) => `Cita ${day}, a las ${hour}`, late: "con retraso",
  until: (hours, minutes) => `Dentro de ${[hours && hours + " h", minutes && minutes + " min"].filter(Boolean).join(" ")}`,
  noWork: "No tienes nada pendiente de este cliente.", noContact: "Nadie ha apuntado aún a quién llamar.", write: "Escribirlo",
  calendarDown: "No se han podido leer las próximas citas.",
  contactsDown: "No se han podido leer los contactos.", piecesDown: "No se han podido leer las piezas.",
  office, officeLine: "Cómo hacemos las cosas aquí", officeOpen: `Abrir ${office}`, officeEmpty: "Se llena con lo que preguntáis",
  found: "Está en ", officeMatch: (title) => `${office}: «${title}»`, written: (who, day) => `${who ? who + " lo escribió" : "Lo escribiste"} ${day}`,
  someone: "Alguien del equipo", archivedBy: (who, day) => `${who ? "Lo archivó " + who : "Lo archivaste tú"}, ${day}`,
  archivedNote: "No se ha borrado nada. Nadie lo ve en sus listas.", recover: "Recuperarlo", since: (day) => `En el archivo desde ${day}`,
  recovering: (name) => `${name} vuelve a las listas, con todo lo suyo.`, archiving: (name) => `${name} sale de las listas de todos. No se borra nada.`,
  new: "Un cliente nuevo", name: "Cómo se llama", example: "Taberna del Puerto", line: "Qué es", description: "Taberna con terraza",
  details: "Su logo, a quién llamar y quién más lo ve van en su página.", similar: agree("¿Es este?", "¿Es esta?"), several: "¿Es alguno de estos?",
  existing: "Ir a él", archivedOne: "En el archivo", cancel: "Dejarlo", creating: (name) => `Creando «${name}»…`,
  deniedLine: "No puedes editar la ficha. Para dar de alta solo el nombre, deja «Qué es» en blanco.",
  invalidLine: "Escribe «Qué es» en una sola línea, con 100 letras como máximo.",
  empty: "Todavía no te han dado ningún cliente", givenBy: (names) => names.length > 1 ? `Te los dan ${names.slice(0, 2).join(/^h?[oó]/i.test(names[1]) ? " u " : " o ")}${names.length > 2 ? " y " + (names.length - 2) + " más" : ""}` : `Te los da ${names[0] ?? "quien administra"}`,
  administers: (several, company) => `Administra${several ? "n" : ""} OikSys${company ? " en " + company : ""}`, meanwhile: "Mientras tanto",
  ask: (name) => name ? `Pídeselos a ${name} con este mensaje` : "Pídeselos con este mensaje",
  reaches: (one) => one ? "Le llega a su Inicio" : "Les llega a su Inicio", text: "El mensaje",
  message: (name) => name ? phrase`Hola, ${name}. Ya he entrado, y todavía no veo ningún cliente. ¿Me das los que voy a llevar?` : phrase`Hola. Ya he entrado, y todavía no veo ningún cliente. ¿Me dais los que voy a llevar?`,
  copy: "Copiar el mensaje", copied: "Mensaje copiado", manually: "Mándaselo por donde habléis",
  send: (name) => name ? `Enviárselo a ${name}` : "Enviárselo", change: "Cambiarlo", sent: "Ya has pedido tus clientes", sentDetail: "Su respuesta saldrá en tu Inicio",
  failed: "No se ha podido confirmar el envío. El mensaje sigue aquí.", sending: "Enviando el mensaje…", requested: "Solicitud de clientes",
  photo: "Pon tu foto", initial: "Hoy te ven con tus iniciales", profile: "Mi perfil", agent: "Conecta tu agente", agentAbout: "Lee lo que tú ves y te propone. Decides tú.",
});
