// OikSys frame v1 · the Spanish text of what the agent of a person proposes to be known of a client (proposed-texts-view.js).
import { catalogue, phrase } from "./client-words.js";

const many = (n) => (n === 1 ? "una cosa" : `${n} cosas`);

export default catalogue({
  title: (n) => (n ? `Tu agente propone ${many(n)}` : "Ya has decidido todo lo que proponía tu agente"),
  // One client in «Te toca» of Inicio.
  row: { title: (n, client) => `Tu agente propone ${many(n)} de ${client}`, label: "Lo que sabemos", alone: "Solo lo ves tú" },
  // `readers`: how many of the team read it now, this person among them.
  who: (readers) => (readers === null ? "Solo lo ves tú." : readers <= 1 ? phrase`Solo lo ves tú. Lo que guardes lo leerá quien lleve este cliente.` : `Solo lo ves tú. Lo que guardes lo leerán ${readers} personas y sus agentes.`),
  noKeep: "Ya no tienes permiso para escribir de este cliente. Puedes tirarlas, o pedir ese permiso a quien administra.",
  // Around the day, which is drawn apart.
  said: { both: (by) => `Lo dijo ${by}, `, by: (by) => `Lo dijo ${by}. No se sabe qué día`, on: ["Se dijo ", ". No se sabe quién"], none: "No se sabe quién lo dijo" },
  proposal: "Propuesta",
  over: { now: "Ahora pone", would: "Tu agente propone", someone: "alguien del equipo", confirmed: (who, day) => `Lo confirmó ${who}, ${day}`, wrote: (who, day) => `Lo escribió ${who}, ${day}`,
    newer: { confirmed: (by) => `Lo de ahora es más reciente: se confirmó después de que ${by || "alguien"} dijera esto.`, wrote: (by) => `Lo de ahora es más reciente: se escribió después de que ${by || "alguien"} dijera esto.` } },
  doubt: { reach: "Lleva un teléfono o un correo. Su sitio es la ficha del cliente.", private: "Puede ser algo privado. Léelo dos veces." },
  acts: { keep: "Sí, guardarlo", change: "Sí, cambiarlo", mine: "Guardar lo mío", correct: "Corregirlo", discard: "Tirarlo", stay: "Dejar lo de ahora", leave: "Dejarlo como estaba", undo: "Deshacer" },
  form: { title: "Título", text: "Qué hay que saber", by: "Quién lo dijo", on: "Qué día" },
  going: { keep: (title) => `Se guarda «${title}»`, change: (title) => `Se cambia «${title}»`, discard: (title) => `Se tira «${title}»`, stay: (title) => `«${title}» se queda como está` },
  problems: {
    noTitle: "Escribe un título.", longTitle: "El título pasa de 80 letras.", noText: "Escribe algo antes de guardar.", longText: "El texto pasa de 2.000 letras.", longBy: "El nombre pasa de 80 letras.",
    invalid: "Así no se puede guardar. Mira el día, y que no haya letras que no se ven.", changed: "Lo que hay escrito ha cambiado. Mira cómo queda ahora y decide otra vez.",
    elsewhere: "Ya lo decidiste en otra pestaña.", denied: "Ya no tienes permiso para guardarlo.", gone: "Esto ya no está.", session: "Tu sesión ha terminado. Entra otra vez.",
    unknown: "No ha llegado la respuesta. Pulsa otra vez: no saldrá repetido.", down: "No se ha guardado.",
  },
  down: "No se ha podido leer lo que propone tu agente.",
  missing: { title: "Nadie lo ha escrito aún", ask: "Dale a tu agente una conversación con este cliente y dile:", sentence: (client) => `Propón lo que conviene saber de ${client}`, copy: "Copiar la frase", copied: "Copiada" },
});
