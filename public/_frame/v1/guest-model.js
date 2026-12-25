// OikSys frame v1 · what the page of a guest shows, decided from the session alone (no DOM, so tests/ can run it).

import { connectHref, planeLinkOfSession } from "./plane-link.js";

/**
 * It opens only on the exact values of the contract. A session that says it is not one ended (401), and one that does
 * not say who the person is, whether clients may enter or which projects they have could not be read (502): the page
 * then shows no project and offers to try again. What cannot be read is a no.
 * @param {object} session  the answer of GET /auth/session
 * @param {{ plane?: string, path?: string }} [o]  the installation's Plane ("" for none), and the address of the page
 * @returns {{ kind: "team" | "ready" | "finish" | "closed" | "alone" | "pending" | "aloneClosed", connect: string | null, failed: boolean, projects: { name: string, href: string | null }[] }}
 *   `closed`: clients are switched off in Administración, so only the notice and the way out. `finish`: with clients
 *   off, who has never come through Plane and is nobody's client in Administración connects it, and Plane then says
 *   whether they are team or client. `ready`: their projects; `connect` when Plane is still not connected, and
 *   `failed` when the portal already tried it by itself. In a company without Plane (`installed.plane: false`) there is
 *   nothing to connect and no project to read: `alone` says whose account it is, `pending`, that nobody has confirmed it yet (`member_type: null`), and
 *   `aloneClosed`, that it is closed.
 */
export function guestView(session, { plane = "", path = "/" } = {}) {
  const base = { connect: null, failed: false, projects: [] }, alone = session?.installed?.plane === false;
  if (session?.authenticated === false) throw Object.assign(new Error("session_ended"), { status: 401 });
  if (session?.authenticated !== true || typeof session.user?.is_guest !== "boolean" || (!alone && !session.workspace?.slug)) throw Object.assign(new Error("session_invalid"), { status: 502 });
  if (!session.user.is_guest) return { ...base, kind: "team" };
  if (typeof session.client_access !== "boolean" || !Array.isArray(session.user.projects)) throw Object.assign(new Error("access_unknown"), { status: 502 });
  if (alone) return { ...base, kind: session.member_type === null ? "pending" : session.client_access ? "alone" : "aloneClosed" };
  const link = planeLinkOfSession(session)?.connect ?? null, connect = link && connectHref(link, path);
  if (!session.client_access) return connect ? { ...base, kind: "finish", connect } : { ...base, kind: "closed" };
  const workspace = encodeURIComponent(session.workspace.slug);
  const projects = session.user.projects.map((project) => ({
    name: String(project.name || project.identifier || ""),
    href: plane ? `${plane}/${workspace}/projects/${encodeURIComponent(project.id)}/issues/` : null }));
  return { ...base, kind: "ready", connect, failed: Boolean(connect) && session.plane_autolink_attempted === true, projects };
}
