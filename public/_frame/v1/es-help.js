// OikSys frame v1 · the Spanish text of Ayuda: its views, the answers written for the people who use OikSys, and the
// problems they tell. `{who}` is who administers, by name; `{give}`, how this person gets a permission; `{clients}`, what
// this company calls its clients in the menu; `{all}`, `{mine}` and `{arrived}`, the names that the frame and Inicio give
// to those places (es-work.js); `{me}`, what is seen of the person: their name, or on a phone their initials. An answer
// with `when`, one thing or several, is only for whoever has that (help-model.js), and so is a step written as
// [need, step], with one need or several; with «!» before, it is for whoever does not. Nobody reads about something they, or their company, do not
// have, and every place an answer names is there: tests/help-answers follows them one by one. `also`: other words people
// look for it with, which it does not say.
const many = (n, one, more) => `${n} ${n === 1 ? one : more}`;

export default {
  title: "Ayuda", least: (n) => `al menos ${n}`, tell: "Contar un problema",
  views: { guides: "Guías", problems: "Problemas", news: "Novedades" },
  filter: "Buscar en la ayuda", only: (name) => `Solo ${name}.`, all: "Ver todo",
  noMatch: "Nada con esas palabras", noMatchAbout: "Prueba con otra, o cuenta qué te pasa.", noMatchAsk: "Prueba con otra palabra.",
  ask: "¿No está aquí?", askWho: "Pregúntaselo a {who}.",
  give: { own: "Dátelo en Administración.", ask: "Pídeselo a {who}." },
  connections: ["Cómo se conecta cada aplicación", "Qué hay detrás de cada una y qué vive dónde"],
  me: { name: "tu nombre", initials: "tus iniciales" },
  steps: "Pasos", open: "Abrir", whole: "Guía completa", video: "Vídeo", chapters: "Partes del vídeo", old: "Se grabó con la interfaz anterior.", oldNow: "Dónde está ahora cada cosa", videoDown: "El vídeo no se ha podido cargar.", captions: "Español",
  unknown: ["Esa guía ya no está", "Búscala por otra palabra en la lista."], unasked: ["No se ha podido comprobar si tienes esa guía", "Vuelve a intentarlo, o búscala por otra palabra en la lista."],
  groups: { first: "Lo primero", work: "Tu trabajo", account: "Tu cuenta", admin: "Si administras" },

  // [group, title, what it is for, steps, { when, open: [label, page or address] }]
  answers: {
    "primer-dia": ["first", "Tu primer día", "Entrar, moverse y a quién pedir ayuda", ["Entra con tu correo de trabajo. La primera vez te llega un correo para activar tu cuenta.", "Empieza por Inicio: en «{mine}» está lo que espera por ti.", "Tu menú tiene lo que más usa tu puesto. Lo demás está en {all}.", "Si falta algo, mira en Mi perfil qué puedes ver. {give}", "Si algo falla, díselo también a {who}."], { points: true, when: "guides", open: ["Abrir Inicio", "home"] }],
    sitios: ["first", "Qué hay en cada sitio", "Inicio, {clients}, {all} y {me}", ["En Inicio está lo que te toca hacer y lo que ha llegado.", ["blocks", "En {clients}, todo lo de cada ficha junto, venga de la aplicación que venga."], ["!blocks", "En {clients}, la lista de las fichas que puedes ver."], "En {all}, lo demás que puedes abrir, aunque no esté en tu menú.", "En {me}, el aspecto, tu perfil y la salida."], { points: true, also: "salir cerrar sesión menú completo" }],
    buscar: ["first", "Encontrar algo deprisa", "Una página, una ficha, una herramienta o una respuesta", [["wide", "Pulsa «Buscar», arriba. También vale Ctrl K, o ⌘ K en un Mac."], ["!wide", "Pulsa la lupa, arriba."], "Escribe parte del nombre o unas palabras de la respuesta, en cualquier orden y sin preocuparte por las tildes.", "Si buscas una respuesta, verás la frase en Lo que sabemos. Elígela para abrirla en su ficha."], { when: "search" }],
    falta: ["first", "Falta algo que deberías ver", "Una ficha, una aplicación o un botón", ["Abre {all}: ahí está todo lo que puedes abrir.", "Si tampoco sale ahí, puede que no tengas permiso para verlo. {give}"], { also: "no veo encuentro aparece sale permiso permisos acceso {clients} menú completo", open: ["Abrir {all}", "all"] }],
    problema: ["first", "Contar un problema y seguirlo", "Cuando algo no funciona o no se entiende", ["Pulsa «Contar un problema», arriba. En el móvil es el botón «+».", "Di qué ha pasado. Con una frase basta.", ["shared", "Lo recibe quien administra. Cuando lo comparta contigo, sigue en «Problemas» en qué queda."], ["!shared", "Añade una captura, si ayuda."], [["!shared", "!administration"], "Lo recibe quien administra. Cuando te contesten, lo verás en Inicio, en «{arrived}», y en «Problemas»."], [["!shared", "administration"], "Los que cuenta tu equipo están en Inicio, en «{mine}», hasta que alguien los contesta. En «Problemas» están todos."]], { when: "problems", also: "incidencias error fallo avisar captura" }],
    iphone: ["first", "Instalarlo en un iPhone", "Con su icono, como otra aplicación", ["Abre esta página en Safari.", "Pulsa Compartir, el cuadrado con la flecha hacia arriba. Si no está a la vista, sale al pulsar los tres puntos, junto a la dirección.", "Baja por la lista y elige «Añadir a pantalla de inicio».", "Pulsa «Añadir»."], { also: "móvil teléfono" }],
    android: ["first", "Instalarlo en un Android", "Con su icono, como otra aplicación", ["Abre esta página en Chrome.", "Pulsa el menú de los tres puntos, arriba a la derecha.", "Elige «Instalar aplicación» o «Añadir a pantalla de inicio».", "Confírmalo."], { also: "móvil teléfono" }],
    interfaz: ["first", "La interfaz nueva", "Dónde está ahora cada cosa", ["En Inicio tienes las tareas y los avisos en «{mine}» y «{arrived}».", ["news", "Las guías y las noticias están aquí, en Ayuda."], ["!news", "Las guías están aquí, en Ayuda."], "Las aplicaciones que no salen en tu menú están en {all}."], { points: true, when: "guides", open: ["Abrir {all}", "all"] }],
    inicio: ["work", "Qué sale en Inicio y cuándo se va", "«{mine}» y «{arrived}»", ["«{mine}» es lo que espera por ti: trabajo, decisiones y lo que va mal.", "Sigue ahí hasta que está resuelto.", "«{arrived}» es lo que te cuentan otras personas y las aplicaciones.", ["from:agents", "Los de tus agentes se van con «Visto»; los demás, cuando los lees donde llegaron."], ["from:requests", "Lo que tu agente quiera preguntar a otra área te espera en «{mine}». Nadie lo ve hasta que lo envías tú."]], { points: true, open: ["Abrir Inicio", "home"] }],
    cliente: ["work", "Ver todo junto en {clients}", "Lo que sabe cada aplicación de una ficha", ["Abre {clients} y elige una.", "Cada bloque dice de qué aplicación viene.", "Con «Abrir» sigues en esa aplicación."], { when: "blocks", open: ["Abrir {clients}", "clients"] }],
    herramienta: ["work", "Abrir una herramienta del equipo", "Las que ha hecho tu empresa", ["Abre {all}.", "Baja hasta «Herramientas del equipo».", "Elige una. Se abre aquí mismo."], { when: "tool", also: "menú completo", open: ["Abrir {all}", "all"] }],
    pedir: ["work", "Pedir una herramienta", "Contando qué haces hoy a mano", ["Di qué quieres que haga, con una frase.", "Pon un ejemplo inventado: con qué empiezas y qué tiene que salir.", ["shared", "Cuando lo compartan contigo, sigue en «Problemas» en qué queda."], [["!shared", "!administration"], "Cuando te contesten, lo verás en Inicio, en «{arrived}», y en «Problemas»."], [["!shared", "administration"], "Queda en «Problemas», con lo que pide tu equipo."]], { when: "problems" }],
    crear: ["work", "Crear una herramienta tú", "Si trabajas con un agente", [["kit", "Abre el kit de herramientas con tu agente. Explícale qué quieres ver o calcular."], ["!kit", "El kit de herramientas viene con el código de OikSys, en la carpeta «devkit». Ábrelo con tu agente y explícale qué quieres ver o calcular."], "Pruébala con los datos de ejemplo del kit.", "Pídele que compruebe los permisos y prepare la propuesta.", "Cuando se apruebe, aparecerá en {all} para quienes tengan permiso. Con ella nadie ve más de lo que ya podía ver."], { when: "tools", open: ["Abrir el kit", "kit"] }],
    aspecto: ["account", "Ponerlo en claro o en oscuro", "Se recuerda en este navegador", ["Pulsa {me}.", "Elige «Claro» u «Oscuro»."], { also: "modo tema color", open: ["Abrir Mi perfil", "perfil"] }],
    menu: ["account", "Ordenar tu menú", "Lo que usas, arriba", ["Pulsa {me} y abre «Tu menú», en tu perfil.", "Sube o baja lo que quieras, y quita o pon lo que falte.", "Pulsa «Guardar». Lo que no pongas sigue en {all}."], { when: "views", open: ["Abrir Tu menú", "/next/perfil/?ver=menu"] }],
    "cuenta-plane": ["account", "Conectar tu cuenta de Plane", "Para ver tus tareas y tus avisos", ["Abre Inicio.", "En el aviso de arriba, pulsa «Conectar» y entra con tu cuenta.", "Si no sale ese botón, pídeselo a {who}."], { when: "connect_plane", open: ["Abrir Inicio", "home"] }],
    clave: ["account", "Probar una herramienta con tus datos", "Con una clave de 8 horas", ["Abre «Claves de acceso», en Mi perfil.", "Pulsa «Crear clave» y cópiala: no se vuelve a enseñar.", "Si te pide que vuelvas a entrar, pulsa «Volver a entrar» y créala después.", "Puedes retirarla antes de que caduque."], { when: "keys", also: "token", open: ["Abrir Claves de acceso", "/next/perfil/?ver=claves"] }],
    // Where Plane keeps the accounts, its own guides say it.
    entrar: ["account", "Si alguien no puede entrar", "Ha perdido la contraseña, el móvil o la llave", [["!administration", "Díselo a {who}."], "Quien cuida del servidor de OikSys envía un enlace nuevo a su correo. Sirve una vez, durante 24 horas.", "Con él se vuelve a poner la cara, la huella o el PIN, o una contraseña nueva."], { when: "!guides", also: "contraseñas recuperar olvidado cuenta clave segundo factor" }],
    alta: ["admin", "Añadir una ficha en {clients}", "Y decir quién la ve", ["Abre {clients} y pulsa el botón de arriba a la derecha.", "Escribe el nombre y guarda.", "Quien tiene permiso para ver todas las fichas también verá la nueva.", "Para dar o quitar acceso, abre Administración y elige una persona o un puesto."], { when: "can:clients", open: ["Abrir {clients}", "clients"] }],
    persona: ["admin", "Dejar entrar a otra persona", "Invitarla, y cambiar lo que puede ver", ["Abre Administración.", "Pulsa «Invitar», o elige a la persona en la lista.", "Elige su puesto: de él sale casi todo lo que puede ver. Lo demás, con «Dar un permiso»."], { when: ["administration", "invitations"], also: "invitar invitación añadir alta usuario rol permiso permisos acceso", open: ["Abrir Administración", "/equipo/"] }],
    // Where nobody is invited from Administración, it is said how to do the rest of it.
    rol: ["admin", "Cambiar lo que puede ver una persona", "Con su puesto y sus permisos", ["Abre Administración y elige a la persona.", "Dale su puesto: de él sale casi todo lo que puede ver.", "Lo demás, con «Dar un permiso»."], { when: ["administration", "noInvitations"], also: "usuario rol permiso permisos acceso", open: ["Abrir Administración", "/equipo/"] }],
  },
  // Two recordings show parts of the Inicio of before: their steps, with what is there now.
  retold: {
    "plane-recepcion": ["En Inicio, en «{mine}», está lo que ha entrado y todavía espera un sitio.", "Abre la entrada en Plane para revisar lo que ha llegado.", "Lee el mensaje y sus adjuntos antes de decidir a qué proyecto corresponde.", "Elige el proyecto correcto entre los destinos para los que tienes permiso.", "Confirma el traslado y comprueba que el contenido sigue unido a la entrada."],
    "plane-notificaciones": ["En Inicio, en «{arrived}», están tus notificaciones recientes de Plane.", "Abre una para consultar la pieza y entender qué ha cambiado.", "Se gestionan y se marcan como leídas en Plane."],
  },

  problems: {
    states: { open: "Abierto", closed: "Resuelto", moved: "Movido", unavailable: "No disponible" }, groups: { open: "Abiertos", closed: "Resueltos", other: "Otros" },
    noneShared: ["Todavía no hay ninguno que puedas leer", "Lo que cuentes saldrá aquí cuando quien administra lo comparta contigo."], noneAdmin: ["Nadie ha contado ningún problema", "Cuando alguien cuente uno, saldrá aquí."], noneLeft: ["No quedan problemas por compartir", "Cuando alguien cuente uno, saldrá aquí."],
    down: ["No se han podido cargar los problemas", "Lo que contaste está guardado."], part: "No se han podido leer todos. Puede faltar alguno.",
    denied: ["Tu cuenta no puede contar problemas", "Pide acceso a {who}."], mayNot: "Tu cuenta no puede contar problemas.", readOnly: "Puedes leer problemas, pero no contarlos.", give: { own: "Dátelo en «Quién puede contarlos y leerlos».", ask: "Pide acceso a {who}." }, anyone: "quien administra",
    more: "Ver más", mine: "Lo contaste tú", by: (name) => `Lo contó ${name}`, updated: (when) => `Cambió ${when}`, noText: "Sin más detalle.", unread: "No se ha podido abrir.",
    unknown: ["No encontramos ese problema", "Puede que aún no lo hayan compartido contigo."],
    sent: "Lo recibe quien administra. Lo verás aquí cuando lo comparta contigo.", did: { tell: "Contado", share: "Compartido", grant: "Ya puede leerlo", revoke: "Ya no puede leerlo", person: "Permisos guardados", added: "Añadida. Di qué puede hacer", drop: "Quitada de la lista" },
  },
  // The ones that the portal keeps itself (problems-view.js): a conversation between who tells one and who administers.
  told: {
    one: "Problema", tool: "Herramienta", you: "Tú", someone: "Alguien", all: "Lo que se ha dicho", fresh: "Nuevo", sending: "Enviando…",
    none: ["Todavía no has contado ninguno", "Lo que cuentes saldrá aquí, con lo que te contesten."], denied: ["Tu cuenta no puede contar problemas", "Solo puede quien es del equipo."],
    groups: { answered: "Te han contestado", asks: "Por contestar", open: "Abiertos", solved: "Resueltos" }, states: { solved: "Resuelto", you: "Espera tu respuesta", author: "Contestado", waiting: "Sin contestar todavía", asks: "Por contestar" },
    gone: ["Este problema ya no está", "Puede que alguien lo haya borrado."], from: (what) => `Se envió desde ${what}`, left: (name) => `${name} ya no es del equipo: no verá lo que contestes.`,
    more: "Añadir algo", answerTo: (name) => `Contestar a ${name}`, again: "Si sigue pasando, di cuándo", reopenAsk: "Por qué se abre otra vez", solve: "Está resuelto", still: "Sigue pasando", reopen: "Volver a abrir",
    add: "Añadir una captura", drawing: "Preparando la captura…", takeOff: "Quitar", pictureAlt: "La captura que se enviará", pictureOf: (name) => `Captura de ${name}`, pictureGone: (days) => `La captura se borró a los ${days} días de resolverse.`,
    also: "Enviar también dónde estabas y con qué", goes: (who) => `Le llega a ${who}. No sale de OikSys.`, goesHere: "Lo ve quien administra. No sale de OikSys.", goesNowhere: "Nadie más administra: queda apuntado aquí y no sale de OikSys.", rest: "las demás personas que administran",
    sent: "Cuando te contesten, lo verás aquí y en Inicio.",
    did: { solved: (who) => (who === "Tú" ? "Lo diste por resuelto" : `${who} lo dio por resuelto`), open: (who) => (who === "Tú" ? "Lo abriste otra vez" : `${who} lo abrió otra vez`) },
    done: { tell: "Contado", reply: "Enviado", solve: "Resuelto", reopen: "Abierto otra vez", delete: "Borrado" }, asked: { tell: "Contar un problema", reply: "Contestar", solve: "Dar por resuelto", reopen: "Volver a abrir", delete: "Borrar" },
    delete: { open: "Borrar", yes: "Borrar", title: "¿Borrar este problema?", own: "Se borra lo que has escrito y la captura. No se puede recuperar.", text: (name) => `Se borra todo, también las capturas, y ${name} dejará de verlo. No se puede recuperar.`,
      why: { failed: "No se ha borrado.", unknown: "No se sabe si se ha borrado. Vuelve a intentarlo.", denied: "Ya hay una respuesta: solo puede borrarlo quien administra.", changed: "No se ha borrado: alguien ha escrito antes. Léelo y vuelve a intentarlo." } },
    why: {
      missing: "Escribe algo o añade una captura.", failed: "No se ha enviado. Lo que has escrito sigue aquí.", unknown: "No se sabe si ha llegado. Puedes enviarlo otra vez: no saldrá dos veces.", denied: "Ya no tienes permiso para esto. Lo que has escrito sigue aquí.",
      gone: "Este problema ya no está.", changed: (who) => `${who || "Alguien"} ha escrito antes. Léelo y envía lo tuyo si aún hace falta.`, arrived: "Lo primero que enviaste sí llegó. Esto lo has escrito después y aún no se ha enviado.",
      many: "Has enviado muchos en una hora. Espera un poco: lo que has escrito sigue aquí.", large: "La captura pesa demasiado. Quítala o añade otra.", picture: "Esa captura no se ha podido guardar. Quítala o añade otra.", type: "Esa imagen no se puede abrir. Prueba con otra.", heavy: "Esa imagen pesa demasiado. Prueba con otra.",
    },
  },
  device: { in: (browser, system) => `${browser} en ${system}`, installed: "instalado", unknown: "Otro navegador" },
  // Asking for a tool goes the same way as a problem, with other questions.
  toolForm: { open: "Pedir una herramienta", text: "No hace falta saber cómo se hace. No pongas datos de nadie.", title: "Qué quieres que haga", titleHint: "Avisarme de lo que caduca esta semana", body: "Un ejemplo", bodyHint: "Con qué empiezas hoy y qué te gustaría que saliera", missing: "Di qué quieres que haga, con una frase.", said: (title) => `Herramienta: ${title}` },
  formText: "Algo de la aplicación que no va o no se entiende. No pongas datos de nadie.",
  form: {
    title: "Qué ha pasado", titleHint: "No me deja guardar los cambios", body: "Más detalle, si ayuda", bodyHint: "Qué hacías y qué esperabas que pasara", where: "Dónde", page: (name) => `Decir que estaba en ${name}`, pageLine: (name) => `Página: ${name}`,
    send: "Enviar", missing: "Di qué ha pasado, con una frase.", failed: "No se ha enviado. Lo que has escrito sigue aquí.", unknown: "No se sabe si ha llegado. Puedes enviarlo otra vez: no saldrá dos veces.", denied: "Ya no tienes permiso para contar problemas.",
    unsure: { own: "No se sabe si ha llegado lo que enviaste. Búscalo en GitHub antes de enviar otro.", ask: "No se sabe si ha llegado lo que enviaste. Pregúntaselo a {who} antes de enviar otro." },
    // All that is said of the one that did arrive goes together, before the one that has not been sent.
    arrived: (which, then) => [`Lo que enviaste antes sí llegó: ${which}.`, then, "Lo que has escrito ahora no se ha enviado."].filter(Boolean).join(" "), see: "Verlo", another: "Enviar como otro",
  },
  admin: {
    share: "Por compartir", shareAbout: "Quien lo contó aún no puede leerlo aquí.", shareWith: (name) => `Compartir con ${name}`, shareShort: "Compartir",
    people: "Quién puede contarlos y leerlos", add: "Añadir a alguien", addTitle: "¿A quién añades?", choose: "Elige a una persona", filter: "Buscar a una persona", noMatch: "Nadie con ese nombre.", teamDown: "No se ha podido leer el equipo.", teamAll: "Ya están todas las personas del equipo.",
    down: "No se ha podido leer quién puede contarlos y leerlos.", only: ["Esto lo abre quien administra los problemas", "Los que puedes leer están en la lista."], unknown: ["Esa persona ya no está aquí", "Mira en la lista quién puede contarlos y leerlos."],
    access: { none: "Sin acceso", create: (list) => `Cuenta en ${list}`, read: "Solo lee" }, reads: (n) => (n ? `lee ${many(n, "problema", "problemas")}` : "no lee ninguno"),
    pending: "Sin cuenta enlazada", pendingAbout: "Tenían acceso antes. Añádelas otra vez y quítalas de aquí.", pendingWhy: { "sin-entrada-plane": "Nunca entró con Plane", "sin-vinculo-oiksys": "Su cuenta de Plane no es de nadie de aquí", colision: "Su cuenta choca con la de otra persona" }, pendingOther: "Sin enlazar", could: (list) => `Contaba en ${list}`, didRead: (list) => `leía ${list}`, drop: "Quitar",
    activity: "Actividad", sending: (going, who, where) => (going ? `${who} está enviando un problema de ${where}. Si tarda, búscalo en GitHub antes de repetirlo.` : `No se sabe si llegó el problema de ${where} que envió ${who}. Búscalo en GitHub antes de repetirlo.`),
    actions: { "issue.create.requested": (who) => `${who} empezó a contar un problema`, "issue.created": (who) => `${who} contó un problema`, "issue.grant": (who, to) => `${who} lo compartió con ${to}`, "issue.revoke": (who, to) => `${who} dejó de compartirlo con ${to}`, "user.permissions": (who, to) => `${who} cambió los permisos de ${to}`, "pending.dropped": (who, to) => `${who} quitó el permiso antiguo de ${to}` },
    asked: { share: "Compartir", grant: "Dar a leer", revoke: "Dejar de dar a leer", person: "Permisos", added: "Añadir a alguien", drop: "Quitar de la lista" },
    person: "Permisos", active: "Puede entrar en Problemas", repos: "Puede contar problemas de", save: "Guardar permisos", earlier: "Guardado el cambio anterior", ofEarlier: (said) => `Del cambio anterior: ${said[0].toLowerCase()}${said.slice(1)}`, changed: "Alguien ha cambiado estos permisos antes. Revisa cómo han quedado y guarda otra vez.", unread: "Alguien ha cambiado los permisos antes, y no se ha podido leer cómo han quedado.",
    mine: "Se guardó tu cambio anterior, y este no. Mira lo que hay ahora y vuelve a intentarlo.", mineUnread: "Esto ya no es lo que había, y no se ha podido leer cómo ha quedado. Puede ser por tu cambio anterior.", readsTitle: "Lo que puede leer", noReads: "Nada todavía.", revoke: "Quitar", revokeOne: (name) => `Quitar ${name}`,
    grant: "Dar a leer otro", grantProject: "Dónde", grantNumber: "Número", grantCheck: "Comprobar", grantSave: "Dar a leer", grantMissing: "Escribe el número del problema.",
  },
  news: { house: "Aviso", filter: "Buscar en las novedades", noMatch: ["Ninguna novedad con esas palabras", "Prueba con otra, o con el nombre de la aplicación."], none: "Todavía no hay novedades publicadas. Saldrán aquí en cuanto las haya.", months: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"], unknown: ["Esa novedad ya no está", "Mira las últimas en la lista."] },
};
