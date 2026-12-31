// The Spanish text of the page where a mailbox is connected (oiksys.mail.v1, section 6).
const together = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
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
  mail: "Tu correo", which: "¿Dónde tienes tu correo?", only: "Tu correo está en ", at: (name) => `En ${name}.`, goes: (servers) => `Tu clave irá solo a ${together(servers)}.`,
  absent: "¿Tu correo no está aquí? Pide a quien administra que lo añada.", absentYet: "¿Falta alguno? Márcalo más abajo, en «Qué correos se pueden conectar».",
  noProvider: "Tu empresa todavía no ha dicho qué correos se pueden conectar. Pídeselo a quien administra.", noProviderYet: "Di más abajo qué correos se pueden conectar en tu empresa. Después podrás conectar el tuyo.",
  // How a key is made in each one that comes with the release, as its own help says it (docs/contracts/oiksys-mail-v1.md, section 3).
  how: {
    ionos: ["Entra en el Webmail de IONOS y pulsa el círculo con tus iniciales, arriba a la derecha.", "Abre «Inicio de sesión y seguridad» y busca «Contraseñas de aplicación».", "Crea una con el nombre «OikSys» y cópiala. Solo se ve una vez.", "Si no te sale esa opción, sirve la contraseña de tu buzón."],
    gmail: ["Entra en myaccount.google.com/apppasswords con tu cuenta de Google.", "Crea una contraseña de aplicación con el nombre «OikSys» y cópiala. Solo se ve una vez.", "Google la ofrece si tienes activada la verificación en dos pasos. Si tu cuenta es de una empresa, puede que no la ofrezca."],
  },
  until: (at, now = Date.now()) => (new Date(at) - now < MONTH ? `La conexión se acaba el ${day(at)}. Pega antes una clave nueva.` : `La conexión dura hasta el ${day(at)}.`),
  taken: ({ address, by }) => (by === "company" ? `Tu dirección, ${address}, está conectada como buzón de la empresa. Quien administra elige quién la lee.`
    : `Otra persona de la empresa ha conectado ${address} en OikSys. Conéctalo tú y dejará de tenerlo. Si no le diste la clave, cambia antes la contraseña de tu correo.`),
  lost: "Tu correo se ha desconectado. Conéctalo otra vez.",
  ask: "Pregúntale a tu agente", example: "«¿Qué me han escrito hoy?»",
  allow: "La primera vez, dale permiso en Mi perfil → Tu agente.", agent: "Ir a Tu agente",
  steps: "Consigue una clave para OikSys", address: "Tu dirección de correo", key: "Pega aquí la clave", connect: "Conectar", change: (several) => (several ? "Cambiar la clave o el correo" : "Cambiar la clave"), disconnect: "Desconectar", cancel: "Cancelar",
  // Before the press that does it: what goes with the mailbox.
  also: "Se borrará también lo que tu agente ha preparado con este correo. No se puede deshacer. Lo que ya has enviado sigue en tu buzón.", cut: "Desconectar y borrarlo",
  another: "Si conectas otro correo, se borrará lo que tu agente ha preparado con este. No se puede deshacer.",
  done: "Clave guardada.", gone: "Desconectado. OikSys ya no tiene tu clave.", still: "La clave de antes sigue valiendo en tu correo. Bórrala también allí.",
  reads: { title: "Qué puede ver tu agente", lines: (days) => [`Lo que ha llegado a tu bandeja de entrada en los últimos ${days} días.`, "De los adjuntos, solo el nombre.", "Nadie más puede leer tu correo con su agente.", "Lo que abre tu correo se guarda cifrado. Tu agente nunca lo ve."] },
  limit: "La clave que pegas abre todo tu correo. OikSys limita lo que se hace con ella. Si puedes, crea una clave aparte, no uses tu contraseña.",
  // The providers where each person signs in with a page that is not ours, and says yes there.
  there: {
    goes: (name) => `Entras en la página de ${name} y le dices que OikSys puede leer tu correo. OikSys no ve tu contraseña.`, enter: (name) => `Entrar con ${name}`,
    done: "Permiso guardado.", denied: (name) => `No has dado permiso en ${name}. No se ha guardado nada.`, unfinished: "No has terminado de entrar y no se ha conectado nada. Vuelve a empezar aquí.", finishing: (name) => `Terminando de conectar con ${name}…`,
    until: (at, now = Date.now()) => (new Date(at) - now < MONTH ? `La conexión se acaba el ${day(at)}. Vuelve a entrar antes.` : `La conexión dura hasta el ${day(at)}.`),
    change: (several) => (several ? "Volver a entrar o cambiar de correo" : "Volver a entrar"),
    send: (name) => `${name} te pedirá otro permiso, solo para enviar. Después, permite a tu agente preparar respuestas o correos nuevos en Mi perfil. Cada envío lo decides tú en Inicio.`,
    off: (name) => `Envío desconectado. Puedes seguir leyendo. ${name} guarda ese permiso hasta que desconectes aquí tu correo.`,
    gone: (name) => `Desconectado. OikSys ya no puede abrir tu correo de ${name}.`, still: (name) => `Desconectado aquí, pero ${name} no ha contestado. Quita también OikSys en tu cuenta de ${name}, en «Conexiones».`,
    stopped: (name) => `El correo de ${name} está parado para todos. Quien administra tiene que revisar su registro.`,
    asks: (name) => `${name} quiere preguntarte algo`, waits: "Hasta que respondas, tu agente no puede leer este correo.", see: "Ver la pregunta", later: "Ahora no", answered: "Respondido. Tu agente ya puede leer este correo.",
    each: (name) => `Tu empresa ha pedido en ${name} un permiso para cada correo, y así tu agente no puede leer. Lo cambia quien administra ${name}, en su consola de administración, en los permisos de los agentes de IA.`,
    company: {
      missing: (name) => `Falta registrar tu empresa en ${name}. Hasta entonces nadie puede elegirlo.`, registered: (at) => `Tu empresa está registrada desde el ${day(at)}.`, stopped: (name) => `${name} no acepta este registro, y nadie puede leer su correo. Pega un secreto nuevo.`,
      how: "Cómo se registra", change: "Cambiar el registro", client: "Identificador del cliente", secret: "Secreto del cliente", save: "Guardar el registro", done: (name) => `Registro guardado. Ya se puede elegir ${name}.`,
      ends: (n) => (n === 1 ? "Con otro identificador se desconecta el buzón que hay. Con otro secreto y el mismo identificador, no." : `Con otro identificador se desconectan los ${n} buzones que hay. Con otro secreto y el mismo identificador, ninguno.`),
      steps: { google: ["Entra en console.cloud.google.com con una cuenta que administre vuestro Google y crea un proyecto.", "Habilita en él «Gmail API» y «Gmail MCP API».", "En «Google Auth Platform», abre «Público» y elige «Interno» si tenéis Google Workspace. Si no, «Externo».", "En «Acceso a los datos», añade gmail.readonly y gmail.send.", "En «Clientes», crea uno de tipo «Aplicación web» y marca «Use this client for an AI-powered agent».", "Como dirección de vuelta, pega esta:"] },
      last: "Copia aquí el identificador y el secreto. El secreto solo se ve una vez.",
    },
  },
  shared: { title: "También puedes leer", state: { connected: "", reconnect: " (desconectado: díselo a quien administra)", not_connected: " (sin conectar)" } },
  allowing: {
    title: "Qué correos se pueden conectar", text: "Marca los que usa tu equipo. Cada persona podrá elegir el suyo en su Buzón y conectarlo. Al marcar uno no se conecta ningún buzón.",
    // What each person will need, before it is ticked.
    needs: { ionos: "Cada persona pega una clave que crea en su Webmail de IONOS.", gmail: "Para cuentas de Gmail con contraseña de aplicación. Cada persona crea la suya en Google y la pega.",
      google: "Para Google Workspace y cuentas que solo entran con la página de Google. Tú registras la empresa en Google una vez. Después, cada persona entra con su cuenta y da permiso." }, key: "Cada persona pega una clave de su correo.", connected: (n) => (n === 1 ? "1 buzón conectado" : `${n} buzones conectados`),
    ends: (name, n) => (n === 1 ? `Hay 1 buzón conectado con ${name}. Se desconectará y OikSys borrará su clave y lo que su agente ha preparado.` : `Hay ${n} buzones conectados con ${name}. Se desconectarán y OikSys borrará sus claves y lo que sus agentes han preparado.`),
    cut: (name, n) => (n === 1 ? `Quitar ${name} y desconectarlo` : `Quitar ${name} y desconectar los ${n}`), on: (name) => `Ya se puede conectar el correo de ${name}.`, off: (name) => `${name} ya no se puede conectar.`,
  },
  company: {
    title: "Buzones de la empresa", text: "Un buzón que leen varias personas, como info. Tú lo conectas y dices quién lo lee.", unread: "No se han podido leer los buzones de la empresa.",
    state: { connected: (until) => `Conectado hasta el ${day(until)}.`, reconnect: () => "Se ha desconectado. Pega otra clave.", not_connected: () => "Sin conectar." },
    readers: "Quién lo lee", remove: "Quitar este buzón", add: "Añadir un buzón", address: "Dirección del buzón", someone: "Alguien que ya no está",
    left: "Claves que pueden seguir valiendo en el correo", leftText: "OikSys ya las ha borrado. Dejan de valer cuando su dueño las borra allí.", line: (address, at) => `${address}, borrada de aquí el ${day(at)}`,
  },
  errors: {
    send_refused: (whom) => `${whom} no acepta tu clave para enviar. Puedes seguir leyendo.`,
    choose_provider: "Elige otra vez dónde tienes tu correo. Tu clave no se ha guardado.",
    not_connected: "Conecta tu buzón antes de activar el envío.",
    invalid_address: "Escribe la dirección completa, como nombre@empresa.es.",
    key_refused: (whom) => `${whom} no acepta esa clave. Cópiala entera o crea otra. No se ha guardado nada.`,
    not_allowed: "Tu empresa no permite leer el correo desde aquí.",
    another_account: (whom, { account } = {}) => (account ? `Has entrado con ${account}, que no es el buzón que habías escrito. No se ha guardado nada.` : "Esa clave es de otro buzón. No se ha guardado nada."),
    sign_in_over: (whom) => `Lo que empezaste en ${whom} ya no vale: ha pasado mucho tiempo, o es de otra pestaña. Empieza otra vez.`,
    less_given: (whom, { missing: [part] = [] } = {}) => `${{ read: `No has marcado en ${whom} el permiso para leer tu correo.`, send: `No has marcado en ${whom} el permiso para enviar.`, account: `${whom} no ha dicho de quién es la cuenta.`, lasting: `${whom} ha dado un permiso que se acaba enseguida.` }[part] ?? "Falta una parte del permiso."} No se ha guardado nada. Vuelve a entrar y di que sí a todo.`,
    more_given: (whom) => `${whom} ha dado a OikSys más permisos de los que pide. No se ha guardado nada. Díselo a quien administra.`,
    registration_expired: (whom) => `${whom} no acepta el registro de tu empresa. Díselo a quien administra.`,
    invalid_registration: "El identificador o el secreto no tienen la forma que deberían. El identificador acaba en «.apps.googleusercontent.com».",
    question_over: "Esa pregunta ya no vale. Pide otra vez que te la enseñe.",
    account_taken: "Ese buzón ya está conectado por otra persona. Díselo a quien administra.",
    try_later: (whom) => `${whom} pide esperar. Prueba en unos minutos.`,
    outside_unavailable: (whom) => `${whom} no responde. No se ha guardado nada. Prueba en unos minutos.`,
    other: "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
};
