// OikSys frame v1 · the Spanish text of the screens people work in: Inicio, Clientes and Todo, and the frame around
// them. Scripts and pages read it from here; no text of these screens is written anywhere else.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

import { catalogue, agree, phrase } from "./client-words.js";

export default catalogue({
  programSigns: { chat: "Slack", vault: "Contraseñas" },
  frame: {
    nav: "Principal", more: "Más", tabs: "Secciones", crown: "OikSys y tu cuenta", skip: "Saltar al contenido", home: (name) => (name ? `OikSys, ${name}. Ir a Inicio` : "OikSys. Ir a Inicio"),
    all: "Aplicaciones", allShort: "Aplicaciones", applications: "Aplicaciones", agent: "Tu agente", agentAbout: "Lee lo que tú puedes ver y te propone. No aprueba ni envía nada: decides tú.", search: "Buscar", help: "Ayuda", profile: "Mi perfil", logout: "Salir", logoutFailed: "No se pudo salir. Reintenta", light: "Claro", dark: "Oscuro", mode: "Claro u oscuro", person: "Tu cuenta",
    departure: (who, n) => `Falta sacar a ${who} de ${plural(n, "programa", "programas")}`,
    notices: (n) => n === 1 ? "Uno nuevo" : `${["", "", "Dos", "Tres", "Cuatro", "Cinco", "Seis", "Siete", "Ocho", "Nueve", "Diez"][n] ?? n} nuevos`,
    agentMore: "Lo que ha hecho y lo que le dejas", agentConnect: "Conecta tu agente",
    agentRead: (client, known, questions) => `Ha consultado ${known && questions ? "información y preguntas" : known ? "lo que sabemos" : "preguntas"} de ${client}.`,
    agentAsked: (app, clients) => clients.length ? `Ha preguntado en ${app} por ${clients.length > 2 ? plural(clients.length, "cliente", "clientes") : clients.join(" y ")}.` : `Ha pedido información a ${app}.`,
    agentProposed: (what) => `Ha propuesto ${what.replace(/^./, letter => letter.toLowerCase())}.`,
    problemNews: (n) => plural(n, "problema con novedades", "problemas con novedades"),
    offline: "Necesitas conexión para abrir esta página.",
    unread: "No se ha podido volver a leer esta pantalla.", back: (page) => `Volver a ${page}`, views: "Vistas", entryDown: "No disponible",
  },
  titles: { home: "Inicio", clients: "Clientes", all: "Aplicaciones", help: "Ayuda" },
  retry: "Reintentar", close: "Cerrar", cancel: "Cancelar", undo: "Deshacer", leave: { lost: "Si cierras, pierdes lo que has escrito.", yes: "Cerrar de todos modos" }, loading: "Cargando…", more: "Más acciones",
  proposal: { agent: (name, verified) => `Agente · ${verified ? "" : "Nombre sin comprobar · "}«${name}»` },
  home: {
    views: { mine: "Te toca", arrived: "Avisos" },
    // Two clients with the same name are told apart by the end of their reference.
    which: { ref: (end) => ` · ref. ${end}`, unsure: agree(" · no se sabe cuál de ellos", " · no se sabe cuál de ellas") },
    sources: { tasks: "Tarea", reception: "Recepción", ads: "Anuncios", offers: "Ofertas", notifications: "Plane", agents: "Agente", clients: "Cliente", ready: "Para publicar", requests: "Pregunta", problems: "Problema", handed: "Herramienta" }, aTool: "Herramienta",
    told: { told: (who) => `Lo cuenta ${who}`, asked: (who) => `La pide ${who}`, answered: (who) => `${who} te ha contestado`, solved: (who) => `${who} lo da por resuelto`, reopened: (who) => `${who} lo ha abierto otra vez` },
    facts: { client: "Cliente", due: "Para", who: "Lleva", from: "Escribe", channel: "Canal", format: "Formato", author: "Autoría", since: "Espera desde", from_: "Desde", received: "Llegó", code: "En Plane" },
    bare: "Lo que estabas escribiendo", nobody: "Nadie", urgent: "Urgente", team: "Del equipo", theTeam: "El equipo", untitled: "Revisa en Plane", late: (day) => `${day}, con retraso`, lateMark: "Con retraso", noClient: "Sin cliente",
    expired: (name) => `${name} ha caducado y sus anuncios siguen`, undatedOffer: (name) => `${name} tiene anuncios y no tiene fecha de fin`,
    // With `more`, the list has another page and nobody has counted it.
    ads: (n, more) => (more ? `Al menos ${n === 1 ? "un anuncio necesita que lo mires" : `${n} anuncios necesitan que los mires`}` : n === 1 ? "Un anuncio necesita que lo mires" : `${n} anuncios necesitan que los mires`),
    ready: (n, more) => (more ? "Al menos " : "") + plural(n, "pieza lista para publicar", "piezas listas para publicar"), readyAbout: "Listas para publicar",
    running: (n) => plural(n, "anuncio en marcha", "anuncios en marcha"),
    channels: { whatsapp: "WhatsApp", email: "Correo", mail: "Correo", web: "Formulario", phone: "Teléfono" },
    changes: { mention: "te ha mencionado en", comment: "ha comentado en", state: "ha movido", assign: "te ha asignado", assignees: "ha cambiado quién lleva", priority: "ha cambiado la prioridad de", dates: "ha cambiado las fechas de", created: "ha creado", name: "ha cambiado el título de",
      description: "ha editado la descripción de", labels: "ha cambiado las etiquetas de", parent: "ha cambiado la pieza madre de", cycle: "ha cambiado el ciclo de", module: "ha cambiado el módulo de", attachment: "ha cambiado los adjuntos de", link: "ha cambiado los enlaces de", estimate: "ha cambiado la estimación de", other: "ha cambiado" },
    toState: (state) => ` a «${state}»`, toPriority: (priority) => ` a ${priority}`, priorities: { urgent: "urgente", high: "alta", medium: "media", low: "baja", none: "ninguna" }, someone: "Alguien", aPiece: "una pieza",
    proposed: (client) => `Propuesta: ${client}`, forwarded: "Reenviado por el equipo",
    empty: {
      mine: ["No tienes nada pendiente", "Lo que te toque aparecerá aquí."],
      arrived: ["No ha llegado nada nuevo", "Aquí verás lo que te digan otras personas y tus agentes."],
    },
    // Of some client they cannot see what an application has, and nobody can say that there is nothing.
    unseen: (names) => ["No ves nada pendiente", phrase`De ${agree("algún", "alguna")} cliente no puedes ver lo que hay en ${names}.`],
    // The first day of a company: what nobody has done yet, and where it is done.
    start: { name: "Para empezar", client: ["Añade tu primer cliente", "Con su nombre basta"] },
    missing: (names) => `No se ${/^(los|las|tus) | y /.test(names) ? "han" : "ha"} podido leer ${names}. Puede faltar algo en la lista.`,
    partial: (names) => `Solo se ha podido leer una parte de ${names}. Puede faltar algo en la lista.`,
    // An application that says so of its own answer. It may not be a failure: some wait for this person to do something first.
    incomplete: (names) => `Puede faltar algo de ${names}.`,
    moreIn: { tasks: ["Hay más tareas que no salen aquí.", "Abrir Plane"], offers: ["Hay más ofertas que no salen aquí."], requests: ["Hay más preguntas que no salen aquí."], unconfirmed: ["Hay más textos sin confirmar que no salen aquí."], problems: ["Hay más problemas que no salen aquí.", "Abrir Ayuda"] },
    moreOfAll: (names) => `Hay más ${names} que no salen aquí.`, moreNames: { tasks: "tareas", offers: "ofertas", requests: "preguntas", unconfirmed: "textos sin confirmar", problems: "problemas" },
    // Of what nobody has confirmed only the oldest are in sight: how many are left, and what becomes of the ones that do not come yet.
    unconfirmed: { more: "Ver más", left: (n) => (n === 1 ? "queda 1" : `quedan ${n}`), rest: (n) => `${n === 1 ? "Hay 1 más. Sale" : `Hay ${n} más. Salen`} aquí según confirmas estos textos.` },
    offline: (hour) => `Sin conexión. Lista de las ${hour}.`,
    missingNames: { left: "lo que te ha dejado tu agente", changes: "los cambios que han preparado tus agentes", tasks: "tus tareas", reception: "Recepción", ads: "Anuncios", offers: "las ofertas", ready: "las piezas listas para publicar", notifications: "los avisos de Plane", agents: "los avisos de tus agentes", clients: "los avisos de tus clientes", requests: "las preguntas del equipo", context: "los cambios de «Lo que sabemos»", unconfirmed: "lo que está sin confirmar", proposed: "lo que proponen tus agentes de tus clientes", handed: "las herramientas entregadas", problems: "los problemas que se cuentan en Ayuda" },
    left: (n) => (n === null ? "" : n === 0 ? "No queda nada." : n === 1 ? "Queda una." : `Quedan ${n}.`),
    older: (n) => (n ? `Ver ${plural(n, "conversación más antigua", "conversaciones más antiguas")}` : "Ver conversaciones más antiguas"), olderDown: "No se han podido traer las más antiguas.", allInPlane: (n) => (n ? `Ver todos en Plane: hay ${n} más sin leer` : "Ver todos en Plane"), seen: "Vistos",
    held: { mine: (n, late, urgent = 0) => {
      const why = [[late, "con retraso", "con retraso"], [urgent, "urgente", "urgentes"]].filter(([many]) => many), all = why.length === 1 && why[0][0] === n;
      return `Hay ${plural(n, "pendiente", "pendientes")} más${!why.length ? "" : all ? (n > 1 ? `, los ${n} ${why[0][2]}` : `, ${why[0][1]}`) : `, ${why.map(([many, one, several]) => plural(many, one, several)).join(" y ")}`}`;
    }, arrived: (n) => `Hay ${plural(n, "aviso", "avisos")} más` },
    gone: "Esto ya no está pendiente. Puede que alguien lo haya resuelto.",
    unsure: "Ya no tienes permiso para eso, y no se ha podido comprobar si aún puedes verlo.",
    sinceDay: (day) => `desde ${day}`,
    // `label` is what the application calls it, such as «Terminar».
    finish: { title: (label, title) => `¿${label} «${title}»?`, text: "Desde Inicio no se puede deshacer.", unread: "Ahora no se puede leer, y no se ha enviado nada. Vuelve a intentarlo." },
    notes: { new_interface: ["{marca} estrena interfaz. El menú ya no se agrupa por áreas y en Inicio ya no se eligen los bloques. Lo elegido se guarda, pero no se ve.", "Mira qué cambia y dónde está ahora cada cosa", "Entendido"], connect_plane: ["Tu cuenta no está conectada con Plane: faltan tus tareas y tus avisos.", "Conectar"], connect_ask: (who) => [`Tu cuenta no está conectada con Plane: faltan tus tareas y tus avisos. Pídeselo a ${who}.`], choose_role: ["Aún no tienes un puesto asignado.", "Decir cuál es"], role_said: (role) => [`Has dicho que tu puesto es ${role}. Lo confirma quien administra.`] },
    clients: "Tus clientes", noClients: "No se han podido leer tus clientes.",
  },
  all: {
    noPieces: "No te espera ninguna pieza", noneLeft: "Ya no te espera ninguna pieza", latest: "Lo último aprobado", campaigns: "Abrir Campañas",
    approved: (name, day) => name ? `${name} la aprobó ${day}` : `Aprobada ${day}`, large: (n) => n === 1 ? "Verla en grande" : "Verlas en grande",
    needs: (name, many, late, day) => `${name} ${many ? "las" : "la"} ${late ? "necesitaba" : "necesita"} ${day.replace(/^(era )?para /, "")}`,
    visits: (dates) => dates ? `${dates} hoy` : "No tienes citas hoy",
    teamTasks: "Lo de todo el equipo, en Plane", allTasks: "Todas tus tareas", noDay: "Sin fecha",
    plane: "Plane", apart: "Se abre aparte, con tu cuenta de Plane", inside: "Con tu cuenta de Plane",
    notYet: "Tus tareas aún no salen aquí", once: "Saldrán en cuanto conectes tu cuenta de Plane. Se hace una vez.",
    nameFirst: "Pídele a {who} que indique cuál es tu cuenta de Plane.", who: "Ver la conexión", connect: "Conectar mi cuenta",
    others: "Otras", outside: (n) => n === 1 ? "Se abre aparte, con la cuenta que tienes allí. Aquí no sabemos qué pasa dentro." : "Se abren aparte, con la cuenta que tienes allí. Aquí no sabemos qué pasa dentro.",
    need: "¿Te falta una?", ask: "Cuéntale a tu agente qué necesitas y te ayuda a hacerla.", how: "Cómo hacerla",
    left: "Quien deja la empresa pierde a la vez las aplicaciones de OikSys.", remove: (names) => `De ${names} hay que quitarlo allí.`, responsible: "Quién lo quita",
    waiting: (name) => `${name} espera tu sí`, try: "Probarla", withdraw: "Retirarla", ifWithdrawn: (text) => `Si la retiras, ${text[0].toLowerCase()}${text.slice(1)}`, publish: "Que la use el equipo",
    nothing: "Todavía no tienes aplicaciones", incomplete: "Puede faltar algo.", groups: { pages: "OikSys", applications: "Aplicaciones", tools: "Herramientas del equipo" }, tool: "Crear una herramienta", handed: ["Herramientas", "Lo que ha entregado el equipo: publicarlo y retirarlo"],
    kinds: { integrated: "Integrada", connected: "Conectada", link: "Enlace" },
    access: { integrated: "OikSys decide quién entra.", connected: "El otro programa decide quién entra y comparte datos con OikSys.", link: "OikSys solo abre el programa." },
    linksDown: "No se han podido leer los enlaces del equipo.",
    noTools: "Todavía no tienes ninguna. Quien administra da el permiso de usar cada una.", toolsDown: "Tus herramientas no se han podido leer ahora.", toolsAgain: "Reintentar" },
  // A piece of work, wherever it is seen (wall.js).
  piece: { none: "Sin vista previa" },
  clients: {
    new: "Nuevo cliente", rename: "Cambiar nombre", archive: "Archivar", kind: "Cliente", list: "Todos los clientes", untitled: "Pieza sin nombre",
    filter: "Filtrar clientes", noMatch: "Ningún cliente se llama así.",
    places: { mine: "Te toca", arrived: "Aviso", visit: "Cita" }, noted: (name) => `, la apuntó ${name}`, andMore: (n) => `y ${n} más`, workDown: (names) => `Falta por leer: ${names}. Puede faltar algo junto a cada nombre.`, workMore: "Hay más de lo que sale junto a cada nombre.", workWhere: "Verlo en Inicio",
    // The first line of the page of a client. `lacks`: what could not be read, whole or in part, by its name.
    reading: "Leyendo el resto…", lacks: (names) => `Falta por leer: ${names}.`, workMoreOf: "Puede haber más de este cliente.", workReading: "Leyendo el resto… Puede faltar algo junto a cada nombre.",
    workUnclear: agree("Hay algo de uno de los que se llaman igual, y no se sabe de cuál.", "Hay algo de una de las que se llaman igual, y no se sabe de cuál."),
    archived: { show: agree("Ver archivados", "Ver archivadas"), name: agree("Archivados", "Archivadas"), none: "No hay nada archivado.", back: "Recuperar", down: agree("No se han podido leer los archivados.", "No se han podido leer las archivadas.") },
    cols: { client: "Cliente", spend: "Gasto", leads: "Leads", cpl: "Coste por lead", change: "Leads, frente a antes" }, better: "mejor", worse: "peor",
    figures: "Anuncios, últimos 30 días.", synthetic: "Datos de ejemplo",
    figuresDown: "Anuncios no responde: la lista va sin cifras.", total: (currency) => (currency ? `Total en ${currency}` : "Total"), totalOf: (n, failed) => (n === 1 ? phrase`Anuncios de un cliente` : phrase`Anuncios de ${n} clientes`) + (failed ? `, ${failed === 1 ? "falta" : "faltan"} ${failed}` : ""),
    otherGroups: (names, n) => phrase`${n > 3 ? phrase`${n} clientes` : names} ${n > 1 ? "tienen" : "tiene"} también cifras en otra moneda, o contadas de otra forma, que no salen junto a su nombre. Están en ${n > 1 ? "sus fichas" : "su ficha"}.`,
    totalApart: "No hay un total: las cifras no se cuentan igual en todos los clientes.", units: { leads: "leads", cpl: "por lead" }, noFigures: "Sin anuncios", figuresFailed: "Anuncios no responde", missing: { link: (clients) => (clients ? phrase`Sin tu cuenta de Plane no sale lo que te toca allí, y puede faltar algún cliente.` : "Sin tu cuenta de Plane no sale lo que te toca allí."), down: "Plane no responde: puede faltar algún cliente." },
    empty: ["Todavía no ves ningún cliente", `Aparecen aquí cuando alguien te da acceso. Si falta ${agree("alguno", "alguna")}, pídeselo a {who}.`], emptyNew: ["Todavía no hay clientes", `Para empezar, añade ${agree("el primero", "la primera")} arriba.`],
    unseen: (n) => (n === 1 ? phrase`Hay un cliente y no ${agree("lo", "la")} ves` : phrase`Hay ${n} clientes y no ves ${agree("ninguno", "ninguna")}`), toPermissions: "Abrir Administración",
    // `own`: they may give it to themselves. `apart`: what Plane says of them is not known, and with it they could see them too.
    lacking: (n, { own, apart }) => `${apart ? "Sin Plane, hace falta" : "No tienes"} permiso para ${n === 1 ? agree("verlo", "verla") : agree("verlos", "verlas")}. ${own ? "Dátelo en Administración, en tu nombre o en tu puesto." : "En Administración te lo puede dar {who}."}`,
    denied: ["Esta página es del equipo", "Tu cuenta no tiene acceso a los clientes. Si lo necesitas, pídeselo a {who}."], adsDenied: "No tienes acceso a Anuncios, así que la lista va sin sus cifras. Si lo necesitas, pídeselo a {who}.", down: ["No se han podido cargar los clientes", "Suele volver en unos minutos."], old: "No se ha podido volver a cargar la lista.",
    // {who}: the names of who administers, joined with `admins`, or `anyone` while they are not known.
    anyone: "quien administra", another: "un propietario", admins: { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona autorizada" },
    unknown: ["No encontramos ese cliente", agree("Puede estar archivado, o no estar entre los que puedes ver.", "Puede estar archivada, o no estar entre las que puedes ver.")], choose: "Periodo",
    periods: { last_7_days: "Últimos 7 días", last_30_days: "Últimos 30 días", month: "Este mes", last_month: "Mes pasado", last_90_days: "Últimos 90 días" },
    link: "Tu cuenta no está conectada con Plane: faltan tus tareas y lo demás que haya allí de este cliente.", linkAsk: "Pídeselo a quien administra.", connect: "Conectar con Plane", reference: "Copiar referencia",
    directoryOnly: "Tienes acceso a su ficha, pero no a sus datos en las aplicaciones.", link_: "Copiar enlace",
    open: (name) => `Abrir ${name}`, blockDown: (name) => `${name} no responde ahora.`, noDates: "Fechas sin confirmar", versus: "Los porcentajes, frente al periodo anterior.",
    ads: { spend: "Gasto", leads: "Leads", cpl: "Coste por lead", empty: "Sin gasto en este periodo.", group: (currency) => `Gasto en ${currency}`, coverage: (days, of) => `Cifras incompletas: con datos ${days} de ${of} días.` },
    attention: { name: "Lo que pide una mirada", verdicts: { bad: "Mal", warn: "Vigilar" }, asked: { bad: (n) => `${n} mal`, warn: (n) => `${n} por vigilar` }, rest: (list) => `Los demás anuncios: ${list}.`,
      others: { good: (n) => `${n} ${n === 1 ? "va" : "van"} bien`, insufficient: (n) => `${n} con pocos datos`, unknown: (n) => `${n} sin valorar` }, doubt: "Con dudas", unnamed: "Anuncio sin nombre",
      figures: (spend, cpl) => `${spend} de gasto, ${cpl} por lead`, none: "Ningún anuncio mal ni por vigilar.", empty: "Ningún anuncio en entrega en este periodo.", more: (n) => `Y ${n} más en Anuncios.` },
    crm: { name: "CRM", source: "Fuente", leads: "Leads", appointments: "Oportunidades", sales: "Ventas", cpl: "Coste por lead", cpa: "Coste por oportunidad", cps: "Coste por venta", unnamed: "Fuente sin nombre", incomplete: "faltan datos", unknown: "Sin dato",
      apart: "Las fuentes no se suman: pueden repetir personas.", empty: "Sin datos en este periodo.",
      why: { unlinked: "El CRM aún no tiene un enlace con este cliente.", no_window: "Sin anuncios en este periodo con los que comparar.", not_in_crm: "Este cliente no está en el CRM." } },
    form: { name: "Nombre del cliente", create: "Crear cliente", save: "Guardar nombre", missing: "Escribe el nombre.", invalid: "Ese nombre no vale: sin «@» y con un máximo de 200 letras.", same: "Es el nombre que ya tiene.",
      changed: (name) => `Alguien ha cambiado el nombre antes: ahora se llama «${name}». Lo que has escrito sigue aquí.`, archived: agree("Alguien lo ha archivado antes.", "Alguien la ha archivado antes."),
      renamed: (name) => `Alguien le ha cambiado el nombre: ahora se llama «${name}».`, unread: "No se ha podido leer cómo está ahora.",
      repeated: (name) => `Ya hay ${agree("uno", "una")} que se llama «${name}».`, repeatedArchived: (name) => `Hay ${agree("uno archivado", "una archivada")} que se llama «${name}».`, another: agree("Crear otro igual", "Crear otra igual"),
      archive: (name) => `¿Archivar ${name}?`, archiveAbout: `Sale de las listas. No se borra nada. Puedes ${agree("recuperarlo en «Ver archivados»", "recuperarla en «Ver archivadas»")}.` },
    did: { create: "Cliente creado", rename: "Nombre cambiado", archive: agree("Archivado", "Archivada"), recover: agree("Recuperado", "Recuperada"), notRecovered: agree("Sigue archivado", "Sigue archivada"), link: "Enlace copiado", reference: "Referencia copiada", notCopied: "No se ha podido copiar. El enlace es", notCopiedReference: "No se ha podido copiar. La referencia es", unsure: "Sin confirmar" },
  },
  actions: {
    seen: "Visto", review: "Revisar", see: "Ver", open: "Abrir", openClient: "Abrir el cliente", openPlane: "Abrir en Plane", check: "Comprobar",
    did: {
      proposalDiscarded: "Propuesta descartada", proposalGone: "Esta propuesta ya no está disponible",
      seen: "Visto", checked: "Sí se guardó", left: "Ya no está en tu lista", answered: "Contestado", drafted: "Enviado. Falta que alguien lo apruebe", decided: "Ya estaba decidido antes de tu respuesta", withdrawn: "Quien subió la pieza la ha retirado", sent: "Pregunta enviada", said: "Mensaje enviado", thrown: "Pregunta descartada", already: "Ya se había enviado, así que no se ha descartado", confirmed: "Confirmado",
      toolPublished: "Publicada", toolReturned: "Devuelta", toolAlready: "Ya estaba publicada" },
  },
  // The name of an agent, that comes between quotes, and what tells it apart from another one of the same person with the same name (agent-reads.js).
  agentName: (name, { since, number } = {}) => [name, since && `conectado ${since}`].filter(Boolean).join(", ") + (number ? ` (n.º ${number})` : ""),
  problems: {
    denied: "Ya no tienes permiso para esto.", gone: "Ya no se puede. Quizá alguien lo ha resuelto.", changed: "Alguien lo ha cambiado antes. Esto es lo que hay ahora.",
    down: "No se ha guardado.", notSaved: "No se guardó.", unknown: "No se sabe si se ha guardado.", notYet: "Todavía no consta que se haya guardado.", inside: "Desde Inicio no se puede. Ábrelo y termínalo allí.",
    newer: "Ha llegado una versión nueva y no se ha enviado nada. Mírala antes de decidir.", answered: "Ya estaba decidido antes de tu respuesta.", withdrawn: "Quien subió la pieza la ha retirado. No se ha enviado nada.",
  },
});
