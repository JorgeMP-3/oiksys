// OikSys frame v1 · the Spanish text of Mi perfil: the name of each part, what its row says of it and what can be done
// inside. `{who}` is who administers, by name. What a company does not have is not named (render-profile.mjs).
import { catalogue } from "./client-words.js";

const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${/^h?i(?![aeou])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);

export default catalogue({
  title: "Mi perfil", anyone: "quien administra", unread: "No se ha podido leer", unreadLong: "No se ha podido leer ahora.", list, many,
  groups: { look: "Cómo lo ves", can: "Tu acceso", connected: "Conexiones", more: "Tu cuenta" },
  notices: { name: "Avisos por correo", on: "Sí", off: "No", saving: "Guardando…", failed: "No se sabe si se ha guardado.", check: "Comprobar" },
  unknown: ["Eso no está en tu perfil", "Elige otra cosa de la lista."],
  look: { title: "Aspecto", mode: "Claro u oscuro", light: "Claro", dark: "Oscuro", theme: "Colores", opens: (name) => `Se abre en ${name}`, themes: { oiksys: "{marca}", company: "Tu empresa" } },
  menu: {
    title: "Tu menú", more: (names, n) => (n ? `${names} y ${n} más` : names), save: "Guardar", saved: "Tu menú, guardado", reset: "Volver al de tu puesto", did: { reset: "Vuelves al menú de tu puesto", use: "Ahora usas este menú", copy: "Copiado a los tuyos", rename: "Nombre guardado", share: "Compartido con el equipo", unshare: "Ya no está compartido", remove: "Menú borrado" },
    order: "En tu menú", rest: "Sin poner", bar: "Hasta aquí, también abajo en el móvil", up: (name) => `Subir ${name}`, lower: (name) => `Bajar ${name}`, put: "Poner", putOne: (name) => `Poner ${name} en el menú`, drop: (name) => `Quitar ${name} del menú`, fixed: "Siempre el primero",
    own: "Mi menú", team: "Este menú lo ve también tu equipo: lo compartiste.", others: "Menús guardados", inUse: "En uso", shared: "Compartido", by: (name) => `De ${name || "otra persona"}`, use: "Usar", actions: (name) => `Más de ${name}`,
    copy: "Copiar a los míos", rename: "Cambiar el nombre", share: "Compartir con el equipo", unshare: "Dejar de compartir", remove: "Borrar", name: "Nombre", removeAsk: (name) => `¿Borrar «${name}»?`, removeText: "Quien lo use volverá al menú de su puesto. No se puede deshacer.",
    sources: { chosen: (name) => (name ? `Usas «${name}».` : ""), role: () => "Es el de tu puesto.", installation: () => "Es el de toda la empresa.", builtin: () => "Es el de partida." }, noAuthor: "Su autor ya no está en el equipo", description: "Para qué es (opcional)",
    down: ["No se ha podido leer tu menú", "Sigue como estaba."], off: "Lo pone tu puesto.",
    problems: { conflict: "Lo has cambiado también en otro sitio.", over: "Guardar este encima", name: "Ya tienes un menú con ese nombre.", limit: "Tienes 50 menús guardados: borra alguno.", default: "Es el menú de partida de un puesto. Antes, quien administra tiene que elegir otro.", forbidden: "No puedes cambiar este menú.", gone: "Ese menú ya no existe.", invalid: "Ese nombre no vale: hasta 60 letras.", down: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Esto es lo que hay ahora: si falta, hazlo otra vez." },
  },
  post: {
    title: "Tu puesto", none: "Sin elegir", choose: "Elegir", confirmed: "Confirmado", waiting: (name) => `Pedido: ${name}`, asks: "Pide el tuyo y {who} lo confirma.", now: (name) => `Ahora eres ${name}.`, waits: (name) => `Has pedido ${name}. Lo confirma {who}; hasta entonces no cambia nada.`,
    role: "Puesto", department: "Departamento", empty: "Ninguno", save: "Pedir el cambio", saveFirst: "Pedir este puesto", other: "Pedir otro puesto", note: "De tu puesto sale tu menú y lo que puedes abrir.", did: "Pedido. Falta que lo confirmen", kept: "Guardado", failed: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Esto es lo que hay ahora: si falta, hazlo otra vez.",
  },
  can: {
    title: "Qué puedes ver", clients: (n, label) => `${n} en ${label}`, places: (n) => many(n, "sitio", "sitios"), ask: "¿Te falta algo?", askWho: "Pídeselo a {who}.", askYou: "Administras tú: cámbialo en", 
    noClients: "Nada todavía.", moreClients: (n) => `Ver los ${n}`, open: "Lo que puedes abrir", tools: "Herramientas del equipo", not: "Lo que no tienes", apps: { plane: "Plane", anuncios: "Anuncios", crm: "CRM", tableros: "Tableros", mcp: "Agentes" }, actions: { leer: "ver", editar: "editar", borrar: "borrar" },
    all: "todo", some: (n, of) => (of > n ? `${n} de ${of}` : many(n, "ficha", "fichas")), which: "Cuáles", unnamed: (n) => many(n, "sin nombre aquí", "sin nombre aquí"), down: "No se ha podido leer lo que puedes hacer en cada aplicación.", toolsDown: "No se han podido leer tus herramientas.", silent: (names) => `No se ha podido leer ahora: ${list(names)}.`, parts: { clients: "tus clientes", can: "lo que puedes hacer en cada aplicación", tools: "tus herramientas" },
  },
  plane: { title: "Plane", on: (n) => (n === null ? "Conectado" : n ? `Conectado · ${many(n, "proyecto", "proyectos")}` : "Conectado, sin proyectos"), off: "Falta conectar tu cuenta", connect: "Conectar", why: "De ahí salen tus tareas, tus avisos y tus informes.", ask: "La conecta {who}.", unknown: "Ahora no se puede saber qué proyectos tienes.", none: "Tu cuenta no está en ningún proyecto. Pídeselo a {who}.", open: "Abrir Plane", ready: (n) => `Puedes abrir ${many(n, "proyecto", "proyectos")}.` },
  keys: {
    title: "Claves de acceso", none: "Ninguna activa", active: (n) => many(n, "activa", "activas"), about: "Sirve para probar una herramienta tuya con tus datos. Los datos llegan a tu ordenador: trátalos con cuidado. Dura 8 horas.", create: "Crear clave", fresh: "Tu clave nueva", copy: "Copiar", copied: "Copiada", once: "Cópiala ahora: no se vuelve a enseñar. No se la des a nadie ni la guardes en la carpeta de la herramienta.",
    list: "Activas", until: (when) => `Caduca ${when}`, old: "Anteriores", expired: "Caducada", withdrawn: "Retirada", withdraw: "Retirar", more: "Ver más",
    log: "Qué se ha hecho con ellas", actions: { create: "Creada", revoke: "Retirada", use: "Lectura" }, refused: "rechazada", did: { create: "Clave creada", withdraw: "Clave retirada" },
    again: "Por seguridad, vuelve a entrar y créala después.", enter: "Volver a entrar", factor: "Antes, añade un segundo factor a tu cuenta y vuelve a entrar.", addFactor: "Añadirlo", limit: "Ya tienes tres activas. Retira una.", failed: "No se ha creado. Prueba otra vez.", unknown: "No ha llegado la respuesta. Esto es lo que hay ahora: si ves una clave que no has copiado, retírala.", notWithdrawn: "No se ha retirado. Prueba otra vez.", notMore: "No se han podido leer las siguientes. Prueba otra vez.", denied: "Tu cuenta no puede crear claves. Pídeselo a quien administra.",
  },
  // An agent is a program of theirs, connected to their account: each one is seen and disconnected here (`door`), where the
  // company has it open. The guides, the plugins and WhatsApp are of the companies that have them.
  agent: {
    title: "Tu agente", about: "Claude o ChatGPT, con tu cuenta", now: (n) => (n ? many(n, "conectado", "conectados") : "Ninguno conectado"), asks: "WhatsApp espera tu permiso", text: "Ve y hace lo mismo que tú, nada más.", connect: "Conectarlo",
    guides: [["/conectar/", "Por dónde empezar", "Una vez, con tu cuenta"], ["/conectar/plane/", "{marca} y Plane", "Tus proyectos y tus tareas"], ["/conectar/correo/", "Tu correo", "Eliges qué lee y a quién escribe"], ["/conectar/clickup/", "ClickUp", "Solo para consultar lo de antes"]],
    door: {
      programOff: name => `La empresa ha desactivado ${name} para agentes.`,
      given: (n, all) => (n === 0 ? "Todavía no le has dado ningún permiso." : n === all ? (n === 1 ? "Le has dado su permiso." : `Le has dado los ${all} permisos.`) : `Le has dado ${n} de ${all} permisos.`), giveOne: "Pulsa «Permitir» en lo que quieras que lea o prepare.",
      permits: "Ver sus permisos", toRead: "Leer", toPrepare: "Preparar cambios", allowed: "Permitido", notGiven: "Sin permitir",
      proposalNote: "También necesita permiso para leer lo que va a cambiar. Solo tú puedes aprobarlo, en Inicio.",
      allowRead: "Permitir", stopRead: "Quitar permiso", allowAll: (n) => (n === 1 ? "Permitir el que falta" : `Permitir los ${n} que faltan`),
      // What a press gave, when they are more than three: as many as its button said, and of which group.
      those: (n, group) => `Los ${n} que faltaban en «${group}»`,
      // Reading one's mail is not given among other things.
      apart: "Se decide aparte, porque es tu correo.", lacksMail: "Para contestar, también tiene que poder leer tu correo.",
      left: (names, some) => `No se ha podido permitir ${names}.${some ? " Lo demás, sí." : ""}`, leftAll: "No se ha podido permitir nada. Prueba otra vez.",
      readNote: "Salir del portal no detiene al agente. Para impedir que siga leyendo, quita el permiso o desconecta el agente.", stays: "Lo que lea puede quedar en el chat.",
      readFailed: "No se pudo confirmar el permiso. Vuelve a mirar la lista.",
      text: "Un agente es tu programa de inteligencia artificial. Entra con tu cuenta y nunca puede más que tú.", down: "Los agentes no responden ahora: no podemos saber cuáles tienes conectados.", list: "Conectados", connect: "Conectar tu agente", another: "Conectar otro agente", which: "Qué programa usas",
      paste: (program) => `Abre esta página en el ordenador donde usas ${program}. Copia esta línea, pégala en el terminal (en Windows, PowerShell) y pulsa Intro:`,
      steps: ["Se abre el navegador. Entra con tu cuenta si te lo pide y pulsa «Conectar». Te avisa de que nadie ha comprobado el programa: es normal si acabas de pegar la línea.", "El programa te dice en inglés que ya está. Cierra esa pestaña y vuelve aquí: tu agente sale en la lista. Para probarlo, pregúntale «¿Quién soy en {company}?»."],
      copy: "Copiar", copied: "Copiado", check: "Ver si ya está conectado", notYet: "Todavía no hay ningún agente nuevo. Termina los pasos y vuelve a mirar.", denied: "Tu cuenta no tiene permiso para conectar un agente. Pídeselo a {who}.", deniedYou: "Tu cuenta no tiene permiso para conectar un agente. Dátelo en",
      unnamed: "Programa sin nombre", unverified: "Nombre sin comprobar", unverifiedNote: "El nombre lo pone el propio programa. Si no reconoces un agente, desconéctalo.", since: (when) => `Conectado ${when}`, used: (when) => `Entró por última vez ${when}`, never: "Todavía no ha entrado", from: (host) => `Entra desde ${host}`, device: "Entra desde un dispositivo", more: (n) => `Ver ${n} más`,
      // With no application among what the person allowed, and each application by its name otherwise.
      alone: { read: "Solo ver, y nunca más que tú. No puede cambiar ni borrar nada.", write: "Ver y cambiar, y nunca más que tú. No puede borrar nada.", delete: "Ver, cambiar y borrar, y nunca más que tú." }, known: "Lo que sabemos de tus clientes", rest: "Para lo demás necesita tu permiso.", levels: { read: "ver", write: "ver y cambiar", delete: "ver, cambiar y borrar" },
      // Of what is known, an agent changes nothing: it asks and drafts, and a person approves.
      asks: "ver y preparar preguntas y respuestas", neverApproves: "No puede enviar, aprobar, cambiar ni borrar nada.", asYou: "Nunca más que tú.", onlyReads: "No puede cambiar ni borrar nada.", nothing: "Ahora no puede nada: tu cuenta no tiene permiso para usar agentes.", notAllowed: "No puede nada: al conectarlo no le diste ningún permiso.",
      end: "Desconectar", endOf: (program, since) => `Desconectar ${program}, conectado ${since}`, ask: (program) => `¿Desconectar ${program}?`, askText: "Dejará de entrar y no se puede deshacer. Para volver a usarlo tendrás que conectarlo otra vez.",
      still: (program) => `${program} sigue conectado: no se ha podido desconectar.`, unknown: (program) => `No sabemos si ${program} se ha desconectado, porque los agentes no responden. Vuelve a mirarlo antes de darlo por hecho.`, did: { allowRead: "Permiso concedido", allowAll: "Permisos concedidos", stopRead: "Permiso quitado", end: "Agente desconectado", arrived: "Agente conectado" },
      ended: "Desconectados en los últimos 30 días", endedBy: { person: "Lo desconectaste tú", administrator: "Lo desconectó quien administra", program: "Se desconectó desde el programa", expired: "Llevaba 90 días sin entrar", access: "Se cortó porque cambió tu acceso o se recuperó una copia de seguridad" }, endedOther: "Desconectado",
    },
    plugins: "Para tu puesto", how: "Cómo se instalan", soon: "Más adelante", studio: "Antes necesitas invitación a GitHub, cuenta de Claude y estar en el proyecto de Plane.",
    whatsapp: "WhatsApp", number: (four) => `Número terminado en ${four}`, reads: "Contesta con lo que tú puedes ver. No escribe nada, ni lee adjuntos ni datos de otras personas.", accept: "Dar permiso", revoke: "Quitar el permiso", did: { opt_in: "Permiso dado", revoke: "Permiso quitado" }, failed: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Esto es lo que hay ahora: si falta, hazlo otra vez.",
  },
  posts: { title: "Qué ve cada puesto", about: "Su menú y lo que puede abrir", pick: "Puesto", menu: "Su menú", opens: "Lo que abre", part: "En parte", not: "Lo que no abre", plugins: "Para su agente", note: "Es el reparto de partida. Quien administra puede haber cambiado algo.", plane: "Dentro de cada sitio, los proyectos los decide Plane." },
  second: { title: "Segundo factor", about: "Un código o una llave, además de la contraseña" },
  stored: { title: "Lo que se guarda de ti", nothing: "Nada", some: (n) => many(n, "dato", "datos"), about: "Tu puesto pedido y lo que elegiste en la versión anterior del portal.", rows: { role: "Puesto pedido", department: "Departamento", theme: "Aspecto", background: "Fondo", apps: "Aplicaciones", interests: "Intereses", blocks: "Bloques de Inicio", dismissed: "Sugerencias descartadas" }, remove: "Borrar todo", ask: "¿Borrar lo que se guarda de ti?", text: "También se borra el puesto que has pedido. No cambia lo que puedes ver. No se puede deshacer.", did: "Borrado", failed: "No se ha borrado. Prueba otra vez.", unknown: "No se sabe si se ha borrado. Esto es lo que hay ahora: si sigue ahí, bórralo otra vez.", none: "No hay nada guardado." },
  out: "Salir", me: "Tú",
});
