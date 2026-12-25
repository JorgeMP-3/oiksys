// What Guías knows of its guides: the written ones ([icon, title, what it is for, address]), the videos its player reads
// (/guias/videos.json) and how a length is written.
import T from "./es.mjs";
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
export const WRITTEN_GUIDES = [["webs", T.writtenGuides.webs.title, T.writtenGuides.webs.text, "/guias/webs/"], ["mcp", T.writtenGuides.mcp.title, T.writtenGuides.mcp.text, "/conectar/plane/"], ["correo", T.writtenGuides.mail.title, T.writtenGuides.mail.text, "/conectar/correo/"], ["clickup", T.writtenGuides.clickup.title, T.writtenGuides.clickup.text, "/conectar/clickup/"], ["movil", T.writtenGuides.phone.title, T.writtenGuides.phone.text, "/guias/movil/"], ["plane", T.writtenGuides.applications.title, T.writtenGuides.applications.text, "/aplicaciones/"]];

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
