// The Spanish text of the page where an account of a program is connected (oiksys.outside-mcp.v1, section 3), and of what its way out says.
const day = (value) => new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
const MONTH = 30 * 86400_000;

export default {
  shared: "Este documento pertenece a otra persona.",
  cancelled: "Evento cancelado.",
  clock: (from, to) => `Cambia la hora. Empieza en UTC${from} y termina en UTC${to}.`,
  empty: "El documento está vacío.", allDay: "Todo el día. La fecha de fin es el primer día que queda fuera.",
  cut: "El texto está cortado.", same_name: "Aquí escriben varias cuentas con este nombre.", bot: "Lo ha escrito un programa, no una persona.", added: "Lleva algo más, como un archivo o una reacción.",
  title: (program) => `Tu cuenta de ${program}`, loading: "Cargando tu cuenta…", unread: "No se ha podido mirar si tu cuenta está conectada.", forbidden: "No tienes acceso a esta página.", retry: "Reintentar",
  none: "No está conectada.",
  unverified: (program) => `Comprueba en ${program} que has entrado con tu cuenta. OikSys no puede saber si otra persona ya la ha conectado.`,
  why: (program) => `Conéctala y tu agente de IA podrá leer lo que tú ves en ${program}. Entras allí con tu cuenta y vuelves aquí.`,
  wait: (program) => `Quien administra tiene que registrar antes OikSys en ${program}.`, register: "Registra antes OikSys, aquí debajo.",
  connect: (program) => `Conectar con ${program}`, disconnect: "Desconectar",
  messages: "Ver mensajes en las fichas",
  profiles: "Si quieres ver tus últimos mensajes en la ficha de cada cliente, Slack te pedirá acceso a los perfiles y a sus correos. OikSys compara los del canal con los contactos del cliente. Tu agente necesita tu permiso aparte.",
  enabled: "Ya puedes ver en cada ficha tus últimos mensajes con los contactos del cliente en el canal que lleva su nombre. Tu agente necesita tu permiso aparte.",
  connected: (program) => `Tu cuenta de ${program} está conectada.`,
  until: (at, now = Date.now()) => (new Date(at) - now < MONTH ? `La conexión se acaba el ${day(at)}. Desconecta y vuelve a conectar antes.` : `La conexión dura hasta el ${day(at)}.`),
  lost: (program) => `${program} ya no deja entrar a OikSys con tu cuenta. Conéctala otra vez.`,
  allow: "La primera vez, dale permiso en Mi perfil → Tu agente.", agent: "Ir a Tu agente",
  done: "Cuenta conectada.", not_connected: "No has terminado de entrar. No se ha conectado nada.", said: (code) => `El programa dice por qué: «${code}».`, gone: (program) => `Desconectada. OikSys ya no tiene tu clave. Para quitarle también el permiso allí, mira los ajustes de tu cuenta de ${program}.`,
  reads: { title: "Qué puede hacer tu agente", lines: (program, readOnly) => [`Leer solo donde tú puedes leer en ${program}.`, ...(readOnly ? [] : ["Preparar mensajes. Los lees en Inicio y solo salen si dices que sí."]), "Solo tú puedes usar esta conexión en OikSys.", "Tu clave se guarda cifrada. Tu agente nunca la ve."] },
  company: {
    title: (program) => `Registrar OikSys en ${program}`, back: "Cuando te pida la dirección de vuelta, copia esta:", client: "Identificador de la aplicación", secret: "Secreto de la aplicación",
    keep: "Guardar", kept: "Guardado. Conecta ahora tu cuenta y elige las acciones en Administración.", registered: (at) => `Registrada desde el ${day(at)}.`, actions: "Elegir qué acciones pueden usar los agentes",
    other: "Cambiar el registro", warn: "Con otro identificador, todas las personas tienen que conectar otra vez su cuenta.", unread: "No se ha podido leer el registro.",
  },
  errors: {
    not_ready: "Falta registrar OikSys en el programa. Díselo a quien administra.",
    sign_in_over: "Esa entrada ya no vale. Pulsa «Conectar» y vuelve a entrar.",
    account_taken: "Esa cuenta ya la ha conectado otra persona de la empresa. Díselo a quien administra.",
    refused: "El programa no ha dejado entrar a OikSys. Quien administra puede revisar el registro.",
    outside_unavailable: "El programa no responde. No se ha conectado nada. Prueba en unos minutos.",
    invalid_request: "Revisa lo que has escrito.",
    other: "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
};
