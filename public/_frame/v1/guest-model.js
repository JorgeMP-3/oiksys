// OikSys frame v1 · what the page of a guest shows, decided from the session alone (no DOM, so tests/ can run it).

import { connectHref, planeLinkOfSession } from "./plane-link.js";

/**
 * @param {object} session  the answer of GET /auth/session
 * @param {{ plane?: string, path?: string }} [o]  the installation's Plane ("" for none), and the address of the page
 * @returns {{ kind: "team" | "ready" | "finish" | "closed", connect: string | null, failed: boolean, projects: { name: string, href: string | null }[] }}
 *   `closed`: clients are switched off in Administración, so only the notice and the way out. `finish`: with clients
 *   off, who has never come through Plane and is nobody's client in Administración connects it, and Plane then says
 *   whether they are team or client. `ready`: their projects; `connect` when Plane is still not connected, and
 *   `failed` when the portal already tried it by itself.
 */
export function guestView(session, { plane = "", path = "/" } = {}) {
  const base = { connect: null, failed: false, projects: [] };
  if (!session?.user || !session.workspace?.slug) throw Object.assign(new Error("session_invalid"), { status: 502 });
  if (!session.user.is_guest) return { ...base, kind: "team" };
  const link = planeLinkOfSession(session)?.connect ?? null, connect = link && connectHref(link, path);
  if (session.client_access === false) return connect ? { ...base, kind: "finish", connect } : { ...base, kind: "closed" };
  const workspace = encodeURIComponent(session.workspace.slug);
  const projects = (Array.isArray(session.user.projects) ? session.user.projects : []).map((project) => ({
    name: String(project.name || project.identifier || ""),
    href: plane ? `${plane}/${workspace}/projects/${encodeURIComponent(project.id)}/issues/` : null }));
  return { ...base, kind: "ready", connect, failed: Boolean(connect) && session.plane_autolink_attempted === true, projects };
}
