// The parallel entry of the new frame (#946): which built file answers /next/, or that nothing does.
// Pure, so the hook in src/server.mjs stays one call. With the flag off, /next/ does not exist.
import PAGES, { TRAY_ALL_QUERY } from "../public/_frame/v1/pages.js";
import { CANONICAL_PATHS, ALIASES } from "./frame-pages.mjs";

export const FRAME_ROOT = "/next/";
// The pages already built inside the new frame, besides Inicio: the same list the menu reads (pages.js).
// Pages that exist only in the new frame: no entry of the menu and no page of today, so they are not in pages.js
// (nor in the table of the switch). The written guide «La interfaz nueva» (src/render-frame-guide.mjs).
export const INTERFACE_GUIDE = "/next/guias/interfaz/";
// The written guide «Tu primer día» (src/render-frame-first-day.mjs), the same kind of page.
export const FIRST_DAY_GUIDE = "/next/guias/primer-dia/";
const PORTED = new Set([...Object.values(PAGES).filter((address) => address !== FRAME_ROOT), INTERFACE_GUIDE, FIRST_DAY_GUIDE]);

/**
 * @param {string} clean  normalised request path
 * @param {{ enabled: boolean, live: boolean, search?: string }} state  the flag, session state and request query
 * @returns {null | { status: 404 } | { location: string } | { file: string, session: boolean }}
 *   null: not a frame path, the server goes on as before.
 */
export function frameRoute(clean, { enabled, live, search = "" }) {
  if (clean !== "/next" && !clean.startsWith("/next/")) return null;
  if (!enabled) return { status: 404 };
  if (clean === "/next") return { location: FRAME_ROOT };
  // A ported page needs a session: without one the entry page comes first and brings the person back.
  const slashless = PORTED.has(clean + "/");
  const page = slashless ? clean + "/" : clean.endsWith("/index.html") ? clean.slice(0, -"index.html".length) : clean;
  if (PORTED.has(page)) {
    const next = page === PAGES.tray && new URLSearchParams(search).get("ver") === "todo" ? page + TRAY_ALL_QUERY : page;
    if (slashless) return { location: next };
    return live ? { file: page + "index.html", session: true } : { location: FRAME_ROOT + "?" + new URLSearchParams({ next }) };
  }
  if (clean !== FRAME_ROOT && clean !== "/next/index.html") return { status: 404 };
  // Without a session the same address is the entry page; with one, the frame, after the usual session checks.
  return live ? { file: "/next/index.html", session: true } : { file: "/next/entrada/index.html", session: false };
}

/**
 * The switch (#952): with the frame by default, a canonical address of today's shell that has a page in the new
 * frame leads to it, and so do the few aliases of the same table file (/shell/, /bienvenida/, /movil/). Only those paths
 * (with or without index.html or the final slash); never /next/.
 * @param {string} clean  the request path exactly as written (the caller refuses one that decoding or normalising changes)
 * @param {{ enabled: boolean, search?: string }} state  both settings on, and the query string to keep
 * @returns {null | string}  the Location of the 302, or null: the server goes on as before.
 */
export function frameDefaultLocation(clean, { enabled, search = "" }) {
  if (!enabled) return null;
  const path = clean.endsWith("/index.html") ? clean.slice(0, -"index.html".length) : clean;
  for (const table of [CANONICAL_PATHS, ALIASES]) {
    const at = [path, path + "/"].find(candidate => Object.hasOwn(table, candidate));
    if (at !== undefined) return PAGES[table[at]] + search;
  }
  return null;
}
