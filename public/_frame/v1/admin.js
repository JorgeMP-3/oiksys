// OikSys frame v1 · Administración (/equipo/): who comes in, with which role, and what each one can see and why. What it
// remembers is in admin-state.js, what it can change in admin-actions.js, and admin-view.js draws it.
import { data, drafts, read, send, session, band, startFrame, T } from "./work-frame.js";
import A from "./es-admin.js";
import { homeOf } from "./admin-model.js";
import { createAdmin } from "./admin-state.js";
import { createLooks } from "./agent-record-looks.js";
import { createCompany } from "./company-state.js";
import { mountAdmin } from "./admin-view.js";
import { isStacked, onNarrow } from "./work-controls.js";

startFrame();
const place = document.querySelector("[data-ok-admin]"), { user, capabilities, handed_in: tools } = await session(), local = !data.plane;
const at = (query) => location.pathname + (query === "?" ? "" : query);
const address = { search: () => location.search, hash: () => location.hash, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
const clientsTitle = data.catalogue?.flatMap(group => group.items).find(item => item.id === "clients")?.label ?? T.titles.clients;
/** To the page of GitHub where the application is created, with the form that asks for it: it takes no other way. */
function leave(action, manifest) {
  const form = Object.assign(document.createElement("form"), { method: "post", action, hidden: true });
  form.append(Object.assign(document.createElement("input"), { type: "hidden", name: "manifest", value: manifest }));
  document.body.append(form);
  form.submit();
}
const admin = createAdmin({ read, send, address, kept: drafts, me: { id: user.id, owner: user.is_owner === true, role: user.role ?? null }, where: { local, clientsTitle, issuer: place.dataset.issuer, installed: place.dataset.installed.split(" "), agents: capabilities?.agents === true, tools: tools === true, leave } });

const top = band({ onAction: () => admin.ask("invite", { name: "", email: "", role: "" }), onView: (view) => admin.go({ view, open: null }), onBack: () => admin.go({ view: admin.state().view, open: null }) });
const show = () => {
  const { kind, view, open, has } = admin.state(), one = kind === "ready" && open ? admin.one() : null;
  top.view(view === "settings" ? homeOf(open) : view);
  top.open(Boolean(open) && (view === "people" || view === "company"));
  // Without the service that sends invitations there is nobody to invite from here. On a computer it is at the foot of the list.
  top.offer(isStacked() && ["ready", "secondFactor"].includes(has.invites) && view === "people");
  const name = one && (one.name ?? A.settings[one.id]?.[0]);
  document.title = name ? `${name} · ${A.title} · OikSys` : `${A.title} · OikSys`;
};
admin.subscribe(show);
onNarrow(show);
show();
addEventListener("popstate", admin.moved);
addEventListener("hashchange", admin.turned);
addEventListener("pageshow", (event) => { if (event.persisted) admin.github.back(); });
admin.start();
mountAdmin(place, { admin, company: createCompany({ read, send, kept: drafts, saved: () => location.reload() }), data, looksOf: (redraw) => createLooks({ read, redraw }) });
