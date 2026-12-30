// Which built file answers an address under /next/, and where a usual address leads. Pure: the server decides nothing
// about the pages on its own.
import PAGES, { RETIRED } from "../public/_frame/v1/pages.js";
import { CANONICAL_PATHS, ALIASES } from "./frame-pages.mjs";

export const FRAME_ROOT = "/next/";
// The written guides «La interfaz nueva» (src/render-frame-guide.mjs) and «Tu primer día» (src/render-frame-first-day.mjs):
// no entry of the menu and no usual address, so they are not in pages.js.
export const INTERFACE_GUIDE = "/next/guias/interfaz/";
export const FIRST_DAY_GUIDE = "/next/guias/primer-dia/";
// Two pages that are now views of Ayuda (src/render-help.mjs). Their address leads there with its query, and the browser
// keeps what follows the «#».
const IN_HELP = { [PAGES.noticias]: "novedades", [PAGES.incidencias]: "problemas" };
const retired = new Set(Object.values(RETIRED));
const BUILT = new Set([...Object.values(PAGES).filter((address) => address !== FRAME_ROOT), INTERFACE_GUIDE, FIRST_DAY_GUIDE]);

/**
 * @param {string} clean  normalised request path
 * @param {{ live: boolean, search?: string }} state  whether there is a session, and the query of the request
 * @returns {null | { status: 404 } | { location: string } | { file: string, session: boolean }}
 *   null: not an address under /next/.
 */
export function frameRoute(clean, { live, search = "" }) {
  if (clean !== "/next" && !clean.startsWith("/next/")) return null;
  if (clean === "/next") return { location: FRAME_ROOT };
  // A page needs a session: without one the entry page comes first and brings the person back.
  const slashless = BUILT.has(clean + "/") || retired.has(clean + "/");
  const page = slashless ? clean + "/" : clean.endsWith("/index.html") ? clean.slice(0, -"index.html".length) : clean;
  if (retired.has(page)) return { location: page === RETIRED["guia-webs"] ? PAGES.guias : FRAME_ROOT };
  if (BUILT.has(page)) {
    if (live && Object.hasOwn(IN_HELP, page)) {
      const query = new URLSearchParams(search);
      query.set("ver", IN_HELP[page]);
      return { location: `${PAGES.guias}?${query}` };
    }
    if (slashless) return { location: page };
    return live ? { file: page + "index.html", session: true } : { location: FRAME_ROOT + "?" + new URLSearchParams({ next: page }) };
  }
  if (clean !== FRAME_ROOT && clean !== "/next/index.html") return { status: 404 };
  // Without a session the same address is the entry page; with one, Inicio, after the usual session checks.
  return live ? { file: "/next/index.html", session: true } : { file: "/next/entrada/index.html", session: false };
}

/**
 * The page a usual address leads to, or one of the few that no page has any more (src/frame-pages.mjs): only those
 * paths, with or without index.html or the final slash; never /next/.
 * @param {string} written  the request path exactly as written (the caller refuses one that decoding or normalising changes)
 * @param {string} [search]  the query string, kept
 * @returns {null | string}  the Location of the 302, or null
 */
export function usualLocation(written, search = "") {
  const path = written.endsWith("/index.html") ? written.slice(0, -"index.html".length) : written;
  if (/^\/(?:apps\/)?webs\/?$/.test(path)) return FRAME_ROOT;
  if (/^\/guias\/webs\/?$/.test(path)) return PAGES.guias;
  for (const table of [CANONICAL_PATHS, ALIASES]) {
    const at = [path, path + "/"].find((candidate) => Object.hasOwn(table, candidate));
    if (at !== undefined) return PAGES[table[at]] + search;
  }
  return null;
}
