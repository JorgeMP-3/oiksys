// OikSys frame v1 · the Spanish text of «Entregadas», the tools the team has handed in, for whoever administers.
// What a tool reads. One that already says «y» goes after a comma: «la lista de clientes, el gasto y los leads».
const things = (what) => (what.some((one) => one.includes(" y ")) ? what.join(", ") : list(what));
const list = (names) => (names.length < 2 ? names[0] ?? "" : `${names.slice(0, -1).join(", ")} y ${names.at(-1)}`);
// A name that comes in a file or in a delivery is what somebody wrote: between marks, so that it cannot pass for words of ours.
const quoted = (name) => (name ? `«${name}»` : "—");

export default {
  list,
  title: "Entregadas",
  note: "Solo lo ve quien administra",
  look: "Mirar ahora",
  looking: "Mirando…",
  looked: (when) => `Mirado ${when}.`,
  never: "Todavía no se ha mirado.",
  loading: "Cargando lo que se ha entregado…",
  none: ["No hay nada entregado", "Cuando alguien le diga «entrégala» a su agente, saldrá sola aquí y en tu Inicio."],
  down: "No se ha podido leer lo que se ha entregado.",
  retry: "Reintentar",
  // Why «Mirar ahora» brought nothing new. What was there stays.
  silence: {
    unreachable: "GitHub no responde ahora. Sigue lo que ya había.",
    key_refused: "GitHub ya no deja leer la organización de las herramientas. Un propietario puede volver a conectarla en Administración, en «Aplicaciones», «GitHub». Sigue lo que ya había.",
    not_connected: "No hay ninguna organización de GitHub conectada, así que no llegan herramientas nuevas. Un propietario la conecta en Administración, en «Aplicaciones», «GitHub».",
    disk_low: "Queda poco espacio en el servidor. Pide a quien lo administra que libere espacio y pulsa «Mirar ahora». Las herramientas publicadas siguen disponibles.",
    failed: "No se ha podido mirar. Sigue lo que ya había.",
  },
  states: { new: ["Nueva", "is-accent"], update: ["Cambio", "is-info"], published: ["Publicada", "is-good"], refused: ["No se puede publicar", "is-bad"], withdrawn: ["Retirada", "is-warn"] },
  // Nobody proves who made it: that is what its file says, and it is said that way wherever the name is.
  by: (owner, version) => `Versión ${version}. Según su archivo, responde ${quoted(owner)}.`,
  otherMaker: (owner, { name, same_name: same }, cut = null) => (same ? `Según su archivo, responde ${quoted(owner)}, pero con otro correo que ${cut ? `la ${cut}, que no llegó a usarse` : "la versión que se usa ahora"}. Pregúntale si es suya antes de publicar.`
    : `Según su archivo, de esta versión responde ${quoted(owner)}. ${cut ? `De la ${cut}, que no llegó a usarse,` : "De la que se usa ahora"} responde ${quoted(name)}. Pregunta a ${name ? quoted(name) : "quien la hizo"} antes de publicar.`),
  history: "Historial de versiones",
  edit: "Ficha para tu agente",
  active: version => `Se usa la ${version}`,
  recovery: version => `Recuperar la ${version}`,
  recoverHelp: "Pasa la ficha a tu agente. Te preparará otra versión para que la pruebes antes de publicarla.",
  delivery: ({ requested, submitted }) => requested || submitted
    ? `Según la entrega, la pidió ${quoted(requested)} y la entregó ${quoted(submitted)}.`
    : "No consta quién la pidió ni quién la entregó.",
  responsible: owner => `Según su archivo, responde ${quoted(owner)}.`,
  // What a delivery that says that it brings an earlier version back really is, once the two have been compared.
  restored: (version, is) => ({ same: `Recupera la versión ${version}.`, kit: `Recupera el código de la versión ${version}. Ha cambiado lo que añade el kit.`,
    changed: `Parte de la versión ${version}, con cambios.` })[is] ?? `Según la entrega, parte de la versión ${version}. No se ha podido comparar.`,
  publisher: (by, when) => `La publicó ${by ?? "—"} ${when}.`,
  noPublication: "Sin publicar.",
  version: (version) => (version ? `Versión ${version}.` : ""),
  inUse: (version) => `Ahora se usa la ${version}.`,
  forWhom: (everybody, roles) => `Es para ${everybody ? "todo el equipo" : list(roles)}.`,
  sameUse: "La seguirán usando los mismos que ahora.",
  stops: (who) => `Al publicarla ${who.length > 1 ? "dejarán" : "dejará"} de tenerla ${list(who)}.`,
  begins: (who) => `${who.length > 1 ? "Empezarán" : "Empezará"} a tenerla ${list(who)}.`,
  somebody: "una persona sin nombre",
  repository: (name) => `Repositorio: ${name}.`,
  twins: (names) => `Hay otra que se llama igual, en ${names.length > 1 ? "los repositorios" : "el repositorio"} ${list(names)}. Ábrelas y mira cuál es la buena antes de publicar.`,
  more: "Hay más de 1000 repositorios y no caben todos: puede faltar alguna herramienta.",
  // What did not arrive, on the card of its repository.
  notices: {
    disk_low: ({ version }) => `No ha llegado la ${version} porque queda poco espacio en el servidor. Pide a quien lo administra que libere espacio y pulsa «Mirar ahora».`,
    look_limit: ({ version }) => `No ha llegado la ${version}. Se agotó el tiempo o la cantidad de datos de esta revisión. La próxima empezará por el repositorio siguiente.`,
    copy_turn: ({ version }) => `La ${version} espera su turno. Ya se han traído muchas entregas. Se intentará de nuevo en la próxima revisión.`,
    unread: ({ versions }) => `${versions.length ? `No se ha podido traer la ${list(versions)}` : "No se han podido leer sus versiones"}. El fallo es de este repositorio, y se prueba otra vez cada vez que miras. Si sigue, hay que entregar otra versión.`,
    tag: ({ tag }) => `Tiene la etiqueta «${tag}», que no es un número de versión: son tres, como v0.1.0. Pide a quien la hizo que su agente la entregue otra vez.`,
    more_versions: () => "Tiene más de 300 versiones y no caben todas: puede faltar la última.",
    archived: () => "Su repositorio está archivado.",
  },
  things, reads: (what) => (what.length ? `Lee ${things(what)}.` : "No lee nada de OikSys."),
  what: {
    "anuncios.totales": "el gasto y los leads de los anuncios", "crm.resultados": "los leads, las citas y las ventas del CRM", "plane.encargos": "los encargos de cada cliente", "plane.encargo": "un encargo",
    "bff.clientes": "la lista de clientes", "bff.my-clients": "los clientes de cada persona", "bff.my-tools": "sus herramientas", "bff.my-permissions": "sus permisos", "bff.my-pieces": "sus piezas",
    "bff.my-name": "el nombre de quien la abre", "bff.my-team": "los nombres de sus compañeros",
  },
  open: "Abrir",
  // One that was taken away, and taking it.
  withdrawn: ({ when, by }) => `${by ? `La retiró ${by}` : "Se retiró"} ${when}. Ahora no la tiene nadie.`,
  // One whose first publication was cut half way.
  unfinished: (version) => `La publicación de la ${version} se cortó antes de terminar. Ahora no la tiene nadie.`,
  comesBack: (who) => (who.length ? `Al publicarla ${who.length > 1 ? "volverán" : "volverá"} a tenerla ${list(who)}.` : "Aunque la publiques, nadie tiene permiso para usarla."),
  willHave: (who) => (who.length ? `Al publicarla ${who.length > 1 ? "la tendrán" : "la tendrá"} ${list(who)}.` : "Aunque la publiques, nadie tiene permiso para usarla."),
  again: "Publicar otra vez",
  withdraw: "Retirar", withdrawing: "Retirando…", withdrew: (title) => `${title}: retirada. Ya no la tiene nadie.`,
  withdrawal: {
    title: (title) => `¿Retirar «${title}»?`,
    text: (who) => `${who.length ? `${who.length > 1 ? "Dejarán" : "Dejará"} de tenerla ${list(who)}: no saldrá en su menú` : "No saldrá en ningún menú"}, no se podrá abrir, y quien la tenga abierta no podrá leer nada más.`,
    kept: "No se borra nada. Puedes publicarla otra vez, y volverá con los mismos permisos.",
  },
  // The two invented people a version is tried as (src/invented.mjs), by alias.
  invented: { vera: "Vera", leo: "Leo" },
  back: "Devolver",
  returned: ({ reader, when }) => `Devuelta ${when}. ${reader ? `${reader} lee el motivo en su Inicio` : "Nadie lo lee en su Inicio: pásale tú el motivo a quien la hizo"}.`,
  why: (reason) => `Motivo: ${reason}`,
  returnedBadge: ["Devuelta", "is-warn"],
  // In «Te toca» of whoever administers.
  turn: {
    kinds: { new: "Herramienta nueva", update: "Cambio en una herramienta" },
    // One line on a phone. Whom it is for is the first thing in the panel.
    context: (owner) => `Responde ${quoted(owner)}, según su archivo`, owner: quoted,
    everybody: "todo el equipo", facts: { owner: "Responde", version: "Versión", reads: "Lee", whom: "Es para" },
    version: (version, before) => (before ? `${version}. Ahora se usa la ${before}` : version),
    nothing: "Nada de OikSys", proves: "según su archivo. OikSys no puede comprobarlo",
    try: "Pruébala antes", tryAs: (name) => `Como ${name}`, tryMine: "Con tus permisos",
    invented: (names) => `${list(names)} son personas inventadas. Cada una tiene otros clientes, y sus datos también son inventados.`,
    returning: {
      title: (title) => `¿Devolver «${title}»?`, label: "Qué tiene que cambiar", send: "Devolver", sending: "Devolviendo…",
      one: (name) => `Lo leerá ${name}, en su Inicio.`,
      nobody: "Nadie de la empresa entra con el correo que lleva escrito la herramienta. El motivo se quedará en su ficha, en Herramientas, para que se lo pases tú.",
      many: "Hay más de una persona con el correo que lleva escrito la herramienta, y no se sabe cuál es. El motivo se quedará en su ficha, en Herramientas, para que se lo pases tú.",
    },
    // In «Te toca» of whoever made it.
    back: { label: "Herramienta devuelta", context: (who) => `Te la devuelve ${who}`, somebody: "quien administra", why: (who, version, when) => `${who} te ha devuelto la versión ${version} ${when}.`,
      next: "Pídele a tu agente ese cambio y dile otra vez «entrégala». Este aviso se quitará solo cuando llegue la versión nueva." },
  },
  publish: (everybody, roles) => `Publicar para ${everybody ? "todo el equipo" : list(roles)}`,
  update: (version) => `Publicar la ${version}`,
  publishing: "Publicando…",
  published: (title, version, again) => (again ? `${title}: la ${version} ya estaba publicada.` : `${title}: publicada la ${version}.`),
  moved: "Después de entregarla cambiaron los ficheros de esta versión. Vale la primera que llegó. Para un cambio hace falta otro número.",
  reasons: {
    archived: "Su repositorio está archivado en GitHub, y de ahí no se publica nada. Si hace falta, hay que desarchivarlo.",
    no_version: "Todavía no ha llegado ninguna versión que se pueda abrir.",
    nobody: "No es para ningún puesto de tu empresa. Quien la hizo tiene que elegir para quién es, y entregar otra versión.",
    public: "Su repositorio es público y cualquiera puede leerlo. Hazlo privado en GitHub.",
    secret: "Lleva una clave o un fichero .env. Hay que cambiar esa clave ya, y entregar otra versión sin ella.",
    personal: "Es una herramienta personal. Quien la hizo tiene que elegir para quién es, y entregar otra versión.",
    other_version: "El número de la versión no es el que lleva escrito la herramienta. Pide a quien la hizo que su agente la entregue otra vez.",
    writes: "Propone cambios en otra aplicación, y por aquí solo se publican las que leen.",
    too_big: "Tiene demasiados ficheros, o alguno es demasiado grande.",
    strange_files: "Tiene enlaces o ficheros que no son de una herramienta.",
    invalid: "No pasa las comprobaciones. Pide a quien la hizo que su agente la corrija y la entregue otra vez.",
    build_pending: "Falta comprobar esta entrega anterior. Pulsa «Mirar ahora». Si sigue así, pide a quien la hizo que su agente entregue otra versión.",
    build_failed: "El servidor no ha podido volver a hacer la página con el código entregado. Pide a quien la hizo que su agente la prepare con el kit actual y entregue otra versión.",
    build_mismatch: "La página entregada no es la que sale de su código. Puede que alguien la cambiara después, o que se hiciera con otro kit. Pide a quien la hizo que su agente la prepare de nuevo y entregue otra versión.",
    copy_evicted: "Se ha retirado la copia de prueba para dejar espacio a otras entregas. Se intentará traerla de nuevo en la próxima revisión.",
    damaged: "Su copia no es la que llegó. Hay que entregar otra versión.",
    gone: "Su repositorio ya no está en GitHub, así que no pueden llegar más versiones.",
    name_in_use: "Ya hay otra herramienta con ese nombre, y esta no puede ocupar su sitio. Quien la hizo tiene que ponerle otro.",
    renamed: "Ha cambiado de nombre, y con él perdería sus permisos. Tiene que volver al de antes.",
  },
  // What the button can be told.
  failed: {
    own_permissions: "Cambia lo que tiene alguien que administra, y eso solo puede decidirlo la persona dueña.",
    who_changed: "No se ha publicado: mientras mirabas ha cambiado quién la tiene. Léelo otra vez en su ficha.",
    base_changed: "Ha cambiado la versión en uso. Devuelve esta entrega desde Inicio y pide que reúnan los cambios.",
    older_version: "Ya se usa una versión posterior.",
    area_title_conflict: "El nombre de su apartado del menú no es el que ya se usa.",
    not_found: "Esa versión ya no está. Pulsa «Mirar ahora».",
    other: "No se ha podido publicar. Prueba otra vez.",
    // What «Devolver» can be told.
    another_version: "No se ha hecho nada: ha llegado otra versión mientras mirabas. Está en Inicio.",
    notReturned: "No se ha podido devolver. Prueba otra vez.",
    already_published: "No se ha devuelto: esa versión ya está publicada.",
    already_returned: "Otra persona la ha devuelto antes.",
    reader_changed: "No se ha enviado: mientras escribías ha cambiado quién lo leerá. Léelo otra vez aquí.",
    invalid_reason: "Escribe el motivo, con un máximo de 1000 letras.",
    // What «Retirar» can be told.
    not_published: "Ya no está publicada.",
    notWithdrawn: "No se ha podido retirar. Prueba otra vez.",
    holds_changed: "No se ha retirado: mientras mirabas ha cambiado quién la tiene o qué versión se usa. Prueba otra vez.",
    unknown: "No se sabe si se ha guardado. Mira si sigue en Inicio antes de repetirlo.",
  },
};
