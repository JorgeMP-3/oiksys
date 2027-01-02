// Texts that the server and the build write, in Spanish.

export default {
  // Above a tool that whoever administers opens before publishing it (src/tools.mjs).
  trial: {
    title: (version) => `Estás probando la versión ${version}.`,
    text: "La ves tú, con tus permisos y los datos de la empresa.",
    invented: (name) => `La ves como ${name}, una persona inventada. Sus clientes y sus datos también son inventados.`,
    missing: (what) => `También lee ${what.length < 2 ? what[0] : `${what.slice(0, -1).join(", ")} y ${what.at(-1)}`}, y de eso no hay datos inventados: esa parte dará un fallo o saldrá vacía.`,
    as: "Probarla como",
    you: "Tú",
    back: "Volver a Herramientas",
    toTurn: "Volver a «Te toca»",
  },
  viewBlocks: {
    notices: "Avisos",
    quick: "Accesos rápidos",
    today: "Te toca hoy",
    notifications: "Notificaciones",
    clients: "Tus clientes",
    unsorted: "Por clasificar",
  },
  events: {
    crmUpdated: "Resultados del CRM actualizados",
    leadsMissing: "Meta ≠ CRM: faltan leads en el CRM",
    newAd: "Anuncio nuevo en Meta",
  },
  appGroups: {
    inside: {
      title: "Dentro de Plane",
      text: "Una cuenta y unos permisos para las tres.",
    },
    assistant: {
      title: "Para tu asistente de IA",
      text: "Conectores para Claude y ChatGPT.",
    },
    team: {
      title: "Del equipo",
      text: "Va aparte de las demás.",
    },
  },
  // The search of the portal by the agent of a person (agent-search.mjs): its line in «Permitir», and its name among the programs.
  agentSearch: { administrators: "Quién administra", purpose: "Buscar en OikSys lo mismo que encuentro yo", program: "Búsqueda", known: "Lo que sabemos" },
  privatePages: { program: "Borradores", purpose: "Ver qué páginas tengo y crear, leer y cambiar mis borradores con datos inventados",
    printHelp: "Para imprimir la hoja entera, pulsa «Imprimir» en la página o usa Ctrl+P o ⌘P.",
    stopped: "Esta página ha pedido demasiados archivos.",
    simplify: "La hemos parado. Pídele a tu agente que la simplifique y verás aquí los cambios.",
    waiting: "Tu página está en cola. Ya he guardado los cambios.",
    private: "Borrador privado.", invented: "Datos inventados.", as: "Probar como",
    mine: "Con mis clientes", personal: "Estás viendo tus clientes.",
    personalHome: "Estás viendo tus clientes. La página también puede leer lo que te espera en Inicio y tus citas de hoy.",
    explain: "Solo tu agente ha visto el código y, si eliges tus clientes, esta versión podrá leer tu nombre y los de los clientes que ambos veis cada vez que la abras.",
    explainReads: parts => `Solo tu agente ha visto el código. Si eliges tus clientes, la página podrá leer ${new Intl.ListFormat("es").format(["tu nombre", "los de tus clientes", ...parts])} si tu agente tiene acceso.`,
    details: {
      "get_client_context": "sus contactos y teléfonos",
      "appointments.next@1": "sus próximas citas",
      "plane-tasks.mine@1": "tus tareas pendientes",
      my_home: "lo que te espera en Inicio y tus citas de hoy",
    },
    missing: {
      "appointments.next@1": "El agente que hizo esta página no tiene acceso a las citas.",
      "plane-tasks.mine@1": "El agente que hizo esta página no tiene acceso a tus tareas.",
      my_home: "El agente que hizo esta página no tiene acceso a Inicio.",
    },
    partial: {
      "appointments.next@1": "No se pueden consultar las citas de algunos clientes.",
      "plane-tasks.mine@1": "Puede que falten tareas de algunos clientes.",
      my_home: "Puede que falten cosas de Inicio. Compruébalo allí.",
    },
    failed: {
      "appointments.next@1": "No se han podido consultar las citas.",
      "plane-tasks.mine@1": "No se han podido consultar tus tareas.",
      my_home: "No se ha podido consultar Inicio. Comprueba allí qué te espera.",
    },
    noKey: "Conecta tu cuenta de Plane para ver tus tareas.",
    examples: {
      waits: [
        { title: "Cartel de la temporada", from: "Campañas", says: "Mar lo necesita hoy" },
        { title: "¿A qué hora llega el pedido?", from: "Preguntas", says: "Álex espera tu respuesta" },
        { title: "Enviar el presupuesto", from: "Tareas", says: "Para hoy" },
      ],
      visit: "Revisar el catálogo",
      names: ["Mar Soler", "Álex Nieto", "Inés Río", "Pablo Olmo", "Alicia Salas", "Iván Grau", "Ana Mora", "Lola Prado", "Elena Alba", "Lucas Gil", "Marta Pons", "Alba Luz"],
      tasks: ["Enviar el presupuesto", "Revisar el calendario", "Confirmar la entrega", "Preparar las fotos"],
      states: ["Por hacer", "En curso"],
    },
    until: day => `Se borrará el ${day} si no vuelves a abrirla.`,
    unreadable: "Hay palabras que no se leen bien.", overflow: "Parte de la página se sale de la pantalla.",
    error: "Hay un error en la página.", tell: "Díselo a tu agente.",
    clients: {
      vera: [
        [5, "Bruma Café"], [6, "Casa Mimbre"], [7, "Centro de Fisioterapia y Recuperación Deportiva Brisa del Valle"],
        [8, "Cooperativa de Aceite de la Sierra Clara"], [9, "Escuela de Música La Casa del Viento"],
        [10, "Muebles Junco"], [1, "Óptica Nortelia"], [3, "Panadería Calamiga"], [11, "Taller Trébol"],
      ],
      leo: [[2, "Hotel Cala Surna"], [12, "Librería Nébula"], [13, "Viveros Linde"]],
    } },
  activity: {
    program: "Actividad", purpose: "Ver qué ha hecho el equipo y qué han consultado o preparado sus agentes, sin correos ni mensajes privados",
    audit: "Registro", agents: "Qué ha hecho cada agente", context: "Lo que sabemos", requests: "Peticiones", tasks: "Tareas de Plane",
    register: { rol: "Cambios de puesto", ajuste: "Cambios de configuración", acceso: "Cambios de acceso", permiso: "Cambios de permisos",
      identidad: "Cambios de cuenta", invitacion: "Movimientos de invitaciones", adopted_resend: "Reenvíos de invitaciones", mfa: "Cambios de segundo factor",
      problema: "Informes de problemas eliminados", membresia: "Cambios en el equipo", agente: "Cambios de conexión de agentes",
      github: "Solicitudes de GitHub", aplicacion: "Cambios de aplicaciones" },
    wrote: "Escribió", confirmed: "Confirmó", asked: "Envió una petición", answered: "Contestó una petición", said: "Intervino en una petición",
    finished: "Tarea terminada", consulted: "Consultó", read: "Leyó textos", questions: "Leyó peticiones",
    prepared: "Preparó", changed: "Cambió lo preparado", approved: "Dio el visto bueno", unknown: "Alguien del equipo",
    taken: "Lo retiró su agente", again: "Falta otro visto bueno", off: "El programa no estaba activado para los agentes",
    result: { doing: "En curso", expired: "Caducó sin respuesta", withdrawn: "Dejó de ser válido", done: "Hecho", partly: "Hecho en parte", refused: "No se hizo", unknown: "Resultado desconocido" },
  },
  // Inicio, read by the agent of a person (agent-home.mjs). `became`: how it is called when it could not be read.
  // `leaves`: what it leaves there for its person alone (left-waiting.mjs).
  agentHome: { purpose: "Leer lo que me espera en Inicio y qué ha pasado con lo que me preparó", leaves: "Dejar en mi Inicio, solo para mí, lo que lee y espera mi respuesta", program: "Inicio", became: "qué ha pasado con lo que prepararon tus agentes" },
  // What is left of a letter that had the key of the mailbox inside.
  leftBlank: { subject: "Sin asunto", title: "Sin título", text: "Sin texto." },
  erasedLetter: { subject: "Asunto borrado", text: "Texto borrado." },
  notFound: "No encontrado",
  previewGone: "Esta vista previa se ha retirado. Pide un nuevo enlace a quien te la envió.",
  secondFactor: {
    message: 'Completa el segundo factor para entrar',
    page: (message, link) => `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${message}</title>
<style>body{font:16px/1.5 system-ui,sans-serif;margin:0;padding:3rem 1rem;color:#1f2430;background:#f6f7f9}main{max-width:32rem;margin:0 auto}h1{font-size:1.5rem;margin:0 0 .75rem}a{color:#0b57d0}p{margin:0 0 1rem}</style>
</head>
<body>
<main>
<h1>${message}</h1>
<p>Tu cuenta puede administrar los agentes. Para abrir este panel, vuelve a entrar y confirma tu segundo factor. Si aún no lo tienes, añádelo primero.</p>
<p><a href="${link}">Añadir el segundo factor</a></p>
<p><a href="/">Volver al inicio</a></p>
</main>
</body>
</html>
`,
  },
  writtenGuides: {
    mcp: {
      title: "Conectar el MCP de {marca}",
      text: "Claude y ChatGPT, paso a paso.",
    },
    mail: {
      title: "Conectar Correo para agentes",
      text: "Tu buzón en tu asistente, con tus reglas.",
    },
    clickup: {
      title: "Consultar datos de ClickUp",
      text: "Origen de datos.",
    },
    phone: {
      title: "Instala {marca} en tu móvil",
      text: "iPhone y Android, en un minuto.",
    },
    applications: {
      title: "Las fichas de cada aplicación",
      text: "Qué es, para qué sirve y cómo se entra.",
    },
  },
};
