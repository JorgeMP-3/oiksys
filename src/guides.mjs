// What Guías knows of its guides: the written ones ([icon, title, what it is for, address]), the videos its player reads
// (/guias/videos.json) and how a length is written.
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export const WRITTEN_GUIDES = [["webs", "Administrar Webs", "Permisos, decisiones, claves y conservación de versiones.", "/guias/webs/"], ["mcp", "Conectar el MCP de {marca}", "Claude y ChatGPT, paso a paso.", "/conectar/plane/"], ["correo", "Conectar Correo para agentes", "Tu buzón en tu asistente, con tus reglas.", "/conectar/correo/"], ["clickup", "Consultar datos de ClickUp", "Origen de datos.", "/conectar/clickup/"], ["movil", "Instala {marca} en tu móvil", "iPhone y Android, en un minuto.", "/guias/movil/"], ["plane", "Las fichas de cada aplicación", "Qué es, para qué sirve y cómo se entra.", "/aplicaciones/"]];

// Paths with no first slash: the player adds where it is served from.
export function videosManifest(guides) {
  return Object.fromEntries(guides.guides.filter((g) => g.video).map((g) => [g.id, { title: g.title, src: `guias/video/${g.video}.mp4`, poster: `guias/video/${g.video}.webp`, track: `guias/video/${g.video}.vtt`, chapters: g.chapters, ...(g.captions_burned === true ? { captions_burned: true } : {}) }]));
}

/**
 * The titles the search box of the frame finds (public/_frame/v1/search.js): every guide of the page, with a recording
 * or only with its steps in writing. The ID is the anchor of its card in Guías (`#v-<id>`).
 * @returns {Record<string, { title: string, video: boolean }>}
 */
export const guideTitles = (guides) => Object.fromEntries(guides.guides.map((guide) => [guide.id, { title: guide.title, video: Boolean(guide.video) }]));
