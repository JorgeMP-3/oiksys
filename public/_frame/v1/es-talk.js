// OikSys frame v1 · the Spanish text of what is said about a question before it is answered (talk-view.js). What it shares with the
// question itself is in es-requests.js.
import { catalogue } from "./client-words.js";

const letters = (n) => (n === 1 ? "sobra 1 letra" : `sobran ${n} letras`);

export default catalogue({
  // The rows of Inicio. The title is always the question.
  row: { prepared: "Mensaje sin enviar", toSend: "Tu agente ha escrito un mensaje", says: (who) => `${who} te ha contestado`, saw: (who) => `${who} lo ha visto`, keep: "Queda guardar lo acordado", them: (who) => `Le toca a ${who}` },
  // Whose turn it is, and since when.
  turn: {
    you: "Te toca a ti", them: (who) => `Le toca a ${who}`, area: "Espera a quien puede contestar", replied: (who) => `${who} te ha contestado`,
    asked: (who, when) => `${who} te lo preguntó ${when}`, back: (who, when, ago) => `${who} te lo preguntó ${when}, y te ha contestado ${ago}`, again: (who, ago) => `${who} te ha contestado ${ago}`, more: (who, when) => `${who} te ha escrito ${when}`,
    keep: "Queda guardar en qué habéis quedado", saw: (who) => `${who} lo ha visto. Queda guardar en qué habéis quedado`, saw_: (who) => `${who} lo ha visto`,
    sent: (when) => `Se lo has enviado ${when}`, wrote: (who, when) => `${who} le ha escrito ${when}`, yours: (when) => `Se lo preguntaste ${when}`, youSaw: (when) => `Lo has visto ${when}`,
  },
  now: "ahora mismo", minutes: (n) => (n === 1 ? "hace un minuto" : `hace ${n} minutos`),
  name: "Lo que se ha dicho", you: "Tú", fresh: "Nuevo", agent: "Lo escribió su agente", yourAgent: "Lo escribió tu agente", before: (n) => (n === 1 ? "Ver el mensaje anterior" : `Ver los ${n} mensajes anteriores`),
  // What their agent prepared: nobody else has it.
  ready: { mine: "Has cambiado lo que escribió tu agente.", reply: "Tu agente ha escrito tu respuesta.", message: "Tu agente ha escrito un mensaje.", only: "Solo la ves tú", onlyIt: "Solo lo ves tú", behind: "Lo escribió antes del último mensaje. Léelo antes de enviarlo." },
  sendTo: (who) => `Enviársela a ${who}`, sendIt: "Enviarlo", change: "Cambiarla", changeIt: "Cambiarlo",
  // The box where they write. What is kept is another thing, and its button says so.
  reply: (who) => `Contesta a ${who}`, replyIf: "Contéstale, si hace falta", add: "Añadir algo", ask: (who) => `Pregunta a ${who}`, askFirst: (who) => `Preguntar a ${who}`,
  readers: "Lo leerán quien preguntó y quien puede contestar. No escribas contraseñas.",
  beside: "Tu agente ha escrito otro:", use: "Usar este",
  send: "Enviar", sending: "Enviando…", saw: "Visto", seeing: "Guardando…", drop: "Descartar", dropping: "Descartando…",
  // It is closed from the reply that answers it.
  closes: "Esto lo contesta: guardarlo y terminar", keep: "Escribir lo que se guarda",
  kept: {
    why: "Para que no haya que preguntarlo otra vez.", yourAgent: "Lo ha escrito tu agente", you: "Lo has escrito tú", agent: (who) => `Lo ha escrito el agente de ${who}`, wrote: (who) => `Lo ha escrito ${who}`,
    readers: (n, client) => (n === 1 ? `Hoy en ${client} solo lo leerás tú, y tu agente.` : `Lo leerán las ${n} personas que llevan ${client}, y sus agentes.`), approve: "Guardarla y terminar", approving: "Guardando…",
  },
  full: "Ya hay 40 mensajes. Habladlo, y guardad aquí lo que decidáis.", over: "Ya está contestada, y lo que escribías no se ha enviado:", away: "Lo que escribías no se ha enviado:",
  changed: (who) => `${who} ha escrito mientras lo mirabas. Léelo antes de seguir.`,
  problems: {
    noMessage: "Escribe el mensaje.", longMessage: (n) => `El mensaje es muy largo: ${letters(n)}.`, invalid: "Ese mensaje no se puede enviar: tiene algún carácter que no se ve. Escríbelo sin copiar y pegar.",
    corrected: "No se ha enviado: en otra página habías escrito otra cosa. Es lo que ves ahora.",
    said: "No se ha enviado: han escrito mientras tanto. Lee el último mensaje y pulsa otra vez si lo tuyo sigue valiendo.",
    unknown: "No ha llegado la respuesta y no se sabe si se ha enviado. Lo que has escrito sigue aquí. Pulsa otra vez: no saldrá repetido.", down: "No se ha enviado. Lo que has escrito sigue aquí.",
    again: "El mensaje de antes sí se envió. Si envías este, serán dos.", another: "Tu agente ha cambiado lo que había escrito. Léelo antes de seguir.", taken: "Lo que escribió tu agente ya no está. Si lo que hay aquí sigue valiendo, pulsa «Enviar» otra vez.",
    full: "No se ha enviado: ya hay 40 mensajes.",
    notSeen: "No se ha guardado que lo has visto.", unsureSeen: "No se sabe si se ha guardado. Puedes pulsar otra vez.", notDropped: "No se ha descartado.", unsureDropped: "No se sabe si se ha descartado. Puedes pulsar otra vez.", denied: "Ya no tienes permiso para esto.",
  },
  // In the page of the client.
  client: { answer: "Contestarle", read: "Leer la conversación", shut: "Cerrar", with: (who) => `La conversación con ${who}`, of: "La conversación", reading: "Leyendo la conversación…", down: "No se ha podido leer la conversación.", who: "Solo la veis quienes habéis hablado y quienes podían contestar." },
});
