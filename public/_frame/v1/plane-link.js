// OikSys frame v1 · a person of the team whose account has no Plane link yet (docs/contracts/oiksys-frame-v1.md,
// «Without a Plane link»). Every read of /api/sections/* then answers 409 { error: { code: "plane_link_required"
// [, connect] } }: not a failure to retry, but something the person (or who administers) does once. The blocks that
// read Plane say so instead of «no responde».
import T from "./es.js";
import { el } from "./dom.js";
import { nameAdministrators } from "./admins-model.js";

/**
 * null when `error` is not that answer; else what can be done: `connect` is the address of this site where the
 * person links the account themselves, or null when only who administers can (the BFF sends none, or sends
 * something that is not a path of this site).
 * @param {{ status?: number, code?: string, connect?: unknown } | null | undefined} error  a failure of `read`
 */
export function planeLinkNeeded(error) {
  if (error?.status !== 409 || error.code !== "plane_link_required") return null;
  return { connect: typeof error.connect === "string" && /^\/(?![/\\])/.test(error.connect) ? error.connect : null };
}

/**
 * The same, from the session alone, for a page that cannot ask before the person chooses a project (Resultados): a
 * session without Plane has no projects to choose. /auth/session says whether Plane is connected and whether this
 * person can connect it themselves.
 */
export function planeLinkOfSession(session) {
  return session?.installed?.plane !== false && session?.plane_connected === false ? { connect: session.plane_connectable === true ? "/auth/plane/connect" : null } : null;
}

// The session can stay connected while /nexo/me is unavailable. The BFF then sends a null Plane role and no projects.
// A native workspace role confirms the project list came from Plane, even when the list is empty.
export function planeProjectCount(session) {
  const user = session?.user;
  return session?.plane_connected === true && [5, 10, 15, 20].includes(user?.plane_role) && Array.isArray(user.projects)
    ? user.projects.length : null;
}

// The connection comes back to the page the person was on, when the BFF would accept that address (its safeNext).
export const connectHref = (connect, path = location.pathname) =>
  (!connect.includes("?") && path.length <= 200 && /^\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\/?$/.test(path) ? `${connect}?next=${encodeURIComponent(path)}` : connect);

/**
 * The whole state, for the main block of a page: what is missing and the way to fix it. Never a «Reintentar».
 * Without `connect` it says who to ask: today's sentence first, then the names of who administers, read only now
 * («Who administers»); with no names, today's sentence stays.
 */
export function planeLinkState(need, ask) {
  const t = T.planeLink, text = el("p", { text: need.connect ? t.self : t.ask });
  if (!need.connect) nameAdministrators(text, t.askNamed, T.admins, ask);
  return el("div", { class: "ok-state", role: "status" }, el("b", { text: t.title }), text,
    need.connect && el("a", { class: "ok-btn is-primary", href: connectHref(need.connect), text: t.connect }));
}

/**
 * One line, for a block beside the main one, with no link: every read of Plane needs the same link, so the main
 * block of the page always has the whole state and its button. `need` is kept for the callers.
 */
export function planeLinkLine(need, said = true) {
  // Several cards may show it at once: only one of them announces it (`said`).
  return el("p", { class: "ok-meta", role: said ? "status" : null, text: T.planeLink.line });
}
