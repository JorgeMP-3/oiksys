// OikSys frame v1 · the Spanish text of «Lo que sabemos», in the page of a client (clients-context-view.js). What it shares
// with the other screens (Cerrar, Reintentar) is in es-work.js.
import { catalogue, phrase } from "./client-words.js";

const letters = (n) => (n === 1 ? "sobra 1 letra" : `sobran ${n} letras`);

export default catalogue({
  name: "Lo que sabemos",
  empty: { title: "Aún no hay nada escrito", write: "Empieza por lo que más te preguntan. Con una frase basta. Después lo leerá quien tenga permiso para ver lo que sabemos de este cliente.", read: "Aquí saldrá lo que el equipo escriba de este cliente." },
  down: "No se ha podido leer lo que sabemos de este cliente.",
  denied: { own: "No tienes permiso para leerlo. Dátelo en Administración.", other: "No tienes permiso para leerlo. En Administración te lo puede dar {who}.", open: "Abrir Administración" },
  acts: { first: "Escribir", more: "Escribir otra cosa", edit: "Cambiar", confirm: "Confirmar", remove: "Borrar", go: "Seguir escribiendo", drop: "Descartar" },
  state: { confirmed: "Confirmado", not: "Sin confirmar" },
  someone: "alguien del equipo",
  // Who said it and which day, when it is known: each one or both.
  said: (who, day) => `Lo dijo ${[who ?? "alguien", day].filter(Boolean).join(", ")}.`,
  wrote: (who, when) => `Lo escribió ${who}, ${when}.`, confirmed: (who, when) => `Lo confirmó ${who}, ${when}.`,
  // `over`: with an earlier one confirmed under it, for whoever may confirm, also what they have written themselves.
  waits: { you: "Falta confirmarlo.", other: "Falta que alguien lo confirme.", over: "Puedes hacerlo tú, y sustituirá a lo de abajo." },
  before: "Lo último confirmado",
  busy: { confirmed: "Confirmando…", deleted: "Borrando…", saving: "Guardando…" },
  half: { new: (title) => (title ? `Tienes a medias «${title}».` : "Tienes un texto a medias."), change: "Tienes un cambio a medias.", unknown: "No se sabe si se guardó." },
  form: { new: (client) => (client ? `Escribir de ${client}` : "Escribir"), edit: (title) => `Cambiar «${title}»`, title: "Título", exampleTitle: "Por ejemplo: a quién avisar", text: "Escríbelo como se lo dirías a un compañero", example: "Por ejemplo: a recepción, por teléfono y antes de las 14:00.", save: "Guardar", both: "Guardar y confirmar", later: "Guardar sin confirmar", mine: "Guardar lo mío", another: "Guardar como nuevo",
    about: { confirmed: "Si lo cambias, deja de estar confirmado. Lo de ahora no se pierde.", you: "Se guarda sin confirmar. Después lo puedes confirmar.", other: "Se guarda sin confirmar, hasta que lo confirme alguien con ese permiso." },
    keeps: "Si cierras sin guardar, se queda a medias en esta pestaña. No escribas contraseñas." },
  problems: {
    noTitle: "Escribe un título.", noText: "Escribe algo antes de guardar.", longTitle: (n) => `El título es muy largo: ${letters(n)}.`, longText: (n) => `El texto es muy largo: ${letters(n)}.`,
    invalid: "Ese texto no se puede guardar: tiene algún carácter que no se ve. Escríbelo sin copiar y pegar.",
    unknown: "No ha llegado la respuesta y no se sabe si se ha guardado. Lo que has escrito sigue aquí. Guárdalo otra vez: no saldrá repetido.",
    down: "No se ha guardado. Lo que has escrito sigue aquí.", unread: "Alguien lo ha cambiado antes y no se ha podido leer qué pone. Lo que has escrito sigue aquí.",
    denied: "Ya no tienes permiso para escribir esto. Lo que has escrito sigue aquí: cópialo antes de cerrar.", hidden: "Ya no puedes abrir esta página. Lo que has escrito sigue aquí: cópialo antes de cerrar.",
    gone: "Alguien ha borrado este texto. Lo que has escrito sigue aquí.",
    changed: (said) => ["Mientras escribías, este texto ha cambiado.", said, "Lo que has escrito sigue aquí."].filter(Boolean).join(" "), now: "Ahora pone", over: "Si guardas lo tuyo, queda en su lugar.",
  },
  // What was asked of a text and was not done.
  acted: { unknown: { confirmed: "No se sabe si se ha confirmado. Puedes pulsar otra vez.", deleted: "No se sabe si se ha borrado. Puedes pulsar otra vez." }, down: { confirmed: "No se ha confirmado.", deleted: "No se ha borrado." }, denied: { confirmed: "No se ha confirmado: ya no tienes permiso.", deleted: "No se ha borrado: ya no tienes permiso." }, changed: "Alguien lo ha cambiado antes. Esto es lo que hay ahora.", gone: "Alguien lo ha borrado antes." },
  remove: { title: (title) => `¿Borrar «${title}»?`, text: "Se borra también lo que decía antes, y no se puede recuperar.", half: "El cambio que tienes a medias también se pierde.", secret: "Si era una contraseña, cámbiala: las copias de seguridad la guardan un tiempo.", yes: "Borrar" },
  drop: { title: "¿Descartar lo que has escrito?", yes: "Descartar" },
  deleted: (who, when) => `${who} borró un texto, ${when}.`,
  // What an agent of whoever looks read last (oiksys.agent-reads.v1). The text may be another one since: «lo que había». `written`: whether there is any.
  agent: {
    read: (program, { known, questions }, when, written) => {
      const asked = questions === 1 ? "una pregunta" : "preguntas", here = written ? "leyó lo que había aquí" : "miró aquí";
      const did = !known ? phrase`leyó ${asked} de aquí` : !questions ? here : here + (written ? " y " : " y leyó ") + asked;
      return `Tu agente ${program} ${did}${known && questions || questions > 1 ? ". La última vez," : ""} ${when}.`;
    },
    all: "Todo lo que ha leído", down: "No se ha podido leer si tu agente ha leído esto.",
  },
  // In Inicio, to whoever wrote a text that somebody else has changed.
  changed: { label: "Cambio en «Lo que sabemos»", by: (who) => `Lo cambió ${who}`, before: "Antes", said: (who, when) => `Lo cambió ${who}, ${when}.`, open: (client) => `Abrir ${client}`,
    down: "No se ha podido leer qué dice ahora.", gone: "Este texto ya no está, o ya no lo puedes leer." },
  // In «Te toca», to whoever may confirm: what nobody has confirmed as it is now.
  unconfirmed: { label: "Sin confirmar", by: (who) => `Lo escribió ${who}`, you: "Lo escribiste tú", yours: (when) => `Lo escribiste tú, ${when}.`, edit: "Corregir", open: (client) => `Abrir ${client}`,
    ask: { edit: "Si está bien, confírmalo. Si no, corrígelo.", read: "Si está bien, confírmalo." }, down: "No se ha podido leer qué dice.", gone: "Este texto ya no está, o ya no lo puedes confirmar." },
  did: { written: "Guardado", both: "Guardado y confirmado", confirmed: "Confirmado", deleted: "Borrado", asked: "Preguntado", withdrawn: "Pregunta retirada", answered: "Ya tiene respuesta", said: "Mensaje enviado", seen: "Visto", drafted: "Enviado. Falta que alguien lo apruebe", approved: "Contestado" },
});
