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
    organisation: "Mi organización",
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
  notFound: "No encontrado",
  // In the answer to an upload to Webs with its key: whoever reads it is looking at why their publication failed.
  webs: {
    token_waits_for_plane: "La clave es la correcta, pero el portal todavía no sabe por Plane si quien la generó puede publicar. Esa persona tiene que entrar en el portal y pulsar «Conectar con Plane»: entrar sin conectarlo no basta. Después vale la misma clave. Si no puede, alguien con permiso para publicar genera otra en Webs, en «Clave de publicación», y se cambia donde se publica.",
    token_without_permission: "La clave es la correcta, pero quien la generó ya no puede publicar en esta web. Alguien con permiso para publicar tiene que generar otra en Webs, en «Clave de publicación», y hay que cambiarla donde se publica.",
  },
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
    webs: {
      title: "Administrar Webs",
      text: "Permisos, decisiones, claves y conservación de versiones.",
    },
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
