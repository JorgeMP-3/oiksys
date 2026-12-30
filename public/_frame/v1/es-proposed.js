// OikSys frame v1 · the Spanish text of what the agent of a person proposes to be known of a client (proposed-texts-view.js).
import { catalogue, phrase } from "./client-words.js";

const many = (n) => (n === 1 ? "una cosa" : `${n} cosas`);

export default catalogue({
  title: (n) => (n ? `Tu agente propone ${many(n)}` : "Ya has decidido todo lo que proponía tu agente"),
  // `readers`: how many of the team read it now, this person among them.
  who: (readers) => (readers === null ? "Solo lo ves tú." : readers <= 1 ? phrase`Solo lo ves tú. Lo que guardes lo leerá quien lleve este cliente.` : `Solo lo ves tú. Lo que guardes lo leerán ${readers} personas y sus agentes.`),
  noKeep: "Ya no tienes permiso para escribir de este cliente. Puedes descartarlas, o pedir ese permiso a quien administra.",
  // Around the day, which is drawn apart.
  said: { both: (by) => `${by}, `, by: (by) => `${by}. No se sabe qué día`, on: ["Se dijo ", ". No se sabe quién"], none: "No se sabe quién lo dijo" },
  proposal: "Propuesta", now: "Ahora pone", would: "Pondría",
  doubt: { reach: "Lleva un teléfono o un correo. Su sitio es la ficha del cliente.", private: "Puede ser algo privado. Léelo dos veces." },
  acts: { keep: "Guardarlo", mine: "Guardar lo mío", correct: "Corregir", discard: "Descartar", leave: "Dejarlo como estaba", undo: "Deshacer" },
  form: { title: "Título", text: "Qué hay que saber", by: "Quién lo dijo", on: "Qué día" },
  going: { keep: (title) => `Se guarda «${title}»`, discard: (title) => `Se descarta «${title}»` },
  problems: {
    noTitle: "Escribe un título.", longTitle: "El título pasa de 80 letras.", noText: "Escribe algo antes de guardar.", longText: "El texto pasa de 2.000 letras.", longBy: "El nombre pasa de 80 letras.",
    invalid: "Así no se puede guardar. Mira el día, y que no haya letras que no se ven.", changed: "Lo que hay escrito ha cambiado. Mira cómo queda ahora y decide otra vez.",
    elsewhere: "Ya lo decidiste en otra pestaña.", denied: "Ya no tienes permiso para guardarlo.", gone: "Esto ya no está.", session: "Tu sesión ha terminado. Entra otra vez.",
    unknown: "No ha llegado la respuesta. Pulsa otra vez: no saldrá repetido.", down: "No se ha guardado.",
  },
  down: "No se ha podido leer lo que propone tu agente.",
  missing: { title: "Nadie lo ha escrito aún", ask: "Dale a tu agente una conversación con este cliente y dile:", sentence: (client) => `Propón lo que conviene saber de ${client}`, copy: "Copiar la frase", copied: "Copiada" },
});
