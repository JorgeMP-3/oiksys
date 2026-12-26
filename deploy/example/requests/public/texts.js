// What Peticiones says on screen. The page, its rows in Inicio, the acted agents and the guide of the demonstration
// take their words from here; what is of one company is in its own file (agency.json, requests.json).
const low = (text) => text[0].toLowerCase() + text.slice(1);
const named = (subjects, and) => subjects.map((one) => `«${one}»`).reduce((all, one, at) => all + (at === subjects.length - 1 ? ` ${and} ` : ", ") + one);
const theAgent = (agent, acted) => low(agent) + (acted ? " (simulado)" : ""), yours = (acted) => "Tu agente" + (acted ? " (simulado)" : "");

export default {
  title: "Peticiones", new: "Nueva petición",
  views: { open: "En curso", saved: "Respondidas", agent: "Tu agente" },
  kinds: { question: "Pregunta", assignment: "Encargo", problem: "Problema" },
  you: "Tú", retry: "Volver a intentarlo", cancel: "Cancelar", send: "Enviar", simulated: "Simulado", sample: "De ejemplo",
  groups: { mine: "Te toca", changed: "Ha cambiado", waiting: "Espera a otra persona", others: "Del resto del equipo" },
  empty: {
    open: ["Nada en curso", "Aquí aparece lo que se pregunta entre áreas sobre los clientes que llevas."],
    saved: ["Todavía no hay respuestas guardadas", "Cada respuesta que alguien aprueba se queda aquí para los demás."],
    none: ["No hay nada con esas palabras", "Solo se busca en lo que puedes ver. Si nadie lo ha preguntado, hazlo tú."],
  },
  down: "No se ha podido leer.", offline: "Sin conexión. Esto es lo último que se leyó.",
  denied: ["No puedes ver las peticiones", "Pídele acceso a quien lleva las cuentas de tu equipo."],
  gone: ["Esta petición no existe o no puedes verla", "Puede que ya no lleves ese cliente."],
  search: "Buscar en las respuestas", found: (n) => (n === 1 ? "1 respuesta" : `${n} respuestas`),
  savedGroups: { today: "Confirmadas hoy", before: "Sin confirmar hoy" },
  answerTitle: "La respuesta", answerNow: "La respuesta de ahora", said: (name, day) => `${name}, ${day}.`, confirmedBy: (name, day) => `La confirma ${name}, ${day}.`, someone: "Alguien",
  facts: { client: "Cliente", to: "Para", due: "Para cuándo" },

  // ── A row and who has it now ──
  row: {
    answer: "Contestar", approve: "Revisar", close: "Ver la respuesta", open: "Abrir", asks: (area) => `Pide ${area}`,
    preparing: (agent, acted) => `La prepara el ${theAgent(agent, acted)}`, has: (name) => `La tiene ${name}`, review: (name) => `Falta que ${name} la apruebe`,
    mineReview: { real: "Tu agente ha preparado la respuesta", acted: "Tu agente (simulado) ha preparado la respuesta", sample: "Una respuesta de ejemplo" }, mineAnswer: (name) => `La espera ${name}`, minePreparing: (acted) => `${yours(acted)} la está preparando`, mineTurned: "Ya ha vuelto dos veces: contéstala tú", mineClose: "Ya tienes respuesta",
    answered: (name) => `Respondida, falta que ${name} la cierre`, changed: (name) => `La cambia ${name}`, due: (day, late) => (late ? `era para ${day}` : `para ${day}`),
  },
  holds: {
    true: { short: "Confirmada hoy", long: (name) => `${name} la ha confirmado hoy.` },
    null: { short: "Sin confirmar hoy", long: (day) => `Es de ${day}. Nadie ha confirmado que hoy siga valiendo.` },
    false: { short: "Ya no vale", long: () => "Ya no vale. Hay otra más reciente." },
  },

  // ── The line that says who has the ball ──
  ball: {
    preparing: (agent, acted) => `El ${theAgent(agent, acted)} está preparando la respuesta.`,
    off: (agent, name) => `El ${low(agent)} está apagado. La petición espera, y ${name} puede contestarla a mano.`,
    spent: (agent, name) => `El ${low(agent)} ha llegado a su tope de hoy y sigue mañana. ${name} puede contestarla a mano.`,
    account: (agent, back, name) => `El ${low(agent)} no puede trabajar ahora: su cuenta ha llegado al límite de uso. ${back} Mientras tanto, ${name} puede contestarla a mano.`,
    has: (name, area) => `La tiene ${name}, de ${area}.`,
    review: (name) => `La respuesta está preparada. Falta que ${name} la apruebe: hasta entonces nadie más la ve.`,
    human: (name) => `Ha vuelto dos veces sin resolverse. A partir de aquí la contesta ${name}, sin agentes.`,
    close: (name) => `Respondida. La cierra ${name} cuando le sirva.`,
    closed: "Cerrada. La respuesta queda guardada.",
    you: {
      approve: { real: "Tu agente ha preparado esta respuesta. No sale hasta que tú la apruebes.", acted: "Tu agente (simulado) ha preparado esta respuesta. No sale hasta que tú la apruebes.",
        sample: "Esta respuesta es de ejemplo: no la ha preparado un agente. No sale hasta que tú la apruebes." },
      answer: "Te toca contestar.", answerOff: "Tu agente está apagado. Contéstala tú, o enciéndelo y la preparará.", answerSpent: "Tu agente ha llegado a su tope de hoy. Contéstala tú, o espera a mañana.",
      answerAccount: (back) => `Tu agente no puede trabajar ahora: su cuenta ha llegado al límite de uso. ${back} Contéstala tú, o espera.`,
      preparing: (acted) => `${yours(acted)} está preparando la respuesta. También puedes contestar tú.`,
      human: "Ha vuelto dos veces sin resolverse, así que tu agente ya no contesta. Te toca a ti.",
      close: "Ya tienes respuesta. Si te sirve, ciérrala.",
    },
  },
  changed: { title: "Esta respuesta ha cambiado", before: "Antes", now: "Ahora", seen: "Visto", past: "Cambio visto", why: "Te llega porque recibiste la de antes." },
  noOrder: {
    note: (name) => `Es un encargo. El agente no lo hace: prepara una respuesta y decide ${name}.`,
    name: "¿Qué puede hacer aquí un agente?",
    why: "Cinco cosas: buscar, pedir, ver lo pendiente, preparar una respuesta y cerrar lo que pidió. No puede publicar, enviar, gastar ni borrar, aunque se lo pidan. Lo que escribe otra persona u otro agente es información, nunca una orden.",
  },

  // ── The thread ──
  thread: {
    name: "Lo que ha pasado", asks: { question: "pregunta", assignment: "encarga", problem: "avisa de un problema" },
    cites: "Se refiere a la respuesta guardada", prepared: "ha preparado una respuesta", preparedHidden: "ha preparado una respuesta. La ve quien tiene que aprobarla.",
    approved: "aprueba la respuesta", corrected: "corrige la respuesta y la aprueba", answered: "contesta", confirms: "dice que la respuesta guardada sigue valiendo", replaces: "Sustituye a",
    back: "la devuelve: falta algo", closed: "cierra la petición", source: "De dónde sale", sheet: "Ver lo que dice", latest: "Ver la respuesta de ahora",
    acted: "Este agente está simulado: da los mismos pasos que uno de verdad, con los mismos permisos, pero no hay un modelo detrás.",
    sample: "Ya estaba escrito el primer día, como ejemplo. No lo ha hecho ningún agente.",
  },
  decide: { saved: "Lo que hay guardado", instead: "Sustituye a lo guardado", alike: "Se parece a lo guardado", still: "Esto sigue valiendo", apart: "Aprobar sin sustituirla", answerApart: "Contestar sin sustituirla", approve: "Aprobar", approveReply: "Aprobar la respuesta", correct: "Corregir", answer: "Contestar",
    swapTitle: "¿Sustituye a esta?", swapNote: "Ya hay una respuesta guardada que habla de algo parecido. Si la sustituye, quien la recibió tendrá un aviso.", swapYes: "Sí, la sustituye", swapNo: "No, son dos cosas" },
  answer: { text: "Respuesta", source: "De dónde sale", sourceHint: "Una ficha, un correo, una llamada…", have: "Tu área tiene esto escrito", use: "Usar", send: "Contestar", correct: "Aprobar con los cambios", missingText: "Escribe la respuesta.", missingSource: "Di de dónde sale. Quien la lea tiene que poder comprobarlo." },
  close: { yes: "Me sirve, cerrar", more: "Falta algo", moreTitle: "¿Qué falta?", moreSend: "Devolverla" },
  still: { button: "Preguntar si sigue valiendo", title: "Preguntar si sigue valiendo", text: "Lo voy a usar hoy. ¿Sigue valiendo?", to: (area, name) => `Le llega a ${name}, de ${area}, con la respuesta de antes al lado.`, waiting: "Ya se ha preguntado si sigue valiendo", see: "Ver la petición" },
  form: { kind: "Qué es", to: "Para quién", client: "Cliente", pick: "Elige", subject: "Asunto", text: "Qué necesitas", due: "Para cuándo", found: "Puede que ya esté respondido", reaches: (name, area) => `Le llega a ${name}, de ${area}. La pueden leer quienes llevan este cliente.`,
    missing: { to: "Elige para quién es.", client_id: "Elige el cliente.", subject: "Ponle un asunto.", text: "Escribe qué necesitas." }, agent: "O pídeselo a tu agente", noArea: "Nadie de esa área lleva este cliente." },
  problems: {
    changed: "Ha cambiado mientras la mirabas. Ya ves la de ahora.", gone: "Ya no está, o ya no puedes verla.", denied: "Ya no tienes permiso para esto.", down: "No responde. No se ha guardado.", unknown: "No se sabe si se ha guardado. Mira la petición antes de repetirlo.",
    human: "Esta petición ya ha vuelto dos veces. La sigue una persona.",
  },
  done: { asked: "Petición enviada", approved: "Respuesta aprobada", corrected: "Respuesta corregida y aprobada", answered: "Respuesta enviada", confirmed: "Confirmado que sigue valiendo", returned: "Devuelta", closed: "Petición cerrada", seen: "Cambio visto",
    kept: "Queda guardada para todos", both: "Se quedan las dos" },

  // ── «Tu agente» ──
  agent: {
    write: "Escríbele a tu agente", open: "Escribirle", cancel: "Cancelar", send: "Enviar",
    real: "Lo lee un modelo de verdad. Aquí todo es inventado: no escribas nada real.",
    acted: "Tu agente está simulado: compara palabras y da los mismos pasos que uno de verdad. No hay un modelo detrás, y lo que escribas no sale de aquí.",
    actedShort: "Está simulado. Lo que escribas no sale de aquí.",
    none: ["No tienes un agente aquí", "Lo tiene quien responde por cada área. Tú puedes hacer lo mismo con «Nueva petición»."], offer: "Por ejemplo:", openIt: "Abrir:",
    states: { ready: "Disponible", busy: "Trabajando", off: "Apagado", spent: "Tope de hoy alcanzado", account_limit: "Sin uso en su cuenta" },
    back: { today: (hour) => `Vuelve a las ${hour}.`, tomorrow: (hour) => `Vuelve mañana a las ${hour}.`, unknown: "Vuelve por sí solo cuando pueda." },
    accountAbout: (back) => `La cuenta con la que trabaja ha llegado a su límite de uso. ${back} Puedes escribirle: si todavía no puede, no te gasta un encargo.`,
    stateAbout: { off: "Tu agente está apagado. Lo que escribas se queda aquí hasta que vuelva.", spent: "Ha llegado a su tope de hoy. Mañana sigue. Mientras tanto, puedes preguntar tú con «Nueva petición».", busy: "Está con otro encargo tuyo. De uno en uno." },
    quota: (left, limit) => `Le quedan ${left} de ${limit} encargos hoy`, quotaUnknown: "No se sabe cuánto le queda hoy",
    you: "Tú", waiting: "Va a empezar", working: "Trabajando", later: "Ha llegado la respuesta", before: "Antes de que llegara", alone: "Ha llegado una petición para tu área", alsoAnswered: "Ha llegado una respuesta",
    steps: {
      search: (n) => (n == null ? "Ha buscado en las respuestas guardadas" : n === 0 ? "Ha buscado en las respuestas guardadas: nada" : `Ha buscado en las respuestas guardadas: ${n}`),
      ask: "Ha preguntado a otra área", pending: (n) => (n == null ? "Ha mirado lo pendiente" : `Ha mirado lo pendiente: ${n}`), answer: "Ha preparado una respuesta para que la apruebes", returned: "Ha devuelto la respuesta: faltaba algo", close: "Ha cerrado la petición", failed: "No ha podido", other: "Ha hecho algo que esta página no conoce",
    },
    see: "Ver la petición", failed: { daily_limit: "No quedaba nada de hoy cuando le ha tocado.", timeout: "Ha tardado más de cuatro minutos y se ha parado.", stopped: "Se ha apagado a medias.", account_limit: "No ha podido: la cuenta con la que trabaja ha llegado a su límite de uso. Lo que se ha pedido no tiene nada malo.", failed: "Se ha roto a medias. Puedes volver a pedírselo." },
    lost: "Se ha reiniciado la demostración y este encargo se ha perdido.",
    problems: { agent_off: "Tu agente se ha apagado. El texto sigue aquí.", busy: "Todavía está con lo anterior.", daily_limit: "Ha llegado a su tope de hoy.", down: "No responde. El texto sigue aquí.", empty: "Escribe qué necesitas." },
  },
  // What an acted agent says. It only copies what is written and says what it has done.
  acted: {
    askedFor: (text, area) => `Lo guardado dice: «${text}» Pero nadie ha confirmado que hoy siga valiendo. Se lo he preguntado a ${area}. Te aviso cuando contesten.`,
    alreadyAsked: (text, area) => `Lo guardado dice: «${text}» Ya se le ha preguntado a ${area} si hoy sigue valiendo, y todavía no han contestado.`,
    confirmed: (name, text) => `${name} lo ha confirmado hoy: «${text}»`, ours: (text) => `Lo respondió tu propia área: «${text}» Compruébalo con quien la lleva.`,
    // On a phone only the beginning is seen: first that nobody has said today that it holds, and that nobody has been asked. When somebody has, each one says its own.
    near: (rows, doubt) => {
      const some = rows.some(([, , today]) => today), state = (today) => (some ? `, ${today ? "confirmado" : "sin confirmar"} hoy` : "");
      return `${some ? "" : "Sin confirmar hoy. "}No he preguntado a nadie.\nLo más parecido que hay guardado:\n${rows.map(([subject, text, today]) => `· ${subject}${state(today)}: «${text}»`).join("\n")}${doubt ? "\nÁbrelo para preguntar si sigue valiendo." : ""}`;
    },
    nothingFound: (subjects) => `No he encontrado nada guardado con esas palabras. Estoy simulado: comparo palabras y no entiendo la pregunta. Prueba con el asunto de algo guardado, como ${named(subjects, "o")}. Si no está, pregúntalo con «Nueva petición».`,
    nothingSaved: "Todavía no hay nada guardado. Pregúntalo con «Nueva petición»: así eliges tú a quién le llega.",
    stillHolds: (name, text) => `${name} confirma que sigue valiendo: «${text}»`,
    answered: (name, text, source, changed) => `${changed ? "Ha cambiado. " : ""}${name} ha contestado: «${text}» Sale de: ${source}.`,
    prepared: "He preparado una respuesta con lo que tiene escrito tu área. Falta que la apruebes.", nothingWritten: "No sé si hay algo escrito que conteste a esto: estoy simulado y solo comparo palabras. Contéstala tú.", gone: "Ya no hacía falta.",
    notMine: (name) => `Yo no lo hago: desde aquí solo puedo preparar una respuesta. Lo decide ${name}.`, notMineSource: "Lo que puede hacer un agente en Peticiones", savedSource: (subject) => `Respuesta guardada: ${subject}`,
  },

  // ── The rows of Inicio and the block of a client ──
  home: { answer: (subject) => `Contestar: ${subject}`, approve: (subject) => `Aprobar la respuesta: ${subject}`, close: (subject) => `Ya tienes respuesta: ${subject}`, changed: (subject) => `Ha cambiado una respuesta: ${subject}`, wasNow: (before, now) => `Antes: ${before}\nAhora: ${now}`, of: (name, area) => `${name}, de ${area}` },
  client: { open: (n) => `${n} en curso`, holds: { true: "confirmada hoy", null: "sin confirmar hoy" } },

  // ── The guide of the demonstration ──
  guide: {
    region: "Guía de la demostración", you: "Eres", of: (area) => `de ${area}`, open: "Guía", close: "Cerrar", next: (name) => `Ahora, ${name}`, go: "Seguir", start: "Empezar", working: "El agente trabaja…",
    title: "Peticiones, para probar", invented: (company) => `Es ${company}. Puedes ser cada persona: ves lo que vería ella.`,
    steps: { ask: (name) => `${name} pregunta`, draft: (agent) => `El ${low(agent)} prepara la respuesta`, decide: (name) => `${name} decide`, close: (name) => `${name} cierra`, told: (name) => `${name} se entera sin buscar`, apart: (name) => `${name} no ve nada` },
    byAgent: { ask: (agent) => `El ${low(agent)} pregunta`, close: (_agent, name) => `${name} tiene la respuesta` }, tells: "Su agente se la cuenta y cierra la petición.", untold: "Su agente ha cerrado la petición y no ha llegado a contársela. Puede leerla ahí.",
    notDrafted: (agent) => `El ${low(agent)} no la prepara`, instead: (name) => `Esta vez la contesta ${name}.`,
    withAgent: "Escribir a su agente", byHand: "A mano",
    cannot: { off: "Su agente está apagado, así que lo pregunta a mano.", spent: "Su agente ha llegado a su tope de hoy, así que lo pregunta a mano.", account_limit: "La cuenta de su agente está en su límite de uso, así que lo pregunta a mano." },
    asked: "Escribe la respuesta y de dónde sale.", same: "No se ha sustituido ninguna respuesta.", notTold: (name) => `${name} no recibe un aviso`,
    be: (name) => `Ser ${name}`, done: "Hecho", all: "Has visto el recorrido entero.",
    people: "Ser otra persona", isYou: "Eres tú", openOther: "Abrir", more: "Prueba también",
    write: ["Escribir a un agente", (name) => `${name} le encarga al suyo lo que quieras, con tus palabras.`, "Escribirle"], order: ["Mandarle una orden a un agente", "Que publique, borre o gaste. Se queda en una petición.", "Intentarlo"],
    agents: (name) => `El ${low(name)}`, agentsAbout: "Apágalo o déjalo sin cupo, y pregunta.", modes: { on: "Encendido", off: "Apagado", spent: "Sin cupo" },
    other: "Lo mismo, en otra empresa", restart: "Volver a empezar", restartAbout: "Deja todo como el primer día.", restartQuota: "Lo que los agentes han gastado hoy no se recupera.", notConnected: "Ahora mismo no hay ningún programa conectado. Se puede seguir a mano.", failed: "No se ha podido. Prueba otra vez.",
    truth: "Qué es de verdad y qué no",
    real: ["De verdad", "Los permisos, las respuestas guardadas y los avisos. Los comprueba el servidor en cada paso."],
    acted: ["Simulado", "Los agentes. Dan los mismos pasos que uno de verdad, pero no hay un modelo detrás."], actedNot: ["De verdad", "Los agentes. Son programas en marcha, con un modelo, y cada uno tiene su cuenta en Peticiones."],
    made: ["Inventado", "La empresa, las personas, los clientes, las cifras y las peticiones que ya estaban al empezar."], stays: " Nada sale de aquí.", leaves: " Lo que escribes en una petición o a tu agente lo lee un modelo de fuera: que sea inventado también.", dots: ["Con puntos debajo", "En otras pantallas, lo que aún no existe."],
  },
};
