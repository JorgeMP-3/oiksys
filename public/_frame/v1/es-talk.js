// OikSys frame v1 · the Spanish text of what is said about a question before it is answered (talk-view.js). What it shares with the
// question itself is in es-requests.js.
import { catalogue } from "./client-words.js";

const letters = (n) => (n === 1 ? "sobra 1 letra" : `sobran ${n} letras`);

export default catalogue({
  // The rows of Inicio.
  row: { prepared: "Mensaje sin enviar", toSend: "Lo preparó tu agente", waitsYou: (who) => `${who} espera tu respuesta`, waitsThem: (who) => `Esperas a ${who}`, says: (who) => `${who} ha contestado` },
  name: "Lo que se ha dicho", you: "Tú", fresh: "Nuevo", agent: (program) => `con su agente (${program})`, yourAgent: (program) => `con tu agente (${program})`,
  seen: (who, when) => `${who} lo ha visto, ${when}.`, youSaw: (when) => `Dijiste que lo habías visto, ${when}.`,
  // The box. The answer that is kept is another thing, and its button says so.
  reply: (who) => `Contestar a ${who}`, add: "Añadir algo", ask: (who) => `Preguntar a ${who}`, write: (who) => `Escribir a ${who}`, keep: "Escribir lo que se guarda",
  readers: "Lo leerán quien preguntó y quien puede contestar. No escribas contraseñas.",
  ready: (program, when) => `Lo ha preparado tu agente${program ? ` (${program})` : ""}, ${when}. Solo lo ves tú.`, behind: "Lo preparó antes del último mensaje: léelo antes de enviarlo.",
  beside: "Tu agente ha preparado otro:", use: "Usar este",
  send: "Enviar", sending: "Enviando…", saw: "Visto", seeing: "Guardando…", drop: "Descartar", dropping: "Descartando…",
  full: "Ya hay 40 mensajes. Habladlo, y guardad aquí lo que decidáis.", over: "Ya está contestada, y lo que escribías no se ha enviado:", away: "Lo que escribías no se ha enviado:",
  changed: (who) => `${who} ha escrito mientras lo mirabas. Léelo antes de seguir.`,
  problems: {
    noMessage: "Escribe el mensaje.", longMessage: (n) => `El mensaje es muy largo: ${letters(n)}.`, invalid: "Ese mensaje no se puede enviar: tiene algún carácter que no se ve. Escríbelo sin copiar y pegar.",
    said: "No se ha enviado: han escrito mientras tanto. Lee el último mensaje y pulsa otra vez si lo tuyo sigue valiendo.",
    unknown: "No ha llegado la respuesta y no se sabe si se ha enviado. Lo que has escrito sigue aquí. Pulsa «Enviar» otra vez: no saldrá repetido.", down: "No se ha enviado. Lo que has escrito sigue aquí.",
    again: "El mensaje de antes sí se envió. Si envías este, serán dos.", another: "Tu agente ha cambiado lo que había preparado. Léelo antes de enviarlo.", taken: "Lo que preparó tu agente ya no está. Si lo que hay aquí sigue valiendo, pulsa «Enviar» otra vez.",
    full: "No se ha enviado: ya hay 40 mensajes.",
    notSeen: "No se ha guardado que lo has visto.", unsureSeen: "No se sabe si se ha guardado. Puedes pulsar otra vez.", notDropped: "No se ha descartado.", unsureDropped: "No se sabe si se ha descartado. Puedes pulsar otra vez.", denied: "Ya no tienes permiso para esto.",
  },
  // One's own questions, and the ones that wait for who asked, in the page of the client.
  client: { waitsYou: (who) => `${who} espera tu respuesta`, waitsThem: (who) => `Espera a ${who}`, asked: (who, when) => `Lo preguntó ${who}, ${when}.`, last: (who, text) => `${who}: ${text}`, open: "Contestar", read: "Leer la conversación", shut: "Cerrar", more: (n) => (n === 1 ? "Hay otra pregunta que espera a quien la hizo." : `Hay ${n} preguntas más que esperan a quien las hizo.`) },
});
