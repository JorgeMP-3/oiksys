// OikSys frame v1 · the Spanish text of Mi perfil: the name of each part, what its row says of it and what can be done
// inside. `{who}` is who administers, by name. What a company does not have is not named (render-profile.mjs).
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${/^h?i(?![aeou])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);

export default {
  title: "Mi perfil", anyone: "quien administra", unread: "No se ha podido leer", unreadLong: "No se ha podido leer ahora.", list, many,
  groups: { look: "Cómo lo ves", can: "Tu acceso", connected: "Conexiones", more: "Tu cuenta" },
  unknown: ["Eso no está en tu perfil", "Elige otra cosa de la lista."],
  look: { title: "Aspecto", mode: "Claro u oscuro", light: "Claro", dark: "Oscuro", theme: "Colores", opens: (name) => `Se abre en ${name}`, themes: { oiksys: "{marca}", company: "Tu empresa" } },
  menu: {
    title: "Tu menú", more: (names, n) => (n ? `${names} y ${n} más` : names), save: "Guardar", saved: "Tu menú, guardado", reset: "Volver al de tu puesto", did: { reset: "Vuelves al menú de tu puesto", use: "Ahora usas este menú", copy: "Copiado a los tuyos", rename: "Nombre guardado", share: "Compartido con el equipo", unshare: "Ya no está compartido", remove: "Menú borrado" },
    order: "En tu menú", rest: "Sin poner", bar: "Hasta aquí, en la barra del teléfono", rail: (all) => `Desde aquí, solo en «${all}»`, up: (name) => `Subir ${name}`, lower: (name) => `Bajar ${name}`, put: "Poner", putOne: (name) => `Poner ${name} en el menú`, drop: (name) => `Quitar ${name} del menú`, fixed: "Siempre el primero",
    own: "Mi menú", team: "Este menú lo ve también tu equipo: lo compartiste.", others: "Menús guardados", inUse: "En uso", shared: "Compartido", by: (name) => `De ${name || "otra persona"}`, use: "Usar", actions: (name) => `Más de ${name}`,
    copy: "Copiar a los míos", rename: "Cambiar el nombre", share: "Compartir con el equipo", unshare: "Dejar de compartir", remove: "Borrar", name: "Nombre", removeAsk: (name) => `¿Borrar «${name}»?`, removeText: "Quien lo use volverá al menú de su puesto. No se puede deshacer.",
    sources: { chosen: (name) => (name ? `Usas «${name}».` : ""), role: () => "Es el de tu puesto.", installation: () => "Es el de toda la empresa.", builtin: () => "Es el de partida." }, noAuthor: "Su autor ya no está en el equipo", description: "Para qué es (opcional)",
    down: ["No se ha podido leer tu menú", "Sigue como estaba."], off: "Lo pone tu puesto.",
    problems: { conflict: "Lo has cambiado también en otro sitio.", over: "Guardar este encima", name: "Ya tienes un menú con ese nombre.", limit: "Tienes 50 menús guardados: borra alguno.", default: "Es el menú de partida de un puesto. Antes, quien administra tiene que elegir otro.", forbidden: "No puedes cambiar este menú.", gone: "Ese menú ya no existe.", invalid: "Ese nombre no vale: hasta 60 letras.", down: "No se ha guardado." },
  },
  post: {
    title: "Tu puesto", none: "Sin elegir", choose: "Elegir", confirmed: "Confirmado", waiting: (name) => `Propuesto: ${name}`, unconfirmed: "Sin confirmar", asks: "Pide el tuyo y {who} lo confirma.", now: (name) => `Ahora eres ${name}.`, waits: (name) => `Has pedido ${name}. Lo confirma {who}; hasta entonces no cambia nada.`,
    role: "Puesto", department: "Departamento", empty: "Ninguno", save: "Pedir el cambio", saveFirst: "Pedir este puesto", other: "Pedir otro puesto", note: "De tu puesto sale tu menú y lo que puedes abrir.", did: "Pedido. Falta que lo confirmen", kept: "Guardado", failed: "No se ha guardado.",
  },
  can: {
    title: "Qué puedes ver", clients: (n, label) => `${n} en ${label}`, places: (n) => many(n, "sitio", "sitios"), ask: "¿Te falta algo?", askWho: "Pídeselo a {who}.", askYou: "Administras tú: cámbialo en", 
    noClients: "Nada todavía.", moreClients: (n) => `Ver los ${n}`, open: "Lo que puedes abrir", tools: "Herramientas del equipo", not: "Lo que no tienes", apps: { plane: "Plane", anuncios: "Anuncios", crm: "CRM", tableros: "Tableros", mcp: "Asistentes conectados" }, actions: { leer: "ver", editar: "editar", borrar: "borrar" },
    all: "todo", some: (n, of) => (of > n ? `${n} de ${of}` : many(n, "ficha", "fichas")), which: "Cuáles", unnamed: (n) => many(n, "sin nombre aquí", "sin nombre aquí"), down: "No se ha podido leer lo que puedes hacer en cada aplicación.", toolsDown: "No se han podido leer tus herramientas.", silent: (names) => `No se ha podido leer ahora: ${list(names)}.`, parts: { clients: "tus clientes", can: "lo que puedes hacer en cada aplicación", tools: "tus herramientas" },
  },
  plane: { title: "Plane", on: (n) => (n === null ? "Conectado" : n ? `Conectado · ${many(n, "proyecto", "proyectos")}` : "Conectado, sin proyectos"), off: "Falta conectar tu cuenta", connect: "Conectar", why: "De ahí salen tus tareas, tus avisos y tus informes.", ask: "La conecta {who}.", unknown: "Ahora no se puede saber qué proyectos tienes.", none: "Tu cuenta no está en ningún proyecto. Pídeselo a {who}.", open: "Abrir Plane", ready: (n) => `Puedes abrir ${many(n, "proyecto", "proyectos")}.` },
  keys: {
    title: "Claves de acceso", none: "Ninguna activa", active: (n) => many(n, "activa", "activas"), about: "Para probar una herramienta tuya con tus datos, que llegan a tu ordenador: trátalos con cuidado. Dura 8 horas.", create: "Crear clave", fresh: "Tu clave nueva", copy: "Copiar", copied: "Copiada", once: "Cópiala ahora: no se vuelve a enseñar. No se la des a nadie ni la guardes en la carpeta de la herramienta.",
    list: "Activas", until: (when) => `Caduca ${when}`, old: "Anteriores", expired: "Caducada", withdrawn: "Retirada", withdraw: "Retirar", withdrawOne: (name) => `Retirar ${name}`, more: "Ver más",
    log: "Qué se ha hecho con ellas", logNone: "Nada todavía.", actions: { create: "Creada", revoke: "Retirada", use: "Lectura" }, refused: "rechazada", did: { create: "Clave creada", withdraw: "Clave retirada" },
    again: "Por seguridad, vuelve a entrar y créala después.", enter: "Volver a entrar", factor: "Antes, añade un segundo factor a tu cuenta y vuelve a entrar.", addFactor: "Añadirlo", limit: "Ya tienes tres activas. Retira una.", failed: "No se ha creado.", notWithdrawn: "No se ha retirado.", notMore: "No se han podido leer las siguientes.", denied: "Tu cuenta no puede crear claves.",
  },
  agent: {
    title: "Tu asistente", about: "Claude o ChatGPT, con tu cuenta", asks: "WhatsApp espera tu permiso", text: "Ve y hace lo mismo que tú, nada más.", connect: "Conectarlo",
    guides: [["/conectar/", "Por dónde empezar", "Una vez, con tu cuenta"], ["/conectar/plane/", "{marca} y Plane", "Tus proyectos y tus tareas"], ["/conectar/correo/", "Tu correo", "Eliges qué lee y a quién escribe"], ["/conectar/clickup/", "ClickUp", "Solo para consultar lo de antes"]],
    plugins: "Para tu puesto", how: "Cómo se instalan", soon: "Más adelante", studio: "Antes necesitas invitación a GitHub, cuenta de Claude y estar en el proyecto de Plane.",
    whatsapp: "WhatsApp", number: (four) => `Número terminado en ${four}`, reads: "Contesta con lo que tú puedes ver. No escribe nada, ni lee adjuntos ni datos de otras personas.", accept: "Dar permiso", revoke: "Quitar el permiso", did: { opt_in: "Permiso dado", revoke: "Permiso quitado" }, failed: "No se ha guardado.",
  },
  posts: { title: "Qué ve cada puesto", about: "Su menú y lo que puede abrir", pick: "Puesto", menu: "Su menú", opens: "Lo que abre", part: "En parte", not: "Lo que no abre", plugins: "Para su asistente", note: "Es el reparto de partida. Quien administra puede haber cambiado algo.", plane: "Dentro de cada sitio, los proyectos los decide Plane." },
  second: { title: "Segundo factor", about: "Un código o una llave, además de la contraseña" },
  stored: { title: "Lo que se guarda de ti", nothing: "Nada", some: (n) => many(n, "dato", "datos"), about: "Tu puesto pedido y lo que elegiste en la interfaz anterior.", rows: { role: "Puesto pedido", department: "Departamento", theme: "Aspecto", background: "Fondo", apps: "Aplicaciones", interests: "Intereses", blocks: "Bloques de Inicio", dismissed: "Sugerencias descartadas" }, remove: "Borrar todo", ask: "¿Borrar lo que se guarda de ti?", text: "También se borra el puesto que has pedido. No cambia lo que puedes ver. No se puede deshacer.", did: "Borrado", failed: "No se ha borrado.", none: "No hay nada guardado." },
  out: "Cerrar sesión", me: "Tú",
  // What does not exist yet, said where it is pressed.
  needs: { ownMenu: "Necesita que {marca} guarde el menú de cada persona también en una empresa como esta. Hoy lo pone el puesto." },
};
