// The Spanish text of the page where a mailbox is connected (oiksys.mail.v1, section 6).
const together = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
const either = (names) => names.map((name) => `«${name}»`).join(" o ");
const day = (value) => new Date(value).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" });
const MONTH = 30 * 86400_000, moment = (value) => `${day(value)} a las ${new Date(value).toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit" })}`;

export default {
  title: "Tu correo", loading: "Cargando tu correo…", unread: "No se ha podido mirar si tu correo está conectado.", forbidden: "No tienes acceso a esta página.", retry: "Reintentar",
  none: "No está conectado.",
  why: "Conéctalo para ver en cada ficha tus últimos correos con sus contactos, recibidos y enviados. Tu agente solo los ve si le das permiso. No se borra ni se marca nada como leído.",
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
  // It ended, and it was not its person who ended it: when, why, what went with it and what they can do. `name`, its provider; `offered`, whether it can be chosen now.
  ended: {
    said: (address, at) => `${address} se desconectó el ${moment(at)}.`,
    why: { provider_off: (name) => `Tu empresa ha quitado ${name} de los correos que se pueden conectar. No has sido tú.`, registration: (name) => `Tu empresa ha cambiado su registro en ${name}, y el permiso que diste al de antes ya no sirve. No has sido tú.`,
      no_permission: () => "Tu empresa te quitó el permiso para usar Buzón. No has sido tú.", access_ended: () => "Por seguridad se cerró todo lo que tenías abierto en OikSys, también tu correo.", a_year: () => "Una conexión dura un año, y la tuya lo cumplió.", taken_back: () => "Otra persona de la empresa ha entrado con ese mismo correo y ahora es suyo aquí. Si no le diste la clave, cámbiala en tu correo." },
    other: "No has sido tú.", gone: "OikSys ha borrado lo que abría tu correo y lo que tu agente había preparado con él, también lo que esperaba tu sí en Inicio. Lo que ya enviaste sigue en tu correo.",
    next: (offered) => (offered ? "Puedes conectarlo otra vez aquí." : "Si lo necesitas, díselo a quien administra."),
  },
  ask: "Pregúntale a tu agente", example: "«¿Qué me han escrito hoy?»",
  allow: "La primera vez, dale permiso en Mi perfil → Tu agente.", agent: "Ir a Tu agente",
  steps: "Consigue una clave para OikSys", address: "Tu dirección de correo", key: "Pega aquí la clave", connect: "Conectar", change: (several) => (several ? "Cambiar la clave o el correo" : "Cambiar la clave"), disconnect: "Desconectar", cancel: "Cancelar",
  // Before the press that does it: what goes with the mailbox.
  also: "Se borrará también lo que tu agente ha preparado con este correo. No se puede deshacer. Lo que ya has enviado sigue en tu buzón.", cut: "Desconectar y borrarlo",
  another: "Si conectas otro correo, se borrará lo que tu agente ha preparado con este. No se puede deshacer.",
  done: "Clave guardada.", gone: "Desconectado. OikSys ya no tiene tu clave.", still: "La clave de antes sigue valiendo en tu correo. Bórrala también allí.",
  reads: { title: "Qué puede ver tu agente", lines: (days) => [`Lo que ha llegado a tu bandeja de entrada en los últimos ${days} días.`, "De los adjuntos, solo el nombre.", "Con otro permiso, lo que ves en cada ficha. El asunto y el principio de tus últimos 5 correos recibidos y enviados con sus contactos en las últimas 4 semanas.", "Nadie más puede leer tu correo con su agente.", "Lo que abre tu correo se guarda cifrado. Tu agente nunca lo ve."] },
  limit: "La clave que pegas abre todo tu correo. OikSys limita lo que se hace con ella. Si puedes, crea una clave aparte, no uses tu contraseña.",
  // The providers where each person signs in with a page that is not ours, and says yes there.
  there: {
    // `company`: there it is the company that allows it, for everybody and once, so nobody is asked again.
    goes: (name, company) => (company ? `Entras con tu cuenta en la página de ${name}, y OikSys podrá leer tu correo. OikSys no ve tu contraseña.` : `Entras en la página de ${name} y le dices que OikSys puede leer tu correo. OikSys no ve tu contraseña.`), enter: (name) => `Entrar con ${name}`,
    done: "Permiso guardado.", denied: (name) => `No has dado permiso en ${name}. No se ha guardado nada.`, unfinished: "No has terminado de entrar y no se ha conectado nada. Vuelve a empezar aquí.", finishing: (name) => `Terminando de conectar con ${name}…`,
    until: (at, now = Date.now()) => (new Date(at) - now < MONTH ? `La conexión se acaba el ${day(at)}. Vuelve a entrar antes.` : `La conexión dura hasta el ${day(at)}.`),
    change: (several) => (several ? "Volver a entrar o cambiar de correo" : "Volver a entrar"),
    send: (name, company) => `${company ? `Entras otra vez en ${name}, solo para enviar.` : `${name} te pedirá otro permiso, solo para enviar.`} Después, permite a tu agente preparar respuestas o correos nuevos en Mi perfil. Cada envío lo decides tú en Inicio.`,
    off: (name) => `Envío desconectado. Puedes seguir leyendo. ${name} guarda ese permiso hasta que desconectes aquí tu correo.`,
    unsent: (name) => `Con ${name} todavía no se puede enviar desde OikSys.`,
    gone: (name) => `Desconectado. OikSys ya no puede abrir tu correo de ${name}.`, still: (name) => `Desconectado aquí, pero ${name} no ha contestado. Quita también OikSys en tu cuenta de ${name}, en «Conexiones».`,
    stopped: (name) => `El correo de ${name} está parado para todos. Quien administra tiene que revisar su registro.`,
    asks: (name) => `${name} quiere preguntarte algo`, waits: "Hasta que respondas, tu agente no puede leer este correo.", see: "Ver la pregunta", later: "Ahora no", closed: "Tu agente no puede leer este correo", understood: "Entendido",
    // Over the words of the provider: whose they are, what is left and what happens without an answer.
    by: (name, more) => `Lo pregunta ${name}, no OikSys. ${more === 0 ? "Es la última." : more > 0 ? `Después puede haber ${more === 1 ? "otra" : `otras ${["", "", "dos", "tres"][more] ?? more}`}.` : ""}`.trim(),
    // What an answer that lasts is for: what it changes and what it does not.
    lasts: (name, labels) => `Con ${either(labels)}, ${name} deja de preguntarte por eso cuando tu agente lea. No sirve para enviar: cada correo espera tu «Enviar» en Inicio.`,
    // `may`: whether they have an agent that is allowed to read it. Null, it is one of the company, that several read.
    answered: (may) => (may === null ? "Respondido." : may ? "Respondido. Tu agente ya puede leer este correo." : "Respondido. Falta dar permiso a tu agente en Mi perfil → Tu agente."),
    // The answers that the provider keeps, and how its own help says that they are taken back.
    saved: (name, label, at) => `El ${day(at)} respondiste «${label}» a ${name}, y ya no te pregunta por eso. Cada correo que envíes sigue esperando tu «Enviar» en Inicio.`,
    savedUntil: (name, days) => `${name} lo guarda ${days} días. Antes solo se puede quitar en los permisos de Workspace Studio, si tu empresa lo tiene: `,
    cut: (name) => `La pregunta de ${name} no se ve entera aquí. Tu respuesta valdría para siempre, así que no puedes darla sin leerla toda. Lo puede permitir quien administra ${name}, en su consola de administración, en los permisos de los agentes de IA.`,
    each: (name) => `Tu empresa ha pedido en ${name} un permiso para cada correo, y así tu agente no puede leer. Lo cambia quien administra ${name}, en su consola de administración, en los permisos de los agentes de IA.`,
    company: {
      missing: (name) => `Falta registrar tu empresa en ${name}. Hasta entonces nadie puede elegirlo.`, registered: (at) => `Tu empresa está registrada desde el ${day(at)}.`, stopped: (name) => `${name} no acepta este registro, y nadie puede leer su correo. Pega un secreto nuevo.`,
      how: "Cómo se registra", change: "Cambiar el registro", changeSend: "Cambiar el registro del envío", save: "Guardar el registro", done: (name) => `Registro guardado, sin probar: se sabrá cuando alguien entre con ${name}. Si no lo acepta, lo dirá aquí. Ya se puede elegir ${name}.`,
      // Where one is to read and another to send.
      howSend: "Cómo se registra el envío", registeredSend: (at) => `El envío está registrado desde el ${day(at)}.`, missingSend: (name) => `Con ${name} por ahora solo se lee. Para enviar hace falta otro registro.`, doneSend: (name) => `Registro guardado, sin probar: se sabrá cuando alguien conecte el envío de ${name}. Si no lo acepta, lo dirá aquí.`,
      copy: "Copiar la dirección", copied: "Copiada", copyFailed: "No se ha podido copiar. Selecciónala y cópiala.",
      stoppedSend: (name) => `${name} no acepta el registro para enviar, y nadie puede enviar. Pega un secreto nuevo.`, endsSend: "Con otro identificador, cada persona tendrá que conectar otra vez el envío. Con otro secreto y el mismo identificador, no.",
      until: (at) => `El secreto acaba el ${day(at)}.`, soon: (name, at, sends, now = Date.now()) => (new Date(at) - now >= MONTH ? null : `El secreto ${sends ? "del envío " : ""}${new Date(at) > now ? "acaba" : "acabó"} el ${day(at)}. Crea otro en ${name} y pégalo aquí. Nadie tendrá que volver a entrar.`),
      fields: { client: "Identificador del cliente", secret: "Secreto del cliente" }, of: { microsoft: { tenant: "Identificador de directorio (inquilino)", client: "Identificador de aplicación (cliente)", secret: "Valor del secreto", until: "Día en que acaba el secreto" } },
      ends: (n) => (n === 1 ? "Con otro identificador se desconecta el buzón que hay. Con otro secreto y el mismo identificador, no." : `Con otro identificador se desconectan los ${n} buzones que hay. Con otro secreto y el mismo identificador, ninguno.`),
      steps: { google: ["Entra en console.cloud.google.com con una cuenta que administre vuestro Google y crea un proyecto.", "Habilita en él «Gmail API» y «Gmail MCP API».", "En «Google Auth Platform», abre «Público». Si tenéis Google Workspace, elige «Interno»: solo entra vuestra empresa, y basta con eso.",
        "Si no lo tenéis, elige «Externo» y publica la aplicación con el botón «Publish app». Sin publicar, cada persona tendrá que conectar su correo otra vez cada 7 días. Google avisará de que no la ha revisado: se puede seguir, y valen 100 personas como mucho.", "En «Acceso a los datos», añade gmail.readonly y gmail.send.", "En «Clientes», crea uno de tipo «Aplicación web» y marca «Use this client for an AI-powered agent».", "Como dirección de vuelta, pega esta:"],
        // The names of its menus, as the Spanish pages of Microsoft write them (docs/contracts/oiksys-mail-v1.md, «Microsoft»).
        microsoft: ["Entra en entra.microsoft.com con una cuenta que administre vuestro Microsoft 365.", "En «Registros de aplicaciones», pulsa «Nuevo registro», llámalo «OikSys lee» y elige un solo inquilino, el vuestro.", "En «Permisos de API», quédate solo con el permiso delegado Mail.Read de Microsoft Graph y concede el consentimiento del administrador.",
          "En «Certificados y secretos», crea un «Nuevo secreto de cliente». Dura dos años como mucho.", "En «Autenticación», agrega la plataforma «Web» con esta dirección:"],
        "microsoft-send": ["Haz otro registro igual, aparte, con el nombre «OikSys envía». Así, quien deja leer su correo no deja enviar.", "Su único permiso delegado es Mail.Send. Concede también el consentimiento del administrador.", "Crea su secreto y agrega la misma dirección:"] },
      last: "Copia aquí el identificador y el secreto. El secreto solo se ve una vez.", lasts: { microsoft: "Copia aquí los datos. Del secreto, su valor y no su identificador. Solo se ve una vez.", "microsoft-send": "Copia aquí su identificador y el valor de su secreto." },
    },
  },
  shared: { title: "También puedes leer", state: { connected: "", reconnect: " (desconectado: díselo a quien administra)", not_connected: " (sin conectar)" } },
  allowing: {
    title: "Qué correos se pueden conectar", text: "Marca los que usa tu equipo. Cada persona podrá elegir el suyo en su Buzón y conectarlo. Al marcar uno no se conecta ningún buzón.",
    // What each person will need, before it is ticked.
    needs: { ionos: "Cada persona pega una clave que crea en su Webmail de IONOS.", gmail: "Con contraseña: cada persona crea en Google una contraseña de aplicación y la pega. Tú no registras nada. Las cuentas de empresa no siempre la ofrecen.",
      google: "Sin contraseña: cada persona entra en la página de Google y da permiso. Antes tú registras la empresa en Google, una vez. Es lo habitual con Google Workspace.",
      microsoft: "Para empresas con Microsoft 365. Tú registras la empresa en Microsoft, una vez para leer y otra para enviar. Después, cada persona entra con su cuenta." }, key: "Cada persona pega una clave de su correo.", connected: (n) => (n === 1 ? "1 buzón conectado" : `${n} buzones conectados`),
    ends: (name, n) => (n === 1 ? `Hay 1 buzón conectado con ${name}. Se desconectará y OikSys borrará su clave y lo que su agente ha preparado.` : `Hay ${n} buzones conectados con ${name}. Se desconectarán y OikSys borrará sus claves y lo que sus agentes han preparado.`),
    cut: (name, n) => (n === 1 ? `Quitar ${name} y desconectarlo` : `Quitar ${name} y desconectar los ${n}`), on: (name) => `Ya se puede conectar el correo de ${name}.`, off: (name) => `${name} ya no se puede conectar.`,
  },
  company: {
    title: "Buzones de la empresa", text: "Un buzón que leen varias personas, como info. Tú lo conectas y dices quién lo lee.", unread: "No se han podido leer los buzones de la empresa.",
    state: { connected: (until) => `Conectado hasta el ${day(until)}.`, reconnect: () => "Se ha desconectado. Pega otra clave.", not_connected: () => "Sin conectar." },
    readers: "Quién lo lee", remove: "Quitar este buzón", add: "Añadir un buzón", address: "Dirección del buzón", someone: "Alguien que ya no está",
    left: "Claves que pueden seguir valiendo en el correo", leftText: "OikSys ya las ha borrado. Dejan de valer cuando su dueño las borra allí. Cuando te diga que lo ha hecho, quita la suya de esta lista.", line: (address, at, name) => `${address}${name ? `, de ${name}` : ""}, borrada de aquí el ${day(at)}`, settle: "Quitar de la lista", settled: "Quitada de la lista.",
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
    less_given: (whom, { missing: [part] = [], company = false } = {}) => (company && part !== "lasting" ? `${part === "account" ? `${whom} no dice qué dirección tiene esa cuenta.` : `Al registro de tu empresa en ${whom} le falta el permiso para ${part === "send" ? "enviar" : "leer"}.`} No se ha guardado nada. Díselo a quien administra.` : `${{ read: `No has marcado en ${whom} el permiso para leer tu correo.`, send: `No has marcado en ${whom} el permiso para enviar.`, account: `${whom} no ha dicho de quién es la cuenta.`, lasting: `${whom} ha dado un permiso que se acaba enseguida.` }[part] ?? "Falta una parte del permiso."} No se ha guardado nada. Vuelve a entrar y di que sí a todo.`),
    more_given: (whom) => `${whom} ha dado a OikSys más permisos de los que pide. No se ha guardado nada. Díselo a quien administra.`,
    registration_expired: (whom) => `${whom} no acepta el registro de tu empresa. Díselo a quien administra.`,
    registration_refused: (whom) => `${whom} no acepta ese identificador con ese secreto. No se ha guardado nada. Cópialos otra vez. Si los acabas de crear, espera unos minutos.`,
    invalid_registration: (whom, { part, provider } = {}) => (provider === "google" ? "El identificador o el secreto no tienen la forma que deberían. El identificador acaba en «.apps.googleusercontent.com»."
      : ({ tenant: "Ese no es un identificador de directorio. Está en la información general del registro.", client: "Ese no es un identificador de aplicación. Está en la información general del registro.", secret: "Ese no es el valor del secreto: es su identificador, o le falta algo. Copia el valor. Si ya no se ve, crea otro.",
        until: "Mira en qué día acaba el secreto. Tiene que ser un día de los próximos dos años.", same: "Ese registro ya es el otro. Para leer y para enviar hacen falta dos distintos." }[part] ?? "A ese registro le falta algo.")),
    question_over: "Esa pregunta ya no vale. Pide otra vez que te la enseñe.",
    account_taken: "Ese buzón ya está conectado por otra persona. Díselo a quien administra.",
    try_later: (whom) => `${whom} pide esperar. Prueba en unos minutos.`,
    outside_unavailable: (whom) => `${whom} no responde. No se ha guardado nada. Prueba en unos minutos.`,
    other: "No se ha podido hacer. Comprueba cómo ha quedado y prueba otra vez.",
  },
};
