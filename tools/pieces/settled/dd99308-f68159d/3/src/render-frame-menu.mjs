// The phrases of the menu that both written guides share.
import T from "../public/_frame/v1/es.js";
import W from "../public/_frame/v1/es-work.js";
import H from "../public/_frame/v1/es-help.js";
import { VIEWS } from "../public/_frame/v1/help-model.js";
import { FOOT, sectionName } from "../public/_frame/v1/menu-model.js";
import PAGES from "../public/_frame/v1/pages.js";

const list = names => new Intl.ListFormat("es", { type: "conjunction" }).format(names);

// Ayuda has what was in five pages: in one of its views, in one of its groups or in one of its answers.
const PART = { aplicaciones: { tipo: "aplicaciones" }, conexiones: { abrir: "conexiones" }, noticias: { ver: VIEWS.news }, incidencias: { ver: VIEWS.problems } }, NAME = { guias: H.views.guides, noticias: H.views.news, incidencias: H.views.problems };
/** Where in Ayuda what one of those pages had is, and its name there. */
export const inHelp = (id) => ({ label: NAME[id] ?? T.frame.help[id], href: PART[id] ? `${PAGES.guias}?${new URLSearchParams(PART[id])}` : PAGES[id] });
export const PROBLEMS = `${W.frame.help}, en «${H.views.problems}»`;

/** What the guides call the parts of the menu, by the names the menu itself shows. */
export function guideMenu(matrix) {
  const sections = matrix.sections.filter(s => s.status !== "soon"), name = s => sectionName(matrix, s), label = Object.fromEntries(sections.map(s => [s.id, name(s)]));
  // Administración is a page of this frame.
  const modules = sections.filter(s => s.status === "module" && s.id !== "administration")
    .sort((a, b) => Number(FOOT.includes(a.id)) - Number(FOOT.includes(b.id)) || name(a).localeCompare(name(b), "es"))
    .map(name);
  return { home: label.home, tray: T.frame.entries.tray, clients: T.frame.entries.clients, all: W.frame.all, allShort: W.frame.allShort, help: W.frame.help,
    mine: W.home.views.mine, arrived: W.home.views.arrived, later: W.home.views.later, back: W.actions.back, profile: W.frame.profile, logout: W.frame.logout,
    ...T.menuGuide(list(modules), modules.length, label.administration) };
}
