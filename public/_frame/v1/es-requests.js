// OikSys frame v1 · the Spanish text of a question about a client: asking it from the page of that client, and answering it in
// Inicio (requests-view.js). What it shares with the other screens (Cerrar, Reintentar) is in es-work.js.
import { catalogue, phrase } from "./client-words.js";

const letters = (n) => (n === 1 ? "sobra 1 letra" : `sobran ${n} letras`);
const people = (n) => (n === 1 ? "1 persona" : `${n} personas`);
const someone = "alguien del equipo";
// Whoever has never signed in may have no name, and two people may have the same one: each name is said once and the rest are counted.
export const shownNames = (all) => {
  const known = [...new Set(all.filter(Boolean))];
  return known.length === all.length && all.length <= 3 ? known : known.slice(0, 2);
};
const names = (all, nobody = someone) => {
  const shown = shownNames(all), rest = all.length - shown.length;
  return !shown.length ? nobody : rest ? `${shown.join(", ")} y ${rest} más` : new Intl.ListFormat("es", { type: "disjunction" }).format(shown);
};

export default catalogue({
  someone, agent: "tu agente",
  // The rows of Inicio. The title is the question.
  row: { prepared: "Pregunta sin enviar", toSend: "La preparó tu agente", question: "Pregunta", answered: "Respuesta", asks: (who) => `Pregunta ${who}`, waits: "Hay una respuesta sin aprobar", answers: (who) => `Contesta ${who}`, reply: (who) => `${who} te ha contestado` },
  asked: (who, when, program) => `${who}${program ? `, con su agente (${program})` : ""}, ${when}`, by: "Pregunta",
  down: "No se ha podido leer la pregunta.", gone: "Esto ya no está en tu lista.",
  // What is already written, before answering.
  known: { name: "Ya está escrito", none: phrase`De este cliente no hay nada escrito todavía.`, office: "No hay nada escrito todavía.", answers: "Esto ya lo contesta", only: "Si nada de esto lo contesta, lo escribirá otra persona." },
  write: "Escribir la respuesta", resume: "Seguir escribiendo",
  form: {
    title: (who) => `Contestar a ${who}`, yours: "Lo que has escrito", name: "Título", text: "Respuesta", example: "Por ejemplo: a 30 días, por transferencia.", look: "Ver cómo queda", looking: "Guardando…",
    about: "Todavía no lo lee nadie: antes se aprueba.", keeps: "Si cierras, se queda a medias y solo lo ves tú. No escribas contraseñas.",
  },
  // Another answer that they have half written, under the one that there is.
  mine: { name: "Tienes otra respuesta a medio escribir", drop: "Dejar la mía" },
  // What is approved, word by word.
  kept: {
    name: "Esto es lo que se guardará", wrote: (who, when, program) => `Lo escribió ${program ? `el agente de ${who} (${program})` : who}, ${when}.`, yours: (when, program) => (program ? `Lo escribió tu agente (${program}), ${when}.` : `Lo escribiste tú, ${when}.`),
    // The note that the answer comes from, when whoever wrote it said which.
    from: "Sale de", sure: (who, when) => `Lo confirmó ${who}, ${when}.`, yourself: (when) => `Lo confirmaste tú, ${when}.`, unsure: "Nadie ha confirmado este texto.", moved: "Ha cambiado desde que se escribió esta respuesta. Léelo antes de aprobar.",
    readers: (n) => `Hoy lo pueden leer ${people(n)}.`,
    where: (client, n) => `Quedará en «Lo que sabemos» de ${client}, confirmado con tu nombre. Hoy lo pueden leer ${people(n)}.`,
    place: "¿Dónde va?", another: "Como un texto más", instead: (title) => `En lugar de «${title}»`, now: "Ahora dice:",
    // The ones that nobody has to look at to finish. With one of them chosen, its line says which.
    others: (title) => `Cambiar una nota que ya hay${title ? `: «${title}»` : ""}`, already: (title) => `Ya está escrito así en «${title}»: no se escribe otra vez.`,
    stuck: phrase`Esta respuesta no se puede aprobar: quien la escribió ya no puede escribir aquí, y tú tampoco. Descártala.`,
    read: "He leído el cambio", above: "Para seguir, pulsa arriba «He leído el cambio».", approve: "Aprobar", approving: "Aprobando…", change: "Cambiar", discard: "Descartar", discarding: "Descartando…",
  },
  discard: { title: "¿Descartar esta respuesta?", text: "La pregunta vuelve a esperar.", yes: "Descartar" },
  // Under the words of an answer to a question of oneself.
  reply: { asked: "Lo preguntaste tú", kept: (client) => `Queda escrito en lo que sabemos de ${client}`, was: (client) => `Dice que ya estaba escrito en lo que sabemos de ${client}`, changed: (client) => `Alguien lo ha cambiado después. Así está ahora en lo que sabemos de ${client}` },
  answer: { new: (who, when) => `Contestó ${who}, ${when}.`, still_right: (who, when) => `${who} dice que ya estaba escrito, ${when}.`, deleted: (who, when) => `${who} borró después lo que contestaba, ${when}.`, open: (client) => `Abrir ${client}` },
  problems: {
    noTitle: "Escribe un título.", noText: "Escribe la respuesta.", longTitle: (n) => `El título es muy largo: ${letters(n)}.`, longText: (n) => `La respuesta es muy larga: ${letters(n)}.`,
    invalid: "Ese texto no se puede guardar: tiene algún carácter que no se ve. Escríbelo sin copiar y pegar.",
    unknown: "No ha llegado la respuesta y no se sabe si se ha guardado. Lo que has escrito sigue aquí. Pulsa otra vez: no saldrá repetido.", down: "No se ha guardado. Lo que has escrito sigue aquí.",
    denied: "Ya no tienes permiso para contestar esto. Lo que has escrito sigue aquí: cópialo antes de cerrar.", gone: "Esta pregunta ya no está pendiente. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
    away: "Esta pregunta ya no está, o ya no la ves. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
    draft: (who) => `Mientras escribías, ${who} ha escrito otra respuesta. Lo tuyo sigue aquí. Si sigues, queda en su lugar.`, own: "Lo que enviaste antes sí se guardó. Si sigues, queda esto en su lugar.",
    dropped: "Mientras escribías se ha descartado la respuesta que cambiabas. Lo que has escrito sigue aquí.", unread: "No se ha podido comprobar si la pregunta sigue pendiente. Lo que has escrito sigue aquí.",
  },
  // What was asked of an answer and was not done.
  acted: {
    choice: "Elige dónde va.", corrected: "No se ha guardado: tienes otra respuesta a medio escribir.", unknown: "No se sabe si se ha guardado. Puedes pulsar otra vez: no saldrá repetido.", down: "No se ha guardado.", invalid: "No se ha guardado.", denied: "Ya no tienes permiso para esto.",
    draft: (who = "Alguien") => `${who} ha cambiado la respuesta mientras la mirabas. Esto es lo que hay ahora.`, written: (who = "Alguien") => `${who} ha escrito una respuesta mientras mirabas la pregunta.`,
    agent: "Tu agente", own: "Has escrito una respuesta en otro sitio. Esto es lo que hay ahora.", dropped: "La respuesta que mirabas se ha descartado.", context: phrase`Mientras lo mirabas ha cambiado lo que está escrito aquí. Míralo otra vez antes de aprobar.`,
  },
  // Asking, from the page of the client.
  ask: {
    open: "Preguntar", more: "Preguntar otra cosa", title: (client) => (client ? `Preguntar sobre ${client}` : "Preguntar"), question: "¿Qué necesitas saber?", example: "Por ejemplo: ¿cómo paga?", whom: "¿A quién?",
    names,
    reading: "Buscando quién puede contestar…", none: phrase`Ahora nadie más puede contestar aquí.`, areasDown: "No se ha podido leer quién puede contestar.",
    about: "Lo que contesten se queda en «Lo que sabemos», y lo leerá quien ya puede leerlo. No escribas contraseñas.", send: "Preguntar", sending: "Preguntando…",
    problems: {
      noQuestion: "Escribe la pregunta.", longQuestion: (n) => `La pregunta es muy larga: ${letters(n)}.`, noArea: "Elige a quién se lo preguntas.", invalid: "Esa pregunta no se puede enviar: tiene algún carácter que no se ve. Escríbela sin copiar y pegar.",
      unknown: "No ha llegado la respuesta y no se sabe si se ha enviado. Lo que has escrito sigue aquí. Pulsa «Preguntar» otra vez: no saldrá repetida.", down: "No se ha enviado. Lo que has escrito sigue aquí.",
      denied: "Ya no tienes permiso para preguntar esto. Lo que has escrito sigue aquí: cópialo antes de cerrar.", gone: "Ya no puedes abrir esta página. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
      area: "Ahí ya no puede contestar nadie. Elige otra vez.", different: "La pregunta de antes sí se envió, y está en «Lo que sabemos». Si envías esta, serán dos.",
      withdrawn: "Esta pregunta ya se envió, y después se retiró. Si quieres hacerla otra vez, pulsa «Preguntar».",
    },
  },
  // What their agent prepared, in Inicio: only they have it, and only they send it.
  prepared: {
    whom: "A quién", from: (people, area) => (area && people !== area ? `${people}, de ${area}` : people), about: "Sobre", text: (title) => `El texto «${title}»`, by: "La preparó", agent: (program, when) => `Tu agente${program ? ` (${program})` : ""}, ${when}`,
    note: "Todavía no la ha visto nadie. Si la envías, sale en tu nombre, con estas palabras.", send: "Enviar", sending: "Enviando…", change: "Cambiar", discard: "Descartar", discarding: "Descartando…",
    nobody: (area) => `Ahora no puede contestar nadie${area ? ` de ${area}` : ""}. Pulsa «Cambiar» para elegir a quién va.`, title: "Cambiar la pregunta",
    throwing: { title: "¿Descartar esta pregunta?", text: "No la ha visto nadie. Se borra y no se puede recuperar.", yes: "Descartar" },
    elsewhere: "También has cambiado a quién va. Todavía no la ha visto nadie.",
    acted: { corrected: "No se ha enviado: en otra página habías escrito otra cosa. Es lo que ves ahora.", unknown: "No se sabe si se ha enviado. Puedes pulsar otra vez: no saldrá repetida.", down: "No se ha enviado.",
      invalid: "No se ha enviado: lleva caracteres que no se ven. Pulsa «Cambiar» para quitarlos y lee la pregunta antes de enviarla.", denied: "Ya no tienes permiso para esto.", notThrown: "No se ha descartado.", unsure: "No se sabe si se ha descartado. Puedes pulsar otra vez." },
    problems: {
      corrected: "No se ha enviado: en otra página habías escrito otra cosa. Si pulsas «Enviar» otra vez, sale lo que ves aquí.",
      unknown: "No ha llegado la respuesta y no se sabe si se ha enviado. Lo que has escrito sigue aquí. Pulsa «Enviar» otra vez: no saldrá repetida.",
      gone: "Esta pregunta ya se envió o se descartó. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
      away: "Esta pregunta ya no está, o ya no la ves. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
    },
  },
  // Nobody else can answer. How it is solved is one press away: the owner reads what to do, and the others, whom to ask.
  alone: {
    name: "Ahora no puedes preguntar a nadie",
    own: phrase`Nadie más puede contestar sobre este cliente. Da permiso a otra persona del equipo para ver este cliente y para leer, escribir y confirmar «Lo que sabemos». Si aún no está, invítala antes.`,
    other: phrase`Nadie más puede contestar sobre este cliente. Pide a {who} que otra persona del equipo pueda contestar.`, open: "Abrir Administración",
    office: { own: "Nadie más puede contestar aquí. Da permiso a otra persona del equipo para abrir esta página y para leer, escribir y confirmar «Lo que sabemos». Si aún no está, invítala antes.",
      other: "Nadie más puede contestar aquí. Pide a {who} que otra persona del equipo pueda contestar." },
  },
  // One's own questions, in the page of the client.
  own: {
    waiting: "Esperando respuesta", drafted: "Falta aprobar la respuesta", said: (when, program) => (program ? `Lo preguntó tu agente (${program}), ${when}.` : `Lo preguntaste ${when}.`), who: (names) => `Lo puede contestar ${names}.`, nobody: "Ahora no lo puede contestar nadie.",
    withdraw: "Retirar", withdrawing: "Retirando…", answers: (question) => `Contesta a tu pregunta: «${question}»`, deleted: (question, who) => `${who} contestó a «${question}», y después se borró.`,
    down: "No se han podido leer tus preguntas.", more: (n) => (n === 1 ? "Hay otra pregunta tuya más antigua." : `Hay ${n} preguntas tuyas más antiguas.`),
    acted: { unknown: "No se sabe si se ha retirado. Puedes pulsar otra vez.", down: "No se ha retirado." },
  },
  withdraw: { title: "¿Retirar esta pregunta?", text: "Se borra también lo que alguien haya empezado a contestar.", yes: "Retirar" },
});
