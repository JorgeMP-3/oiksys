// OikSys frame v1 · the Spanish text of Mi perfil: the name of each part, what its row says of it and what can be done
// inside. `{who}` is who administers, by name. What a company does not have is not named (render-profile.mjs).
import { agree, catalogue, phrase } from "./client-words.js";
import { COMPANY as office } from "./es-known-topics.js";

const small = ["cero", "un", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;
const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${/^h?i(?![aeou])/i.test(names.at(-1)) ? "e" : "y"} ${names.at(-1)}`);

export default catalogue({
  title: "Mi perfil", anyone: "quien administra", unread: "No se ha podido leer", unreadLong: "No se ha podido leer ahora.", list, many,
  card: {
    open: (what, when) => `${what}, ${when}: lo que leíste`, yes: "Esto leíste antes de decir que sí", no: "Esto leíste antes de decir que no",
    unanswered: "Esto proponía, y nadie lo contestó", gone: "Ya no se guarda lo que decía", waiting: "Aún no se ha hecho",
    to: "Para", subject: "Asunto", account: "Cuenta", from: "De", loading: "Leyendo la propuesta…", down: "No se ha podido leer la propuesta ahora.",
    unavailable: "No se ha podido comprobar qué propuestas puedes abrir.",
  },
  notices: { name: "Avisos por correo", on: "Sí", off: "No", saving: "Guardando…", failed: "No se sabe si se ha guardado.", check: "Comprobar" },
  unknown: ["Eso no está en tu perfil", "Elige otra cosa de la lista."],
  look: { title: "Aspecto", mode: "Claro u oscuro", light: "Claro", dark: "Oscuro", opens: (name) => `Se abre en ${name}` },
  account: { code: "Código de esta versión", saved: "Tu nombre, tu correo y tu puesto", mode: "Si lo ves claro u oscuro", activity: "De qué cliente ha leído tu agente, y cuándo. También lo ve quien administra." },
  post: {
    title: "Tu puesto", none: "Sin elegir", choose: "Elegir", confirmed: "Confirmado", waiting: (name) => `Pedido: ${name}`, ask: "Pide tu puesto", asks: "Elige el tuyo y {who} lo confirma.",
    now: name => `Tu puesto es ${name}`, requested: name => `Has pedido ${name}`,
    waits: name => name ? `Lo confirma {who}. Hasta entonces, tu puesto sigue siendo ${name}.` : "Lo confirma {who}. Hasta entonces no cambia nada.",
    role: "Puesto", department: "Departamento", empty: "Ninguno", save: "Pedir el cambio", saveFirst: "Pedir este puesto", other: "Pedir otro puesto", note: "De tu puesto depende lo que puedes abrir.", did: "Pedido. Falta que lo confirmen", kept: "Guardado", failed: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Esto es lo que hay ahora: si falta, hazlo otra vez.",
  },
  can: {
    inOffice: `en ${office}`, alsoOffice: ` y en ${office}`,
    count: (n) => n === 1 ? phrase`Ves un cliente` : phrase`Ves ${small[n] ?? n} clientes`,
    clientsFrom: (n, by, day) => {
      const what = n === 1 ? agree("lo", "la") : agree("los", "las");
      return by ? `Te ${what} dio ${by} ${day}` : `Te ${what} dieron a ti ${day}`;
    },
    inside: "Y dentro de OikSys", in: "en",
    fewer: (n, total) => phrase`${n === 1 ? agree("uno", "una") : small[n] ?? n} de tus ${small[total] ?? total} clientes`,
    programs: n => n === 1 ? "Y abres un programa" : `Y abres ${small[n] ?? n} programas`,
    missing: names => `No abres ${names.join(" ni ")}.`,
    use: names => `Puedes ${list(names)}`,
    does: {
      mcp: { leer: "ves tus agentes", editar: "cambias tus agentes", both: "ves y cambias tus agentes" },
      context: { leer: "lees", editar: "escribes", confirmar: "confirmas" },
      "plane-tasks": { leer: "ves tus tareas", crear: "creas y copias tareas", terminar: "terminas tus tareas", pasar: "pasas tus tareas a otra persona" },
      appointments: { leer: "ves citas", editar: "apuntas y anulas citas", llegada: "avisas de que han llegado", both: "ves, apuntas y anulas citas" },
      adverts: { leer: "ves los anuncios" },
      campaigns: { leer: "ves las piezas", editar: "subes piezas y versiones", aprobar: "apruebas piezas o pides cambios" },
      mail: { leer: "conectas tu correo y lo lees con tu agente", responder: "respondes desde tu buzón", escribir: "escribes desde tu buzón" },
      telegram: { leer: "recibes avisos y mensajes", escribir: "escribes por Telegram" },
      canales: { leer: "lees tus canales con tu agente", escribir: "escribes en tus canales" },
    }, and: "Y abres", role: "Por tu puesto", team: "Por ser del equipo",
    exception: (id, label) => id === "aprobar" ? "Aprobar" : label,
    mixed: (base, action, by) => {
      const who = by ? `te lo dio ${by}` : "te lo dieron a ti";
      if (action) return `${base}. ${action[0].toLocaleUpperCase("es") + action.slice(1)} ${who}`;
      const more = by ? `te dio ${by}` : "te dieron a ti";
      return base ? `${base}, y algo más que ${more}` : `Permisos que ${more}`;
    },
    personal: (by, when) => [by ? `Te lo dio ${by}` : "Te lo dieron a ti", when].filter(Boolean).join(" "),
    outside: "Quién entra se decide allí", detail: "Qué puedes ver y por qué",
    title: "Qué puedes ver", clients: (n, label) => `${n} en ${label}`, places: (n) => many(n, "sitio", "sitios"), ask: "¿Te falta algo?", askWho: "Pídeselo a {who}.", askYou: "Administras tú: cámbialo en", 
    noClients: "Nada todavía.", moreClients: (n) => `Ver los ${n}`, open: "Lo que puedes abrir", tools: "Herramientas del equipo", not: "Lo que no tienes", apps: { plane: "Plane", anuncios: "Anuncios", crm: "CRM", tableros: "Tableros", mcp: "Agentes" }, actions: { leer: "ver", editar: "editar", borrar: "borrar" },
    all: "todo", some: (n, of) => (of > n ? `${n} de ${of}` : many(n, "ficha", "fichas")), unnamed: (n) => many(n, "sin nombre aquí", "sin nombre aquí"), down: "No se ha podido leer lo que puedes hacer en cada aplicación.", toolsDown: "No se han podido leer tus herramientas.", silent: (names) => `No se ha podido leer ahora: ${list(names)}.`, parts: { clients: "tus clientes", can: "lo que puedes hacer en cada aplicación", tools: "tus herramientas" },
  },
  plane: { title: "Plane", active: "Tu cuenta de Plane está conectada", inactive: "Falta conectar tu cuenta de Plane", on: (n) => (n === null ? "Conectado" : n ? `Conectado · ${many(n, "proyecto", "proyectos")}` : "Conectado, sin proyectos"), off: "Falta conectar tu cuenta", connect: "Conectar", why: "De ahí salen tus tareas, tus avisos y tus informes.", ask: "La conecta {who}.", unknown: "Ahora no se puede saber qué proyectos tienes.", none: "Tu cuenta no está en ningún proyecto. Pídeselo a {who}.", open: "Abrir Plane", ready: (n) => `Puedes abrir ${many(n, "proyecto", "proyectos")}.` },
  keys: {
    count: n => !n ? "No tienes ninguna clave activa" : n === 1 ? "Tienes una clave activa" : `Tienes ${small[n] ?? n} claves activas`,
    title: "Claves de acceso", none: "Ninguna activa", active: (n) => many(n, "activa", "activas"), about: "Sirve para probar una herramienta tuya con tus datos. Los datos llegan a tu ordenador: trátalos con cuidado. Dura 8 horas.", create: "Crear clave", fresh: "Tu clave nueva", copy: "Copiar", copied: "Copiada", once: "Cópiala ahora: no se vuelve a enseñar. No se la des a nadie ni la guardes en la carpeta de la herramienta.",
    list: "Activas", until: (when) => `Caduca ${when}`, old: "Anteriores", expired: "Caducada", withdrawn: "Retirada", withdraw: "Retirar", more: "Ver más",
    log: "Qué se ha hecho con ellas", actions: { create: "Creada", revoke: "Retirada", use: "Lectura" }, refused: "rechazada", did: { create: "Clave creada", withdraw: "Clave retirada" },
    again: "Por seguridad, vuelve a entrar y créala después.", enter: "Volver a entrar", factor: "Antes, añade un segundo factor a tu cuenta y vuelve a entrar.", addFactor: "Añadirlo", limit: "Ya tienes tres activas. Retira una.", failed: "No se ha creado. Prueba otra vez.", unknown: "No ha llegado la respuesta. Esto es lo que hay ahora: si ves una clave que no has copiado, retírala.", notWithdrawn: "No se ha retirado. Prueba otra vez.", notMore: "No se han podido leer las siguientes. Prueba otra vez.", denied: "Tu cuenta no puede crear claves. Pídeselo a quien administra.",
  },
  // An agent is a program of theirs, connected to their account: each one is seen and disconnected here (`door`), where the
  // company has it open. The guides, the plugins and WhatsApp are of the companies that have them.
  consulted: ({ count, several, personal, officeOnly, cut }) => {
    const who = several ? "Tus agentes han consultado" : "Tu agente ha consultado";
    if (count) {
      const clients = count === 1 ? phrase`un cliente` : phrase`${small[count] ?? count} clientes`;
      return cut ? `${who} al menos ${clients}` : `${who} ${clients}`;
    }
    if (officeOnly) return `${who} ${office}`;
    if (personal) return `${who} tus programas`;
    return cut ? "" : "Tu agente no ha consultado nada";
  },
  agent: {
    unavailable: "Ahora no se pueden conectar agentes desde aquí.",
    title: "Tu agente", about: "Claude o ChatGPT, con tu cuenta", now: (n) => (n ? many(n, "conectado", "conectados") : "Ninguno conectado"), asks: "WhatsApp espera tu permiso", text: "Ve y hace lo mismo que tú, nada más.", connect: "Conectarlo",
    guides: [["/conectar/", "Por dónde empezar", "Una vez, con tu cuenta"], ["/conectar/plane/", "{marca} y Plane", "Tus proyectos y tus tareas"], ["/conectar/correo/", "Tu correo", "Eliges qué lee y a quién escribe"], ["/conectar/clickup/", "ClickUp", "Solo para consultar lo de antes"]],
    door: {
      none: "No tienes ningún agente", fresh: "¿Qué le dejas a tu agente?", connected: (n) => n === 1 ? "Tu agente" : `Tienes ${n} agentes conectados`,
      proposes: (n, several) => `${several ? "Tus agentes te proponen" : "Tu agente te propone"} ${n === 1 ? "una cosa" : (small[n] ?? n) + " cosas"}`,
      program: (id, name) => id === "plane-tasks" ? "Tareas" : id === "mail" ? "Buzón" : name,
      stopped: (apps, several) => `${several ? "Tus agentes no entran" : "Tu agente no entra"} en ${list(apps)}`,
      byCompany: "La empresa lo ha parado para los agentes de todos. Lo que le dejabas se guarda y vuelve solo cuando lo active.",
      paused: "Parado por la empresa. Lo que elijas se guarda.", notNow: (name, until) => `Está en ${name}. Ahora no puedes aceptarla. Caduca ${until}.`,
      discard: "Descartarla", discarding: "Vas a descartar esta propuesta", discarded: "Descartada", uncertain: "No se ha podido confirmar si se ha descartado.", rewritten: "Tu agente la ha cambiado y no se ha descartado. Mírala antes de decidir.",
      yes: "Espera tu sí", seeAll: "Todo lo que ha hecho", seeMore: "Más propuestas en Inicio",
      record: "Qué clientes ha consultado, qué ha pedido cambiar y qué contestaste tú", proposalsDown: "No se han podido leer todas las propuestas.",
      heading: "Lo que le dejas", choose: "Ábrelo para elegir", soFar: "Nada todavía", count: (n, total) => `${n} de ${total}`,
      beforeCut: "Cerrar sesión no lo para: para eso, córtalo.", cut: "Cortar mi agente", confirm: "Sí, cortarlo", keep: "Dejarlo",
      programOff: name => `La empresa ha desactivado ${name} para agentes.`,
      given: (n, all) => (n === 0 ? "Todavía no le has dado ningún permiso." : n === all ? (n === 1 ? "Le has dado su permiso." : `Le has dado los ${all} permisos.`) : `Le has dado ${n} de ${all} permisos.`), giveOne: "Pulsa «Permitir» en lo que quieras que lea o prepare.",
      permits: "Ver sus permisos", toRead: "Leer", toPrepare: "Preparar cambios", allowed: "Permitido", notGiven: "Sin permitir",
      proposalNote: "También necesita permiso para leer lo que va a cambiar. Solo tú puedes aprobarlo, en Inicio.",
      allowRead: "Permitir", stopRead: "Quitar permiso", allowAll: (n) => (n === 1 ? "Permitir el que falta" : `Permitir los ${small[n] ?? n} que faltan`),
      // What a press gave, when they are more than three: as many as its button said, and of which group.
      those: (n, group) => `Los ${small[n] ?? n} que faltaban en «${group}»`,
      // Some operations need their own consent.
      mailApart: "Se decide aparte, porque es tu correo.",
      channelApart: "Se decide aparte, porque compara los perfiles del canal con los contactos del cliente.",
      apart: "Este permiso se da por separado.", lacksMail: "Para contestar, también tiene que poder leer tu correo.",
      left: (names, some) => `No se ha podido permitir ${names}.${some ? " Lo demás, sí." : ""}`, leftAll: "No se ha podido permitir nada. Prueba otra vez.",
      summary: "Lee lo que sabemos de tus clientes, y lo que marques aquí. Nunca aprueba, envía ni borra, ni ve más que tú.", stays: "Lo que lea llega a la empresa que hace ese programa, y puede quedar en el chat.",
      readFailed: "No se pudo confirmar el permiso. Vuelve a mirar la lista.",
      text: "Un agente es tu programa de inteligencia artificial. Entra con tu cuenta y nunca puede más que tú.", down: "Los agentes no responden ahora: no podemos saber cuáles tienes conectados.", list: "Conectados", connect: "Conectar tu agente", another: "Conectar otro agente", which: "Qué programa usas",
      select: "¿Qué programa usas?", other: "¿Qué otro programa usas?",
      intro: "Tu agente es tu programa de inteligencia artificial, con tu cuenta. Lee lo que tú ves y te propone: decides tú.",
      desktop: "Se conecta desde el ordenador donde lo usas. Abre allí esta página.",
      windows: {
        claude: ["Claude", "Claude", "Solo para la aplicación de Claude del ordenador", "Descargar para Claude"],
        chatgpt: ["chatgpt.com", "ChatGPT", "En el navegador, en chatgpt.com", "Ver los pasos"],
        terminal: ["Terminal", "El terminal", "Con Claude Code o Codex. Si no sabes qué es, no es el tuyo", "Ver la línea"],
      },
      again: "Descargarlo otra vez", install: "Ábrelo con doble clic e instálalo. Después se abre el navegador: pulsa «Conectar».",
      manual: "¿No se abre claude.mcpb con doble clic?",
      manualSteps: "En Claude, ve a «Settings» → «Desktop app» → «Extensions» → «Manage». En versiones anteriores, abre «Settings» → «Extensions». Entra en «Advanced settings» y luego en «Extension Developer». Pulsa «Install Extension…» y elige claude.mcpb en tus descargas.",
      gestures: [["Doble clic en claude.mcpb", "Está en tus descargas"], ["Pulsa «Instalar»", "Te lo pregunta Claude"], ["Di que sí en el navegador", "Se abre solo: pulsa «Conectar»"]],
      line: "Copia la línea de tu programa", first: "Elige qué le dejas. Sin tu permiso no puede leer ni siquiera Inicio.",
      paste: (program) => `Abre esta página en el ordenador donde usas ${program}. Copia esta línea, pégala en el terminal (en Windows, PowerShell) y pulsa Intro:`,
      steps: ["Se abre el navegador. Entra con tu cuenta si te lo pide y pulsa «Conectar». Te avisa de que nadie ha comprobado el programa: es normal si acabas de pegar la línea.", "El programa te dice en inglés que ya está. Cierra esa pestaña y vuelve aquí: tu agente sale en la lista. Para probarlo, pregúntale «¿Quién soy en {company}?»."],
      copy: "Copiar", copied: "Copiado", check: "Ver si ya está conectado", notYet: "Todavía no hay ningún agente nuevo. Termina los pasos y vuelve a mirar.", denied: "Tu cuenta no tiene permiso para conectar un agente. Pídeselo a {who}.", deniedYou: "Tu cuenta no tiene permiso para conectar un agente. Dátelo en",
      unnamed: "Programa sin nombre", unverified: "Nombre sin comprobar", unverifiedNote: "El nombre lo pone el propio programa. Si no lo reconoces, córtalo.", since: (when) => `Conectado ${when}`, used: (when) => `Entró por última vez ${when}`, never: "Todavía no ha entrado", from: (host) => `Entra desde ${host}`, device: "Entra desde un dispositivo", more: (n) => `Ver ${n} más`,
      // With no application among what the person allowed, and each application by its name otherwise.
      alone: { read: "Solo ver, y nunca más que tú. No puede cambiar ni borrar nada.", write: "Ver y cambiar, y nunca más que tú. No puede borrar nada.", delete: "Ver, cambiar y borrar, y nunca más que tú." }, known: "Lo que sabemos de tus clientes", rest: "Para lo demás necesita tu permiso.", levels: { read: "ver", write: "ver y cambiar", delete: "ver, cambiar y borrar" },
      // Of what is known, an agent changes nothing: it asks and drafts, and a person approves.
      readOnly: "Tu agente solo puede leer hasta que {who} active «Proponerle cambios» en tu ficha de Personas.",
      readOnlyOwner: "Tu agente solo puede leer hasta que actives «Proponerte cambios» en tu ficha de Personas.",
      unknownAccess: "No se ha podido comprobar si tu agente puede preparar cambios.",
      asks: "ver y preparar preguntas y respuestas", neverApproves: "No puede enviar, aprobar, cambiar ni borrar nada.", asYou: "Nunca más que tú.", onlyReads: "No puede cambiar ni borrar nada.", nothing: "Ahora no puede nada: tu cuenta no tiene permiso para usar agentes.", notAllowed: "No puede nada: al conectarlo no le diste ningún permiso.",
      end: "Desconectar", endOf: (program, since) => `Desconectar ${program}, conectado ${since}`, ask: (program) => `¿Desconectar ${program}?`, askText: "Dejará de entrar y no se puede deshacer. Para volver a usarlo tendrás que conectarlo otra vez.",
      still: (program) => `${program} sigue conectado: no se ha podido desconectar.`, unknown: (program) => `No sabemos si ${program} se ha desconectado, porque los agentes no responden. Vuelve a mirarlo antes de darlo por hecho.`, did: { allowRead: "Permiso concedido", allowAll: "Permisos concedidos", stopRead: "Permiso quitado", end: "Agente desconectado", arrived: "Agente conectado" },
      ended: "Desconectados en los últimos 30 días", endedBy: { person: "Lo desconectaste tú", administrator: "Lo desconectó quien administra", program: "Se desconectó desde el programa", expired: "Llevaba 90 días sin entrar", access: "Se cortó porque cambió tu acceso o se recuperó una copia de seguridad" }, endedOther: "Desconectado",
    },
    plugins: "Para tu puesto", how: "Cómo se instalan", soon: "Más adelante", studio: "Antes necesitas invitación a GitHub, cuenta de Claude y estar en el proyecto de Plane.",
    whatsapp: "WhatsApp", number: (four) => `Número terminado en ${four}`, reads: "Contesta con lo que tú puedes ver. No escribe nada, ni lee adjuntos ni datos de otras personas.", accept: "Dar permiso", revoke: "Quitar el permiso", did: { opt_in: "Permiso dado", revoke: "Permiso quitado" }, failed: "No se ha guardado. Prueba otra vez.", unknown: "No se sabe si se ha guardado. Esto es lo que hay ahora: si falta, hazlo otra vez.",
  },
  posts: { count: (role, n) => !n ? `${role} no abre ningún programa` : n === 1 ? `${role} abre un programa` : `${role} abre ${small[n] ?? n} programas`,
    title: "Qué ve cada puesto", about: "Su menú y lo que puede abrir", pick: "Puesto", menu: "Su menú", opens: "Lo que abre", part: "En parte", not: "Lo que no abre", plugins: "Para su agente", note: "Es el reparto de partida. Quien administra puede haber cambiado algo.", plane: "Dentro de cada sitio, los proyectos los decide Plane." },
  second: { title: "Segundo factor", about: "Un código o una llave, además de la contraseña" },
  stored: { count: n => !n ? "No queda nada de lo que elegiste en el portal de antes." : n === 1 ? "Queda una cosa del portal de antes" : `Quedan ${small[n] ?? n} cosas del portal de antes`,
    title: "Lo que se guarda de ti", previous: "Lo que elegiste en el portal de antes", nothing: "Nada", some: (n) => many(n, "dato", "datos"), about: "Tu puesto pedido y lo que elegiste en la versión anterior del portal.", rows: { role: "Puesto pedido", department: "Departamento", theme: "Aspecto", background: "Fondo", apps: "Aplicaciones", interests: "Intereses", blocks: "Bloques de Inicio", dismissed: "Sugerencias descartadas" }, remove: "Borrar todo", ask: "¿Borrar lo que elegiste en el portal de antes?", text: "También se borra el puesto que has pedido. No cambia lo que puedes ver. No se puede deshacer.", did: "Borrado", failed: "No se ha borrado. Prueba otra vez.", unknown: "No se sabe si se ha borrado. Esto es lo que hay ahora: si sigue ahí, bórralo otra vez." },
  out: "Salir", me: "Tú",
});
