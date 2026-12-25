// OikSys frame v1 · Plan: the campaigns of a month, client by client, with what each one lacks to go out, and the same
// month for each area. What is read and chosen is in plan-state.js, what it means in plan-model.js, and plan-view.js
// draws it. It writes nothing.
import { data, session, read, band, startFrame, PAGES } from "./work-frame.js";
import { AREAS, waiting } from "./plan-model.js";
import { createPlan } from "./plan-state.js";
import { mountPlan } from "./plan-view.js";
import { myClientsOf } from "./clients-model.js";
import { clientPageOf } from "./client-id.js";
import { connectHref } from "./plane-link.js";
import { planeLink } from "./work-model.js";
import t from "./es-plan.js";

startFrame();
const plan = createPlan({ read, address: { href: () => location.href, push: (to) => history.pushState(null, "", to), replace: (to) => history.replaceState(null, "", to) } });
const top = band({ onView: (view) => plan.go({ view, open: null }), onBack: () => plan.go({ open: null }) });
// The addresses of before had one page for the three areas: it opens the one of this person's role.
if (plan.state().view === "areas") {
  const { user } = await session().catch(() => ({}));
  plan.go({ view: AREAS.includes(user?.role) ? user.role : AREAS[0] }, { replace: true });
}
const show = () => {
  const state = plan.state(), { value, view, open, partial } = state, all = value?.current.length ?? null;
  top.count(all === null ? null : partial ? t.least(all) : all);
  top.view(view, value ? Object.fromEntries(AREAS.map((area) => [area, waiting(state, area)])) : {});
  top.open(Boolean(open));
  for (const link of document.querySelectorAll("[data-ok-view]")) link.href = plan.href({ view: link.dataset.okView, open: null });
};
plan.subscribe(show);
show();
addEventListener("popstate", plan.moved);
const draw = mountPlan(document.querySelector("[data-ok-plan]"), { plan,
  plane: (href) => planeLink(href, { plane: data.plane, workspace: data.workspace }), piecesHref: (data.blocks ?? []).find(({ id }) => id === "studio")?.href ?? null,
  connect: async () => ((await session()).plane_connectable === true ? connectHref("/auth/plane/connect") : null) });
plan.load();
// Which client each project of Plane is: only the links to their pages need it.
read("/api/bff/v1/my-clients").then((body) => {
  const clients = myClientsOf(body);
  draw({ clientHref: (project) => { const own = clients.filter((client) => client.plane === project); return own.length === 1 ? clientPageOf(own[0].id, PAGES.clients) : null; } });
}, () => {});
