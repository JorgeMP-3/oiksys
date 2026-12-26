// OikSys frame v1 · the Spanish text of Ayuda: its views, the answers written for the people who use OikSys, and the
// problems they tell. `{who}` is who administers, by name, and
// `{clients}`, what this company calls its clients in the menu; `{all}`, `{mine}` and `{arrived}` are
// the names that the frame and Inicio give to those places (es-work.js). An answer with `when` is only for whoever has that
// (help-model.js), so nobody reads about something they, or their company, do not have.
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

export default {
  title: "Ayuda", least: (n) => `al menos ${n}`, tell: "Contar un problema",
  views: { guides: "Guías", problems: "Problemas", news: "Novedades" },
  filter: "Buscar en la ayuda", only: (name) => `Solo ${name}.`, all: "Ver todo",
  noMatch: "Nada con esas palabras", noMatchAbout: "Prueba con otra, o cuenta qué te pasa.", noMatchAsk: "Prueba con otra palabra.",
  ask: "¿No está aquí?", askWho: "Pregúntaselo a {who}.", askAnyone: "Pregúntaselo a quien administra.",
  connections: ["Cómo se conecta cada aplicación", "Qué hay detrás de cada una y qué vive dónde"],
  steps: "Pasos", open: "Abrir", whole: "Guía completa", video: "Vídeo", chapters: "Partes del vídeo", old: "Se grabó con la interfaz anterior.", oldNow: "Dónde está ahora cada cosa", videoDown: "El vídeo no se ha podido cargar.", captions: "Español",
  unknown: ["Esa guía ya no está", "Búscala por otra palabra en la lista."],
  groups: { first: "Lo primero", work: "Tu trabajo", account: "Tu cuenta", admin: "Si administras" },

  // [group, title, what it is for, steps, { when, open: [label, page or address] }]
  answers: {
    "primer-dia": ["first", "Tu primer día", "Entrar, moverse y a quién pedir ayuda", ["Entra con tu correo de trabajo. La primera vez te llega un mensaje para crear tu contraseña.", "Empieza por Inicio: en «{mine}» está lo que espera por ti.", "Tu menú tiene lo que más usa tu puesto. Lo demás está en {all}.", "Si falta algo, mira en Mi perfil, en «Qué puedes ver», y pídeselo a {who}.", "Si algo falla, pulsa «Contar un problema» en {all}."], { points: true, when: "guides", open: ["Abrir Inicio", "home"] }],
    sitios: ["first", "Qué hay en cada sitio", "Inicio, {clients}, {all} y tu nombre", ["En Inicio está lo que te toca hacer y lo que ha llegado.", "En {clients}, todo lo de cada ficha junto, venga de la aplicación que venga.", "En {all}, lo demás que puedes abrir, aunque no esté en tu menú.", "En tu nombre, el aspecto, tu menú y la salida."], { points: true }],
    buscar: ["first", "Encontrar algo deprisa", "Una página, una ficha o una herramienta", ["Pulsa la lupa, arriba. En el ordenador también vale Ctrl K, o ⌘ K en un Mac.", "Escribe parte del nombre.", "Elige el resultado."], { when: "search" }],
    falta: ["first", "Falta algo que deberías ver", "Una ficha, una aplicación o un botón", ["Abre Mi perfil y entra en «Qué puedes ver».", "Mira si aparece ahí.", "Pide lo que falte a {who}."], { open: ["Ver qué puedes ver", "perfil?ver=permisos"] }],
    problema: ["first", "Contar un problema y seguirlo", "Cuando algo no funciona o no se entiende", ["Pulsa «Contar un problema», arriba. En el móvil es el botón «+».", "Di qué ha pasado. Con una frase basta.", "Mira en «Problemas» en qué quedó."], { when: "problems", also: "incidencias" }],
    iphone: ["first", "Instalarlo en un iPhone", "Con su icono, como otra aplicación", ["Abre esta página en Safari.", "Pulsa Compartir, el cuadrado con la flecha hacia arriba.", "Elige «Añadir a pantalla de inicio».", "Pulsa «Añadir»."]],
    android: ["first", "Instalarlo en un Android", "Con su icono, como otra aplicación", ["Abre esta página en Chrome.", "Pulsa el menú de los tres puntos, arriba a la derecha.", "Elige «Instalar aplicación» o «Añadir a pantalla de inicio».", "Confírmalo."]],
    interfaz: ["first", "La interfaz nueva", "Dónde está ahora cada cosa", ["Bandeja está en Inicio, en «{mine}» y «{arrived}».", "Estudio es ahora Piezas, y Planificador, Plan.", "Las alertas y las ofertas de Paid Media están en Resultados.", "Las incidencias están aquí, en «Problemas», y las noticias, en «Novedades».", "Las aplicaciones que no salen en tu menú están en {all}."], { points: true, when: "guides", open: ["Abrir {all}", "all"] }],
    inicio: ["work", "Qué sale en Inicio y cuándo se va", "«{mine}» y «{arrived}»", ["«{mine}» es lo que espera por ti: trabajo, decisiones y lo que va mal.", "Sigue ahí hasta que está resuelto.", "«{arrived}» es lo que te cuentan otras personas y las aplicaciones.", "Se va cuando pulsas «Visto»."], { points: true, open: ["Abrir Inicio", "home"] }],
    aprobar: ["work", "Aprobar una pieza", "Viéndola antes", ["En Inicio, abre la pieza que espera tu revisión.", "Mírala y pulsa «Aprobar».", "Confírmalo. Se guarda tu nombre.", "Si la has hecho tú, la aprueba otra persona."], { when: "approve", open: ["Abrir Inicio", "home"] }],
    cliente: ["work", "Ver todo junto en {clients}", "Lo que sabe cada aplicación de una ficha", ["Abre {clients} y elige una.", "Cada bloque dice de qué aplicación viene.", "Con «Abrir» sigues en esa aplicación."], { open: ["Abrir {clients}", "clients"] }],
    herramienta: ["work", "Abrir una herramienta del equipo", "Las que ha hecho tu empresa", ["Abre {all}.", "Baja hasta «Herramientas del equipo».", "Elige una. Se abre aquí mismo."], { when: "tool", open: ["Abrir {all}", "all"] }],
    pedir: ["work", "Pedir una herramienta", "Contando qué haces hoy a mano", ["Di qué quieres que haga, con una frase.", "Pon un ejemplo inventado: con qué empiezas y qué tiene que salir.", "Mira en «Problemas» en qué queda."], { when: "problems" }],
    crear: ["work", "Crear una herramienta tú", "Si trabajas con un agente", ["Abre el kit de herramientas con tu agente. Explícale qué quieres ver o calcular.", "Pruébala con los datos de ejemplo del kit.", "Pídele que compruebe los permisos y prepare la propuesta.", "Cuando se apruebe, aparecerá en {all} para quienes tengan permiso. Con ella nadie ve más de lo que ya podía ver."], { when: "tools", open: ["Abrir el kit", "kit"] }],
    aspecto: ["account", "Ponerlo en claro o en oscuro", "Se recuerda en este navegador", ["Pulsa tu nombre.", "Elige «Claro» u «Oscuro»."], { open: ["Abrir Mi perfil", "perfil"] }],
    menu: ["account", "Ordenar tu menú", "Lo que usas, arriba", ["Abre Mi perfil y entra en «Tu menú».", "Sube, baja, pon o quita lo que quieras.", "Guarda. Lo que quites sigue en {all}."], { open: ["Ordenar mi menú", "perfil?ver=menu"] }],
    "cuenta-plane": ["account", "Conectar tu cuenta de Plane", "Para ver tus tareas y tus avisos", ["Abre Mi perfil y entra en «Plane».", "Pulsa «Conectar» y entra con tu cuenta."], { when: "connect_plane", open: ["Abrir Mi perfil", "perfil?ver=plane"] }],
    clave: ["account", "Crear una clave de acceso", "Para probar una herramienta con tus datos", ["Abre Mi perfil y entra en «Claves de acceso».", "Pulsa «Crear clave» y cópiala: no se vuelve a enseñar.", "Dura 8 horas. Puedes retirarla antes."], { when: "keys", open: ["Abrir las claves", "perfil?ver=claves"] }],
    alta: ["admin", "Añadir una ficha en {clients}", "Y decir quién la ve", ["Abre {clients} y pulsa el botón de arriba a la derecha.", "Escribe el nombre y guarda.", "En Administración, di quién puede verla."], { when: "can:clients", open: ["Abrir {clients}", "clients"] }],
    persona: ["admin", "Dejar entrar a otra persona", "O cambiar lo que puede ver", ["Abre Administración.", "Busca a la persona, o invítala.", "Elige su puesto: de él sale lo que puede ver."], { when: "administration", open: ["Abrir Administración", "/equipo/"] }],
  },

  problems: {
    states: { open: "Abierto", closed: "Resuelto", moved: "Movido", unavailable: "No disponible" }, groups: { open: "Abiertos", closed: "Resueltos", other: "Otros" },
    none: ["No has contado ningún problema", "Si algo no funciona o no se entiende, cuéntalo. Aquí verás en qué queda."], noneShared: ["Todavía no hay ninguno que puedas leer", "Lo que cuentes saldrá aquí cuando quien administra lo comparta contigo."], noneAdmin: ["Nadie ha contado ningún problema", "Cuando alguien cuente uno, saldrá aquí."], noneLeft: ["No quedan problemas por compartir", "Cuando alguien cuente uno, saldrá aquí."],
    down: ["No se han podido cargar los problemas", "Lo que contaste está guardado."], part: "No se han podido leer todos. Puede faltar alguno.",
    denied: ["Tu cuenta no puede contar problemas", "Pide acceso a {who}."], mayNot: "Tu cuenta no puede contar problemas. Pide acceso a {who}.", readOnly: "Puedes leer problemas, pero no contarlos. Pide acceso a {who}.", anyone: "quien administra",
    more: "Ver más", mine: "Lo contaste tú", by: (name) => `Lo contó ${name}`, updated: (when) => `Cambió ${when}`, noText: "Sin más detalle.", unread: "No se ha podido abrir.",
    unknown: ["No encontramos ese problema", "Puede que aún no lo hayan compartido contigo."], reply: (name) => (name ? `Respuesta de ${name}` : "Respuesta"), list: "Todos los problemas",
    solve: "Marcar como resuelto", solveTitle: "¿Está resuelto?", solveText: "Quien lo contó verá que está resuelto y lo que escribas.", solveLabel: "Qué se ha hecho", one: "Problema", did: { tell: "Contado",  solve: "Resuelto", share: "Compartido", grant: "Ya puede leerlo", revoke: "Ya no puede leerlo", person: "Permisos guardados", added: "Añadida. Di qué puede hacer", drop: "Quitada de la lista" },
  },
  // The ones that OikSys keeps itself (problems-view.js): a conversation between who tells one and who administers.
  told: {
    groups: { answered: "Te han contestado", asks: "Por contestar", open: "Abiertos", solved: "Resueltos" }, you: "Tú", someone: "Alguien", tool: "Herramienta", all: "Lo que se ha dicho", fresh: "Nuevo",
    states: { solved: "Resuelto", you: "Espera tu respuesta", author: "Contestado", waiting: "Sin contestar todavía", asks: "Por contestar" }, denied: ["Tu cuenta no puede contar problemas", "Solo puede quien es del equipo."],
    gone: ["Este problema ya no está", "Puede que alguien lo haya borrado."], from: (what) => `Se envió desde ${what}`, left: (name) => `${name} ya no tiene cuenta: no verá lo que contestes.`,
    more: "Añadir algo", answerTo: (name) => `Contestar a ${name}`, again: "Si sigue pasando, di cuándo", reopenAsk: "Por qué se abre otra vez", solve: "Está resuelto", still: "Sigue pasando", reopen: "Volver a abrir",
    add: "Añadir una captura", drawing: "Preparando la captura…", takeOff: "Quitar", pictureAlt: "La captura que se enviará", pictureOf: (name) => `Captura de ${name}`, pictureGone: "La captura se borró a los 90 días de resolverse.",
    also: "Enviar también dónde estabas y con qué", goes: (who) => `Le llega a ${who}. No sale de OikSys.`, goesHere: "Lo ve quien administra. No sale de OikSys.", goesNowhere: "Nadie más administra: queda apuntado aquí y no sale de OikSys.", rest: "las demás personas que administran",
    did: { solved: (who) => (who === "Tú" ? "Lo diste por resuelto" : `${who} lo dio por resuelto`), open: (who) => (who === "Tú" ? "Lo abriste otra vez" : `${who} lo abrió otra vez`) },
    done: { tell: "Contado", reply: "Enviado", solve: "Resuelto", reopen: "Abierto otra vez", delete: "Borrado", pass: "Pasado a Incidencias" },
    delete: { title: "¿Borrar este problema?", own: "Se borra lo que has escrito y la captura. No se puede recuperar.", text: (name) => `Se borra todo, también las capturas, y ${name} dejará de verlo. No se puede recuperar.` },
    pass: { open: "Pasar a Incidencias", title: "Pasar a Incidencias", text: "Va a GitHub, fuera de OikSys. No van la captura ni quién lo contó. Quita los nombres y los datos personales.", name: "Título", body: "Qué pasa", send: "Pasar", said: (ref) => `Lo hemos apuntado en Incidencias (${ref}). Te contestaremos aquí.` },
    older: ["Incidencias", "Lo contado antes, y lo que se lleva en GitHub"], olderBack: "Incidencias",
    why: {
      missing: "Escribe algo o añade una captura.", failed: "No se ha enviado. Lo que has escrito sigue aquí.", unknown: "No se sabe si ha llegado. Puedes enviarlo otra vez: no saldrá dos veces.", denied: "Ya no tienes permiso para esto. Lo que has escrito sigue aquí.",
      gone: "Este problema ya no está.", changed: (who) => `${who || "Alguien"} ha escrito antes. Léelo y envía lo tuyo si aún hace falta.`, arrived: "Lo primero que enviaste sí llegó. Esto lo has escrito después y aún no se ha enviado.",
      many: "Has enviado muchos en una hora. Espera un poco: lo que has escrito sigue aquí.", large: "La captura pesa demasiado. Quítala o añade otra.", picture: "Esa captura no se ha podido guardar. Quítala o añade otra.", type: "Esa imagen no se puede abrir. Prueba con otra.", heavy: "Esa imagen pesa demasiado. Prueba con otra.",
    },
  },
  // Asking for a tool goes the same way as a problem, with other questions.
  toolForm: { open: "Pedir una herramienta", text: "No hace falta saber cómo se hace. No pongas datos de nadie.", title: "Qué quieres que haga", titleHint: "Avisarme de lo que caduca esta semana", body: "Un ejemplo", bodyHint: "Con qué empiezas hoy y qué te gustaría que saliera", missing: "Di qué quieres que haga, con una frase.", said: (title) => `Herramienta: ${title}` },
  device: { in: (browser, system) => `${browser} en ${system}`, installed: "instalado", unknown: "Otro navegador" },
  formText: "Algo de la aplicación que no va o no se entiende. No pongas datos de nadie.",
  form: {
    title: "Qué ha pasado", titleHint: "No me deja guardar los cambios", body: "Más detalle, si ayuda", bodyHint: "Qué hacías y qué esperabas que pasara", where: "Dónde", page: (name) => `Decir que estaba en ${name}`, pageLine: (name) => `Página: ${name}`,
    send: "Enviar", missing: "Di qué ha pasado, con una frase.", failed: "No se ha enviado. Lo que has escrito sigue aquí.", unknown: "No se sabe si ha llegado. Puedes enviarlo otra vez: no saldrá dos veces.", denied: "Ya no tienes permiso para contar problemas.",
  },
  admin: {
    share: "Por compartir", shareAbout: "Quien lo contó aún no puede leerlo aquí.", shareWith: (name) => `Compartir con ${name}`, shareShort: "Compartir",
    people: "Quién puede contarlos y leerlos", add: "Añadir a alguien", addTitle: "¿A quién añades?", choose: "Elige a una persona", filter: "Buscar a una persona", noMatch: "Nadie con ese nombre.", teamDown: "No se ha podido leer el equipo.", teamAll: "Ya están todas las personas del equipo.",
    down: "No se ha podido leer quién puede contarlos y leerlos.", only: ["Esto lo abre quien administra los problemas", "Los que puedes leer están en la lista."], unknown: ["Esa persona ya no está aquí", "Mira en la lista quién puede contarlos y leerlos."],
    access: { none: "Sin acceso", create: (list) => `Cuenta en ${list}`, read: "Solo lee" }, reads: (n) => (n ? `lee ${many(n, "problema", "problemas")}` : "no lee ninguno"),
    pending: "Sin cuenta enlazada", pendingAbout: "Tenían acceso antes. Añádelas otra vez y quítalas de aquí.", pendingWhy: { "sin-entrada-plane": "Nunca entró con Plane", "sin-vinculo-oiksys": "Su cuenta de Plane no es de nadie de aquí", colision: "Su cuenta choca con la de otra persona" }, pendingOther: "Sin enlazar", could: (list) => `Contaba en ${list}`, didRead: (list) => `leía ${list}`, drop: "Quitar",
    activity: "Actividad", sending: (going, who, where) => (going ? `${who} está enviando un problema de ${where}. Si tarda, búscalo en GitHub antes de repetirlo.` : `No se sabe si llegó el problema de ${where} que envió ${who}. Búscalo en GitHub antes de repetirlo.`),
    actions: { "issue.create.requested": (who) => `${who} empezó a contar un problema`, "issue.created": (who) => `${who} contó un problema`, "issue.grant": (who, to) => `${who} lo compartió con ${to}`, "issue.revoke": (who, to) => `${who} dejó de compartirlo con ${to}`, "user.permissions": (who, to) => `${who} cambió los permisos de ${to}`, "pending.dropped": (who, to) => `${who} quitó el permiso antiguo de ${to}` },
    person: "Permisos", active: "Puede entrar en Problemas", repos: "Puede contar problemas de", save: "Guardar permisos", readsTitle: "Lo que puede leer", noReads: "Nada todavía.", revoke: "Quitar", revokeOne: (name) => `Quitar ${name}`,
    grant: "Dar a leer otro", grantProject: "Dónde", grantNumber: "Número", grantCheck: "Comprobar", grantSave: "Dar a leer", grantMissing: "Escribe el número del problema.",
  },
  news: { house: "Aviso", filter: "Buscar en las novedades", noMatch: ["Ninguna novedad con esas palabras", "Prueba con otra, o con el nombre de la aplicación."], none: "Todavía no hay novedades publicadas. Saldrán aquí en cuanto las haya.", months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"], unknown: ["Esa novedad ya no está", "Mira las últimas en la lista."] },
  // What does not exist yet, said where it is pressed.
  needs: {
    problemOwn: "Necesita que Incidencias deje leer lo que uno mismo cuenta. Hoy solo se ve cuando alguien lo comparte contigo.",
    problemReply: "Necesita que Incidencias traiga la respuesta. Hoy solo dice si está abierto o cerrado.",
    problemSolve: "Necesita que OikSys pueda cerrar un problema y contestar. Hoy se hace en GitHub.",
  },
};
