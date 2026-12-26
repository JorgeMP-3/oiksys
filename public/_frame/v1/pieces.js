// OikSys frame v1 · Piezas (/next/estudio/): in which step each piece is, and approving the ones that wait. It reads GET
// /api/sections/studio and, for who may read Paid Media, the approved ones of GET /api/sections/paid. What it remembers is
// in pieces-state.js and pieces-view.js draws it. Each part has its own permission: the page opens with any of them.
import { data, session, read, csrf, drafts, band, returned, startFrame } from "./work-frame.js";
import { createPieces } from "./pieces-state.js";
import { groupsOf, performanceRows } from "./pieces-model.js";
import { mountPieces } from "./pieces-view.js";
import { planeLink } from "./work-model.js";
import { sender } from "./work-actions.js";
import { connectHref, planeLinkNeeded, planeProjectCount } from "./plane-link.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { better } from "./better.js";
import P from "./es-pieces.js";

startFrame();
const has = (id) => (data.catalogue ?? []).some((group) => group.items.some((item) => (item.reads ?? [item.id]).includes(id))), unlinked = (data.notes ?? []).includes("connect_plane");
const sees = { studio: has("studio"), paid: has("paid"), approves: (data.can ?? []).includes("approve") };
const link = (href) => planeLink(href, { plane: data.plane, workspace: data.workspace });
// Plane checks each piece of an approval, one by one: it may take longer than any other write.
const send = sender(csrf, { timeout: 65_000 });
const section = (id, versions) => async (query, { timeout = 65_000 } = {}) => {
  if (unlinked) throw Object.assign(new Error("plane_link_required"), { status: 409, code: "plane_link_required" });
  const value = await read(`/api/sections/${id}${query ? "?" + query : ""}`, { timeout });
  if (!versions.includes(value?.schema_version)) throw new Error("invalid_response");
  return value;
};
let projects = null, connect = null, alone = false, who = null, asked = false;
const at = (query) => location.pathname + query;
const address = { search: () => location.search, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
const pieces = createPieces({ me: data.person?.id?.toLowerCase(), sees, send, address, drafts, reads: { studio: section("studio", ["nexo-estudio.v1", "nexo-estudio.v2"]), paid: section("paid", ["nexo-paid.v1"]) },
  group: (lists, today) => groupsOf(lists, { today, link, projects: projects ?? [], words: P, approves: sees.approves, longest: better("first") }) });

const top = band({ onView: (view) => pieces.go({ view, step: "", sheet: false }), onAction: () => pieces.go({ sheet: true }), onBack: () => pieces.go(pieces.state().open ? { open: null } : { sheet: false }) });
// Who only picks up what is approved has one list, and no views to choose.
if (!sees.studio) document.querySelector(".ok-views")?.remove();
const show = () => {
  const { view, step, sheet, open, flow } = pieces.state(), groups = pieces.groups(), exact = flow.kind === "ready" && groups.every((group) => group.count?.bound === "exact"), row = open && pieces.find(open);
  top.view(view, { flow: exact ? groups.reduce((sum, group) => sum + group.rows.length, 0) : "" });
  if (!sees.studio) top.count(exact ? groups[0]?.rows.length : null);
  // Only where the ones it approves are seen: beside another step it would open pieces that are not in front.
  top.offer(view === "flow" && ["", "review"].includes(step) && !sheet && pieces.approvable().length > 1);
  top.open(view === "flow" && Boolean(open || sheet));
  document.title = `${row ? `${row.title} · ` : ""}${P.title} · OikSys`;
};
pieces.subscribe(show);
const draw = mountPieces(document.querySelector("[data-ok-pieces]"), { pieces, sees, link, projects: () => projects, alone: () => alone,
  // Where to link the account: what the server says in its answer, or the session. Only an address of this site.
  connect: (own) => { const way = planeLinkNeeded({ status: 409, code: "plane_link_required", connect: own })?.connect ?? connect; return way && connectHref(way); },
  who: () => { if (!asked) { asked = true; readAdministrators().then((names) => { who = namedSentence("{who}", names.filter((name) => name !== data.person?.name), P.admins); if (who) draw(); }); } return who ?? P.whoRuns; } });
addEventListener("popstate", pieces.moved);
returned(pieces.fresh);
pieces.start();
show();
// The names of the clients to choose from, and whether the account can be connected here, are in the session.
session().then((own) => { projects = own.user?.projects ?? []; alone = planeProjectCount(own) === 0; connect = own.plane_connectable === true ? "/auth/plane/connect" : null; pieces.renamed(); }, () => {});
