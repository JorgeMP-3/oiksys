// OikSys frame v1 · Mi perfil (/next/perfil/): how the person sees the application, what they can do in it and what is
// connected with their account. What it remembers is in profile-state.js, what each thing means in profile-rows.js, and
// profile-view.js draws it.
import pages from "./pages.js";
import { band, data, read, send, session, startFrame } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { createLooks } from "./agent-record-looks.js";
import { createProfile } from "./profile-state.js";
import { addressOf, meantBy } from "./profile-rows.js";
import { mountProfile } from "./profile-view.js";
import T from "./es-profile.js";

startFrame();
const place = document.querySelector("[data-ok-profile]"), about = JSON.parse(place.dataset.okProfile), source = document.querySelector("[data-ok-source]").content.firstElementChild;
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before becomes part of this address.
const meant = meantBy(location.hash);
if (meant) address.replace(addressOf(location.search, meant));

// The foot of a phone is shared. Its former bookmarks take people to all the applications they can open.
if (new URLSearchParams(location.search).get("ver") === "menu") location.replace(pages.all);

const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
let who = T.anyone, contact = null;
const profile = createProfile({ read, send, session, address, about, data });
const top = band({ onBack: () => profile.go(null) }), show = () => top.open(Boolean(profile.state().open && profile.state().open !== "agente"));
profile.subscribe(show);
show();
addEventListener("popstate", profile.moved);
// Whoever comes back from saying yes in another tab finds their agent here, without asking for it.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && profile.state().agents.kind === "ready") profile.readAgents(); });
addEventListener("hashchange", () => { const again = meantBy(location.hash); if (again === "menu") location.replace(pages.all); else if (again) profile.go(again, { replace: true }); });
const view = mountProfile(place, { profile, about, data, who: () => who, contact: () => contact, role: data.role ?? "", source, looksOf: (redraw) => createLooks({ read, redraw }) });
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => {
  const others = names.filter(name => name !== data.person?.name), named = namedSentence("{who}", others, WORDS);
  if (!named) return;
  who = named;
  if (others.length === 1) contact = { name: others[0] };
  view.draw();
});
await profile.start();
