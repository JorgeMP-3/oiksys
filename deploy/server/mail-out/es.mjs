// The Spanish text of the page where a mailbox is connected (oiksys.mail.v1, section 6).
const day = (value) => new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
const MONTH = 30 * 86400_000;

export default {
  title: "Tu correo", loading: "Cargando tu correo…", unread: "No se ha podido mirar si tu correo está conectado.", forbidden: "No tienes acceso a esta página.", retry: "Reintentar",
  none: "No está conectado.",
  why: "Conéctalo y tu agente de IA podrá decirte qué te ha escrito alguien. Al conectarlo solo podrá leer. No borra ni marca nada como leído.",
  sending: {
    connected: "Puedes enviar desde este buzón", connect: "Conectar el envío", disconnect: "Desconectar el envío",
    waiting: "Tu buzón solo permite leer", ready: "Envío conectado.", gone: "Envío desconectado. Puedes seguir leyendo.",
    connectedNote: "Pídele a tu agente que prepare una respuesta o un correo nuevo. En Inicio verás a quién va y podrás corregirlo. Solo sale si pulsas «Enviar».",
    not_connected: "Conecta el envío con la misma clave y permite a tu agente preparar respuestas o correos nuevos en Mi perfil. Cada envío lo decides tú en Inicio.",
    reconnect: "Tu correo ha rechazado la clave de envío. Si ha cambiado, actualízala antes de volver a conectar el envío.",
    not_allowed: "Pide a quien administra que te permita responder o escribir desde Buzón.",
    unavailable: "El envío no está disponible en este servidor.",
  },
  connected: (address) => `${address} está conectado.`,
  until: (at, now = Date.now()) => (new Date(at) - now < MONTH ? `La conexión se acaba el ${day(at)}. Pega antes una clave nueva.` : `La conexión dura hasta el ${day(at)}.`),
  taken: ({ address, by }) => (by === "company" ? `Tu dirección, ${address}, está conectada como buzón de la empresa. Quien administra elige quién la lee.`
    : `Otra persona de la empresa ha conectado ${address} en OikSys y puede leerlo con su agente. Si no lo sabías, cambia la contraseña de tu correo y díselo a quien administra.`),
  lost: "Tu correo se ha desconectado. Conéctalo otra vez.",
  ask: "Pregúntale a tu agente", example: "«¿Qué me ha escrito Luis?»",
  allow: "La primera vez, dale permiso en Mi perfil → Tu agente.", agent: "Ir a Tu agente",
  steps: "Consigue una clave para OikSys", address: "Tu dirección de correo", key: "Pega aquí la clave", connect: "Conectar", change: "Cambiar la clave", disconnect: "Desconectar", cancel: "Cancelar",
  done: "Clave guardada.", gone: "Desconectado. OikSys ya no tiene tu clave.", still: "La clave de antes sigue valiendo en tu correo. Bórrala también allí.",
  reads: { title: "Qué puede ver tu agente", lines: (days) => [`Lo que ha llegado a tu bandeja de entrada en los últimos ${days} días.`, "De los adjuntos, solo el nombre.", "Nadie más puede leer tu correo con su agente.", "Tu clave se guarda cifrada. Tu agente nunca la ve."] },
  limit: "La clave que pegas abre todo tu correo. OikSys limita lo que se hace con ella. Si puedes, crea una clave aparte, no uses tu contraseña.",
  shared: { title: "También puedes leer", state: { connected: "", reconnect: " (desconectado: díselo a quien administra)", not_connected: " (sin conectar)" } },
  company: {
    title: "Buzones de la empresa", text: "Un buzón que leen varias personas, como info. Tú lo conectas y dices quién lo lee.", unread: "No se han podido leer los buzones de la empresa.",
    state: { connected: (until) => `Conectado hasta el ${day(until)}.`, reconnect: () => "Se ha desconectado. Pega otra clave.", not_connected: () => "Sin conectar." },
    readers: "Quién lo lee", remove: "Quitar este buzón", add: "Añadir un buzón", address: "Dirección del buzón", someone: "Alguien que ya no está",
    left: "Claves que pueden seguir valiendo en el correo", leftText: "OikSys ya las ha borrado. Dejan de valer cuando su dueño las borra allí.", line: (address, at) => `${address}, borrada de aquí el ${day(at)}`,
  },
  errors: {
    send_refused: "El correo no acepta tu clave para enviar. Puedes seguir leyendo.",
    not_connected: "Conecta tu buzón antes de activar el envío.",
    invalid_address: "Escribe la dirección completa, como nombre@empresa.es.",
    key_refused: "El correo no acepta esa clave. Cópiala entera o crea otra. No se ha guardado nada.",
    not_allowed: "Tu empresa no permite leer el correo desde aquí.",
    another_account: "Esa clave es de otro buzón. No se ha guardado nada.",
    account_taken: "Ese buzón ya está conectado por otra persona. Díselo a quien administra.",
    try_later: "El correo pide esperar. Prueba en unos minutos.",
    outside_unavailable: "El correo no responde. No se ha guardado nada. Prueba en unos minutos.",
    other: "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
};
