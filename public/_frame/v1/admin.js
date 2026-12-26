// OikSys frame v1 · Administración (/equipo/): who comes in, with which role, and what each one can see and why. What it
// remembers is in admin-state.js, what it can change in admin-actions.js, and admin-view.js draws it.
import { data, drafts, read, send, session, band, half, startFrame, T } from "./work-frame.js";
import A from "./es-admin.js";
import { createAdmin } from "./admin-state.js";
import { mountAdmin } from "./admin-view.js";
import { better } from "./better.js";

startFrame();
const place = document.querySelector("[data-ok-admin]"), { user } = await session(), local = !data.plane;
const at = (query) => location.pathname + (query === "?" ? "" : query);
const address = { search: () => location.search, hash: () => location.hash, push: (query) => history.pushState(null, "", at(query)), replace: (query) => history.replaceState(null, "", at(query)) };
const clientsTitle = data.catalogue?.flatMap(group => group.items).find(item => item.id === "clients")?.label ?? T.titles.clients;
const admin = createAdmin({ read, send, address, kept: drafts, me: { id: user.id, owner: user.is_owner === true, role: user.role ?? null }, where: { local, clientsTitle, issuer: place.dataset.issuer, installed: place.dataset.installed.split(" "), company: place.dataset.company, pages: A.pageNames } });

const top = band({ onAction: () => admin.ask("invite", { name: "", email: "", role: "" }), onView: (view) => admin.go({ view, open: null }), onBack: () => admin.go({ view: admin.state().view, open: null }) });
const show = () => {
  const { kind, view, open, people, has } = admin.state(), one = kind === "ready" && open ? admin.one() : null, team = people.filter((person) => !person.guest && person.status !== "out").length;
  top.view(view, { people: kind === "ready" ? team : null });
  top.open(Boolean(open) && view !== "record");
  // Without the service that sends invitations there is nobody to invite from here.
  top.offer(["ready", "secondFactor"].includes(has.invites) && view === "people");
  const name = one && (one.name ?? A.settings[one.id]?.[0]);
  document.title = name ? `${name} · ${A.title} · OikSys` : `${A.title} · OikSys`;
};
admin.subscribe(show);
show();
addEventListener("popstate", admin.moved);
addEventListener("hashchange", admin.turned);
const asksNew = better("find") && new URLSearchParams(location.search).get("invitar") === "1";
if (asksNew) address.replace("?");
const started = admin.start();
mountAdmin(place, { admin, data });
// From the search box. Without the service that sends invitations there is nothing to open.
const invites = () => ["ready", "secondFactor"].includes(admin.state().has.invites);
Promise.resolve(started).then(() => half("invite", () => { const { form } = admin.state(); return form?.action === "invite" && [form.name, form.email].some((text) => text?.trim()) && { name: form.name, email: form.email, role: form.role }; }, (kept) => { if (invites()) admin.ask("invite", kept); }));
if (asksNew) Promise.resolve(started).then(() => { if (invites()) admin.ask("invite", { name: "", email: "", role: "" }); });
