// OikSys frame v1 · the Spanish text of what the agent of a person proposes to be known of a client (proposed-texts-view.js).
import { catalogue, phrase } from "./client-words.js";

const LETTERS = ["cero", "uno", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"], n_ = (n) => LETTERS[n] ?? String(n);
const many = (n) => (n === 1 ? "un dato" : `${n_(n)} datos`);

export default catalogue({
  office: { close: "Ver la oficina", reach: "Lleva un teléfono o un correo. Comprueba si lo quieres compartir." },
  title: (n) => `Tu agente propone ${many(n)} de este cliente`,
  from: (program, when, n) => (n === 1 ? `Lo dejó «${program}» ${when}. Solo lo ves tú` : `Los dejó «${program}» ${when}. Solo los ves tú`),
  later: "Seguir luego", reading: "Leyendo lo que propone tu agente…",
  all: (n) => (n === 1 ? "El dato" : `Los ${n_(n)}`),
  is: { kept: "Sí", corrected: "Corregido", thrown: "Tirado", stays: "Como estaba" },
  keys: { enter: "Intro" },
  // One client in «Te toca» of Inicio.
  row: { title: (n, client) => `Tu agente propone ${many(n)} de ${client}`, label: "Lo que sabemos", alone: "Solo lo ves tú" },
  // How many of the team read it now, this person among them.
  readers: (n) => (n === null ? "" : n <= 1 ? "Por ahora, solo lo ves tú. Cuando alguien más tenga acceso, también lo leerá." : `Lo que guardes lo leerán ${n_(n)} personas, contigo, y sus agentes.`),
  noKeep: "Ya no tienes permiso para escribir aquí. Puedes tirarlas, o pedir ese permiso a quien administra.",
  // Around the day, which is drawn apart.
  said: { both: (by) => `Lo dijo ${by}, `, by: (by) => `Lo dijo ${by}. No se sabe qué día`, on: ["Se dijo ", ". No se sabe quién"], none: "No se sabe quién lo dijo" },
  proposal: "Propuesta. Solo la ves tú",
  over: { now: "Ahora pone", would: "Tu agente propone", someone: "alguien del equipo", confirmed: (who, day) => `Lo confirmó ${who}, ${day}`, wrote: (who, day) => `Lo escribió ${who}, ${day}`,
    newer: { confirmed: (by) => `Lo de ahora es más reciente: se confirmó después de que ${by || "alguien"} dijera esto.`, wrote: (by) => `Lo de ahora es más reciente: se escribió después de que ${by || "alguien"} dijera esto.` } },
  doubt: { reach: "Lleva un teléfono o un correo. Su sitio es la ficha del cliente.", private: "Puede ser algo privado. Léelo dos veces." },
  acts: { keep: "Sí, guardarlo", change: "Sí, cambiarlo", mine: "Guardarlo así", correct: "Corregirlo", discard: "Tirarlo", stay: "Dejar lo de ahora", leave: "Dejarlo como estaba", undo: "Deshacer" },
  form: { title: "Título", text: "El dato", by: "Quién lo dijo", on: "Qué día" },
  going: { keep: (title) => `Se guarda «${title}»…`, change: (title) => `Se cambia «${title}»…`, discard: (title) => `Se tira «${title}»…`, stay: (title) => `«${title}» se queda como está` },
  problems: {
    noTitle: "Escribe un título.", longTitle: "El título pasa de 80 letras.", noText: "Escribe algo antes de guardar.", longText: "El texto pasa de 2.000 letras.", longBy: "El nombre pasa de 80 letras.",
    invalid: "Así no se puede guardar. Mira el día, y que no haya letras que no se ven.", changed: "Lo que hay escrito ha cambiado. Mira cómo queda ahora y decide otra vez.",
    elsewhere: "Ya lo decidiste en otra pestaña.", denied: "Ya no tienes permiso para guardarlo.", gone: "Esto ya no está.", session: "Tu sesión ha terminado. Entra otra vez.",
    unknown: "No ha llegado la respuesta. Pulsa otra vez: no saldrá repetido.", down: "No se ha guardado.",
  },
  down: "No se ha podido leer lo que propone tu agente.",
  // The end, once nothing waits. Of what this person wrote with their own hand, `where` says where it is.
  end: { going: "Lo último sale dentro de un momento", where: "Todo lo que has guardado está en «Lo que sabemos»", close: "Ver el cliente", nothing: "Ya sabemos lo que hacía falta",
    done: (kept, corrected, thrown) => (kept ? `Has guardado ${n_(kept)}${corrected ? `, ${n_(corrected)} corregido${corrected === 1 ? "" : "s"} por ti` : ""}${thrown ? `, y has tirado ${n_(thrown)}` : ""}` : `Has tirado ${n_(thrown)}`),
    lacks: (title) => (/^qué no /i.test(title) ? "Falta saber qué no se hace nunca" : `Falta saber ${title[0].toLowerCase()}${title.slice(1)}`), why: "Nadie lo ha escrito aún.", save: "Guardarlo", ask: "Preguntárselo a alguien", question: (title) => `¿${title}?`, thrown: (text) => `Tirado: ${text}`, back: "Recuperarlo",
    example: { approves: "Irene, y nadie más…", pays: "A 30 días, por transferencia…", contact: "A Carmen, por las mañanas…", tone: "De tú, sin diminutivos…", never: "Fotos de archivo…" } },
  missing: { title: "Aún no sabemos", write: "Escribirlo", ask: "Dale a tu agente una conversación con este cliente y dile:", sentence: (client) => `Propón lo que conviene saber de ${client}`, copy: "Copiar la frase", copied: "Copiada" },
});
