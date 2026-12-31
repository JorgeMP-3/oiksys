// The Spanish text of what the bot of the company says (oiksys.telegram.v1, sections 3 to 5), and of the page where whoever administers puts its key.
const day = (value) => new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
/** «las 12:40», or «mañana a las 12:40»: Telegram never asks for more than a day, or that is what is waited. */
const hour = (value) => (new Date(value).toDateString() === new Date().toDateString() ? "" : "mañana a ") + "las " + new Date(value).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });

export default {
  bot: {
    linked: (name) => `Este Telegram queda enlazado con ${name} en OikSys. Si no lo has pedido tú, bloquea este bot.`,
    taken: "Este Telegram ya está enlazado con otra persona. Desenlázalo antes en su perfil de OikSys.",
    ask: "Para enlazar tu Telegram hace falta un código nuevo. Pídelo en OikSys, en Mi perfil.",
    nobody: "Aquí no lee nadie. Contesta a quien te escribió por donde habláis siempre.",
    notice: (address) => `Alguien espera tu respuesta en OikSys\n${address}`,
    message: (name, text) => `${name} te escribe:\n\n${text}`,
  },
  title: (program) => `El bot de ${program}`, loading: "Cargando…", unread: "No se ha podido mirar cómo está el bot.", forbidden: "No tienes permiso para usar este programa. Te lo puede dar quien administra.", retry: "Reintentar",
  person: "El bot lo pone quien administra. Tú enlazas tu Telegram en Mi perfil.", profile: "Ir a Mi perfil", mine: "Enlazar mi Telegram", programs: "Volver a Programas para agentes",
  why: "La empresa escribe a su gente con un bot suyo. Nadie pone su cuenta personal.",
  none: "Todavía no hay bot.", on: "El bot funciona.", since: (at) => `Puesto el ${day(at)}.`, open: "Abrir el bot en Telegram",
  refused: "Telegram ya no acepta esta clave. No sale nada hasta que pongas otra.", taken: "Otro programa está usando el mismo bot, así que nadie puede enlazar su Telegram. Quítalo de allí o pon aquí otro bot.",
  wait_messages: (at) => `Telegram ha pedido esperar hasta ${hour(at)}. Hasta entonces no sale ningún mensaje. Los avisos que no puedan esperar van por correo.`,
  wait_links: (at) => `Telegram ha pedido esperar hasta ${hour(at)}. Hasta entonces nadie puede enlazar el suyo.`,
  how: "Cómo se hace", key: "Clave del bot", help: "La que te da @BotFather. Se guarda cifrada y no se vuelve a enseñar.", keep: "Guardar", kept: "Guardada. Cada persona enlaza su Telegram en Mi perfil.",
  other: "Cambiar la clave", warn: "Con otra clave del mismo bot todo sigue igual. Con otro bot, cada persona tiene que enlazar otra vez.",
  out: "Quitar la clave", sure: "¿Quitar la clave? No saldrá ningún mensaje, y los avisos irán por correo.", yes: "Sí, quitarla", no: "Dejarla", gone: "Quitada. El bot sigue en Telegram: si no lo vas a usar, bórralo en @BotFather.",
  errors: {
    key_refused: "Telegram no reconoce esa clave. Cópiala entera, con los números y los dos puntos.",
    bot_in_use: "Otro programa está usando ese bot. Quítalo de allí o haz un bot nuevo. No se ha guardado nada.",
    outside_unavailable: "Telegram no contesta. No se ha guardado nada. Prueba en unos minutos.",
    other: "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
};
