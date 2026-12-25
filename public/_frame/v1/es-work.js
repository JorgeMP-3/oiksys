// OikSys frame v1 · the Spanish text of the screens people work in: Inicio, Clientes and Todo, and the frame around
// them. Scripts and pages read it from here; no text of these screens is written anywhere else.
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

export default {
  frame: {
    nav: "Principal", more: "Más", tabs: "Secciones", skip: "Saltar al contenido", home: (company) => (company ? `OikSys, ${company}. Ir a Inicio` : "OikSys. Ir a Inicio"),
    all: "Todo", help: "Ayuda", profile: "Mi perfil", logout: "Salir", light: "Claro", dark: "Oscuro", mode: "Aspecto", person: "Tu cuenta",
    unchanged: "Esta pantalla aún no ha cambiado.", back: (page) => `Volver a ${page}`, views: "Vistas",
  },
  titles: { home: "Inicio", clients: "Clientes", all: "Todo", help: "Ayuda" },
  retry: "Reintentar", close: "Cerrar", cancel: "Cancelar", undo: "Deshacer", loading: "Cargando…", more: "Más acciones",
  home: {
    views: { mine: "Te toca", arrived: "Ha llegado", later: "Más tarde" },
    groups: { late: "Con retraso", today: "Hoy", week: "Esta semana", later: "Más adelante", undated: "Sin fecha" },
    sources: { tasks: "Tarea", todos: "Pendiente", pieces: "Pieza", reception: "Recepción", ads: "Anuncios", offers: "Ofertas", notifications: "Plane", agents: "Agente", clients: "Cliente", ready: "Piezas" },
    facts: { client: "Cliente", due: "Para", who: "Lleva", from: "Escribe", channel: "Canal", format: "Formato", author: "Autoría", since: "Espera desde", received: "Llegó", spent: "Gastado", ads: "Anuncios" },
    nobody: "Nadie", late: (day) => `${day}, con retraso`, noClient: "Sin cliente", you: "Tú",
    review: (name) => `${name} espera tu revisión`,
    expired: (name) => `${name} ha caducado y sus anuncios siguen`, undatedOffer: (name) => `${name} tiene anuncios y no tiene fecha de fin`,
    ads: (n) => (n === 1 ? "Un anuncio necesita que lo mires" : `${n} anuncios necesitan que los mires`),
    ready: (n) => plural(n, "pieza lista para publicar", "piezas listas para publicar"), readyAbout: "Aprobadas en Estudio",
    running: (n) => plural(n, "anuncio en marcha", "anuncios en marcha"),
    channels: { whatsapp: "WhatsApp", email: "Correo", web: "Formulario", phone: "Teléfono" },
    changes: { mention: "te ha mencionado en", comment: "ha comentado en", state: "ha movido", assign: "te ha asignado", priority: "ha cambiado la prioridad de", other: "ha cambiado" },
    toState: (state) => ` a «${state}»`, someone: "Alguien",
    empty: {
      mine: ["No tienes nada pendiente", "Lo que te toque aparecerá aquí."],
      arrived: ["No ha llegado nada nuevo", "Aquí verás lo que te digan otras personas y tus agentes."],
      later: ["No has aplazado nada", "Con «Más tarde», algo sale de tu lista y vuelve el día que elijas."],
    },
    missing: (names) => `No se ha podido leer ${names}. Puede faltar algo en la lista.`,
    missingNames: { tasks: "tus tareas", todos: "los pendientes", pieces: "las piezas por revisar", reception: "Recepción", ads: "Anuncios", notifications: "los avisos de Plane", agents: "los avisos de tus agentes", clients: "los avisos de tus clientes" },
    left: (n) => (n === 0 ? "No queda nada." : n === 1 ? "Queda una." : `Quedan ${n}.`),
    backOn: (day) => `Vuelve ${day}`, choose: ["Elige algo de la lista", "Se abre aquí, sin perder tu sitio."],
    filters: { all: "Todo", seen: "Vistos", unclassified: "Por clasificar" }, older: "Ver más antiguas",
    seen: "Ya vistos", showSeen: (n) => (n === 1 ? "Ver el que ya has visto" : `Ver los ${n} que ya has visto`),
    draft: "Qué hay que cambiar", draftHint: "Lo que escribas se guarda en este navegador mientras no lo envíes.",
    confirm: { title: (name) => `¿Aprobar ${name}?`, text: "Quien prepara los anuncios la verá como lista para publicar. Se guarda tu nombre.", action: "Aprobar" },
    preview: "Vista previa", noPreview: "Plane no ha dejado ver la pieza.",
    when: { tomorrow: "Mañana", monday: "El lunes", week: "En una semana" },
    notMine: { author: "La has hecho tú: la aprueba otra persona.", annotations: "Tiene anotaciones sin resolver. Ábrela en Plane." },
    classify: "¿De qué cliente es?",
  },
  todo: {
    new: "Nuevo pendiente", title: "Qué hay que hacer", client: "Cliente", due: "Para cuándo", who: "Quién lo hace", none: "Ninguno", save: "Guardar pendiente",
    missing: "Escribe qué hay que hacer.", saved: "Pendiente guardado.",
  },
  actions: {
    done: "Hecho", later: "Más tarde", seen: "Visto", approve: "Aprobar", review: "Revisar", changes: "Pedir cambios", classify: "Clasificar", assign: "Asignar", see: "Ver", open: "Abrir",
    back: "Traer ahora", openPlane: "Abrir en Plane", check: "Comprobar",
    did: { done: "Hecho", later: "Aplazado", seen: "Visto", approve: "Aprobada", changes: "Cambios pedidos", classify: "Clasificada", assign: "Asignada", back: "De vuelta en tu lista", saved: "Guardado" },
  },
  problems: {
    denied: "Ya no tienes permiso para esto.", gone: "Ya no está. Quizá lo ha borrado alguien.",
    changed: (who) => `${who || "Alguien"} lo ha cambiado antes. Esto es lo que hay ahora.`,
    down: "No se ha guardado.", unknown: "No se sabe si se ha guardado.", session: "Tu sesión ha terminado. Vuelve a entrar.",
    author: "Es tuya: la tiene que aprobar otra persona.", annotations: "Tiene anotaciones sin resolver.",
  },
  // What a button needs that does not exist yet. The proposal says it when the button is pressed.
  needs: {
    title: "Aún no existe",
    plane: "Necesita que OikSys pueda escribir en Plane. Hoy solo lo lee.",
    preview: "Ver la pieza aquí necesita que Plane se la deje a OikSys. Hoy se aprueba por el nombre.",
    later: "Necesita que OikSys guarde lo que aplazas. Hoy no tiene dónde.",
    todos: "Necesita la lista de pendientes de OikSys, que aún no está hecha.",
    agents: "Funciona cuando la empresa tiene instalados los agentes.",
    reception: "Funciona cuando la empresa tiene instalada Recepción.",
    clientTodos: "Necesita la lista de pendientes de OikSys, que aún no está hecha.",
  },
};
