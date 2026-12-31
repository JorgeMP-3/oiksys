// OikSys frame v1 · the Spanish text of what the agent of a person leaves in their Inicio because it waits for their answer (left-home.js, left-paper.js).
import { catalogue } from "./client-words.js";

export default catalogue({
  // «Luis espera tu respuesta, en Slack», and once it is answered, for whoever reads the notices.
  waits: (who) => `${who || "Alguien"} espera tu respuesta`, answered: (who) => (who ? `Ya contestaste a ${who}, según tu agente` : "Ya lo contestaste, según tu agente"),
  where: (said, mail, name) => `${said}, en ${mail ? "tu correo" : name}`, wrote: (at) => `Te escribió ${at}`,
  mail: (box) => ["Tu correo", box].filter(Boolean).join(", "), channel: (name) => `En ${name}`, noSubject: "Sin asunto", from: (address) => `De ${address}`,
  by: "Te lo ha dejado aquí tu agente", alone: (program) => `«${program}». Solo lo ves tú. Se quita con «Hecho», a los siete días o cuando vea que has contestado.`,
  open: (mail, name) => (mail ? "Abrir el correo" : `Abrir ${name}`), done: "Hecho", past: "Quitado de tu Inicio", about: "Lo quita de tu Inicio. No envía nada",
});
