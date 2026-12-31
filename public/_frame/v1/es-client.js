// OikSys frame v1 · the Spanish text of the page of a client (client-view.js) and of the form of its card (client-card-view.js).
// What it shares with the other screens is in es-work.js.
import { agree, catalogue, phrase } from "./client-words.js";

export default catalogue({
  office: {
    line: "Cómo hacemos las cosas aquí", team: "Lo lee todo el equipo", more: "Más de la oficina", down: "No se ha podido leer lo que sabemos.",
    find: "Busca en lo que sabemos de la oficina", example: "Vacaciones, furgoneta, impresora…",
    add: "Apuntar algo", empty: "Se llena con lo que preguntáis", fills: (team) => team ? "Quien lo sabe contesta una vez, y se queda escrito para todos." : "Quien lo sabe contesta una vez, y se queda escrito aquí.",
    mine: "Lo has preguntado tú. Aquí irá la respuesta", waits: (who) => `${who} lo ha preguntado. Aquí irá la respuesta`,
    sign: "Confirmado con tu nombre", options: "Más opciones",
    none: (words) => `Nadie ha escrito nada sobre «${words}»`, ask: "Preguntárselo al equipo", write: "Escribirlo yo",
    title: "Qué te preguntan", text: "Qué contestas", about: "Qué día sale el contenedor del papel", how: "El martes. Hasta diciembre era el lunes",
    close: "Dejarlo", escape: "Esc", secret: "Nada de contraseñas.", enter: "Intro",
    asked: (who) => `${who} lo pregunta al equipo`, reply: (who) => `Escribe la respuesta para ${who}`, answer: (who) => `Contestar a ${who}`,
    keeps: "Se queda escrito aquí, para el siguiente que lo pregunte.",
  },
  folder: "Su carpeta",
  who: "Quiénes son", write: "Escribirle", call: (name) => `Llamar a ${name}`, mail: (name) => `Escribir a ${name}`,
  lead: { due: (name, day) => `${name}, para ${day}`, late: (name, day) => `${name}, era para ${day}`, asks: (who, what) => `${who} ${what}`, large: "Verlo en grande", answer: "Contestar", see: "Verlo", open: (app) => `Verlo en ${app}`, others: "También te espera", waits: "Te espera", arrived: "Lo último que ha pasado", rest: (n) => `Ver ${n} más` },
  work: { name: "El trabajo", all: "Todo", going: "En marcha", done: "Terminado", show: "Qué trabajo se ve", none: { going: "No hay nada en marcha.", done: "Todavía no hay nada terminado." },
    empty: phrase`Todavía no hay piezas de ${agree("este", "esta")} cliente.`, first: (app) => `Subir la primera en ${app}`, rest: (n) => (n === 1 ? "Ver la que falta" : `Ver las ${n} que faltan`), more: (n, app) => `${n} más en ${app}` },
  piece: { on: (state, day) => `${state} ${day}`, due: (state, day) => `${state}, para ${day}`, late: (state, day) => `${state}. Era para ${day}` },
  tasks: { name: "Lo que te falta por hacer", all: "Las de todos, en Plane", open: (place) => `Abrir ${place}`, noDay: "sin día" },
  next: { name: "Lo próximo", at: (what, hour) => `${what}, a las ${hour}`, last: (what, day) => `${what}, ${day}` },
  known: { find: "Buscar en lo que sabemos", example: "Fotos, horario, precios…", none: (words) => `Nadie ha apuntado nada sobre «${words}».`, write: "Si lo sabes, apúntalo aquí abajo.",
    new: "Apunta algo nuevo", title: "Cómo se llama, en dos o tres palabras", save: "Guardar", you: (day) => `Lo confirmaste ${day}`, confirmed: (who, day) => `Lo confirmó ${who} ${day}`, wrote: (who, day) => `Lo escribió ${who} ${day}`, yours: (day) => `Lo escribiste ${day}`, waits: "falta confirmarlo" },
  acts: { card: "Cambiar logo, color y qué es", contact: "Añadir a alguien", more: phrase`Más de ${agree("este", "esta")} cliente`, edit: (name) => `Cambiar los datos de ${name}` },
  // Whoever may see who the client is and nothing else of it. {who}: the names of who administers.
  only: phrase`De ${agree("este", "esta")} cliente solo puedes ver quién es. Si necesitas más, pídeselo a {who}.`,
  empty: { contacts: phrase`Nadie ha apuntado aún con quién hablar en ${agree("este", "esta")} cliente.`, contact: "Apuntar a alguien", looks: "Poner su logo" },
  card: {
    title: (name) => `Logo, color y qué es ${name}`, line: "Qué es, en una línea", lineExample: "Por ejemplo: panadería con tres tiendas",
    logo: "Logo", choose: "Elegir un archivo", another: "Elegir otro", takeLogo: "Quitar el logo", colour: "Su color", noColour: "Sin color", chooseColour: "Elegir color", takeColour: "Quitar el color", without: "Sin logo se ve su inicial sobre su color.", save: "Guardar", saving: "Guardando…", mine: "Guardar lo mío",
    problems: { type: "Ese archivo no es una imagen que se pueda leer.", empty: "Esa imagen está vacía.", heavy: "Esa imagen no se puede hacer más pequeña. Prueba con otra.", line: "Esa línea no vale: 100 letras como máximo, sin saltos.", colour: "Ese color no vale.", logo: "Ese logo no se ha podido guardar. Prueba con otro archivo." },
  },
  contact: {
    new: (client) => `Con quién hablar en ${client}`, edit: (name) => `Los datos de ${name}`, name: "Nombre", role: "Qué hace allí", roleExample: "Por ejemplo: la dueña", phone: "Teléfono", email: "Correo", save: "Guardar", saving: "Guardando…", remove: "Quitar", mine: "Guardar lo mío",
    outside: "Son datos de una persona de fuera: apunta solo los que hagan falta para trabajar. Los verá quien vea este cliente.",
    problems: { name: "Escribe su nombre: 80 letras como máximo.", role: "Eso es muy largo: 80 letras como máximo.", phone: "Ese teléfono no vale. Escríbelo solo con números, espacios y «+».", email: "Ese correo no vale." },
  },
  // What went wrong when saving either of them.
  problems: {
    invalid: "Algo de lo escrito no se puede guardar. Escríbelo sin copiar y pegar.", unknown: "No ha llegado la respuesta y no se sabe si se ha guardado. Pulsa «Guardar» otra vez: no saldrá repetido.",
    down: "No se ha guardado. Lo que has escrito sigue aquí.", denied: phrase`Ya no puedes cambiar estos datos.`, gone: "Ya no está. Alguien lo ha quitado antes.",
    changed: (who) => `${who || "Alguien"} lo ha cambiado mientras escribías. Lo tuyo sigue aquí: si lo guardas, queda en su lugar.`, unread: "Alguien lo ha cambiado antes y no se ha podido leer qué pone. Prueba otra vez.",
  },
  down: phrase`No se han podido leer los datos de ${agree("este", "esta")} cliente.`,
  removed: (name) => `Has quitado a ${name}`, did: { card: "Guardado", contact: "Guardado", removed: "Quitado", kept: "No se ha quitado", waits: "Te sigue esperando" },
  decided: { sending: "Enviando tu respuesta…" },
  ago: { now: "Ahora mismo", minutes: (n) => (n === 1 ? "Hace un minuto" : `Hace ${n} minutos`) },
  // The answer to a question that comes from a note, under it.
  answer: {
    someone: "Alguien", asks: (who, day) => `${who} pregunta${day ? ` ${day}` : ""}:`, yourAgent: "Tu agente", agentOf: (who) => `El agente de ${who}`, you: "Tú",
    withThis: (from) => (from === "Tú" ? "Has propuesto contestarle con esto." : `${from} propone contestarle con esto.`), words: (from) => (from === "Tú" ? "Has escrito:" : `${from} ha escrito:`),
    changed: "La nota ha cambiado después: puede que la respuesta sea de antes.", send: (who) => `Enviárselo a ${who}`, sendNote: "Contestar con esta nota", see: "Ver la respuesta", other: "Contestar otra cosa",
    sending: (who) => `Se lo envías a ${who}…`, sent: "Respuesta enviada",
    problems: { draft: "Alguien ha cambiado la respuesta mientras tanto. Mírala en Inicio.", context: "Alguien ha cambiado lo que sabemos mientras tanto. Vuelve a mirarlo.", gone: "Ya está contestada.", denied: "Ya no puedes contestar a esto.", area: "Ahora no se puede contestar a esto.",
      unknown: "No se sabe si se ha enviado. Puedes volver a intentarlo: no se envía dos veces.", down: "No se ha enviado." },
  },
});
