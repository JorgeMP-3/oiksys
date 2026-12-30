// OikSys frame v1 · Mi perfil (/next/perfil/): how the person sees the application, what they can do in it and what is
// connected with their account. What it remembers is in profile-state.js, what each thing means in profile-rows.js, and
// profile-view.js draws it.
import { ask } from "./session.js";
import { band, data, read, send, session, startFrame } from "./work-frame.js";
import { namedSentence, readAdministrators } from "./admins-model.js";
import { createProfile } from "./profile-state.js";
import { addressOf, meantBy } from "./profile-rows.js";
import { createMyPhoto } from "./my-photo.js";
import { faceInFrame, photoView } from "./my-photo-view.js";
import { mountProfile } from "./profile-view.js";
import T from "./es-profile.js";

startFrame();
const place = document.querySelector("[data-ok-profile]"), about = JSON.parse(place.dataset.okProfile), source = document.querySelector("[data-ok-source]").content.firstElementChild;
const address = { search: () => location.search, push: (query) => history.pushState(null, "", location.pathname + query), replace: (query) => history.replaceState(null, "", location.pathname + query) };
// What follows the «#» in the addresses of before becomes part of this address.
const meant = meantBy(location.hash);
if (meant) address.replace(addressOf(location.search, meant));

const MENUS = ".ok-side .ok-menu:not(.is-foot), .ok-bar";
const inMenu = () => [...document.querySelectorAll(".ok-side .ok-menu:not(.is-foot) a > span")].map((one) => one.textContent);
/** The server writes the menu: when the person changes theirs, the one of this page is asked again and put in its place. */
async function menuChanged() {
  const text = await ask(location.pathname).then((response) => (response.ok ? response.text() : null), () => null);
  if (!text) return;
  const fresh = new DOMParser().parseFromString(text, "text/html").querySelectorAll(MENUS), now = document.querySelectorAll(MENUS);
  if (fresh.length !== now.length) return;
  now.forEach((one, i) => one.replaceChildren(...[...fresh[i].childNodes].map((node) => document.importNode(node, true))));
  view.draw();
}

const WORDS = { and: ", ", or: " o ", orBeforeO: " u ", more: " u otra persona que administra" };
let who = T.anyone;
const profile = createProfile({ read, send, session, address, about, ownName: T.menu.own, menuChanged });
const top = band({ onBack: () => profile.go(null) }), show = () => top.open(Boolean(profile.state().open));
profile.subscribe(show);
show();
addEventListener("popstate", profile.moved);
// Whoever comes back from saying yes in another tab finds their agent here, without asking for it.
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && profile.state().agents.kind === "ready") profile.readAgents(); });
addEventListener("hashchange", () => { const again = meantBy(location.hash); if (again) profile.go(again, { replace: true }); });
// Their photo, which the rest of the team sees beside what they do.
const person = data.person ?? { id: "", name: "" }, photo = createMyPhoto({ person, read, send, tell: () => view?.draw(), changed: (own) => faceInFrame(person, own) });
let view = null;
view = mountProfile(place, { me: photoView({ person, photo }), profile, about, data, who: () => who, inMenu, role: document.querySelector(".ok-who-name small")?.textContent ?? "", source });
// Who else administers, by name: until it is known, the sentence without names.
readAdministrators().then((names) => { const named = namedSentence("{who}", names.filter((name) => name !== data.person?.name), WORDS); if (named) { who = named; view.draw(); } });
photo.load();
await profile.start();
