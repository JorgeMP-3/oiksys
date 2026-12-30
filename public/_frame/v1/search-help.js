// OikSys frame v1 · the answers of Ayuda, for the search of any page. Ayuda is written by the server for each person, with the
// answers and the guides of their company: it is read once, when somebody searches, and its own rules say which ones are for them
// (help-model.js). No DOM here but the reading of that page.
import { guidesFor, hasOf, having } from "./help-model.js";
import { ask } from "./session.js";
import { fold } from "./search-model.js";
import W from "./es-work.js";
import H from "./es-help.js";

// The rest is in Ayuda, that has its own search.
const FEW = 3;
/** What the page of Ayuda says of this company, or null when it is not that page. */
export function aboutIn(html, parse = (text) => new DOMParser().parseFromString(text, "text/html")) {
  const place = parse(html).querySelector("[data-ok-help]");
  return place ? { ...JSON.parse(place.dataset.okHelp), kit: place.dataset.okKit ?? null } : null;
}
/** The answers for this person, in the order of Ayuda: { id, title, about, also }. `session`: what only the session says, as in help.js; null when it could not be read. */
export function answersOf(about, data, session) {
  const items = (data.catalogue ?? []).flatMap((group) => group.items), clients = items.find((item) => item.id === "clients")?.label ?? "", { capabilities: can } = session ?? {};
  const names = { who: H.problems.anyone, own: data.can?.includes("own_permissions") === true, clients, all: W.frame.all, me: H.me.name, mine: W.home.views.mine, arrived: W.home.views.arrived };
  const own = session ? { views: session.views === true, keys: about.tokens && can?.personal_tokens === true, invitations: can?.invitations === true, noInvitations: can?.invitations !== true } : {};
  const known = { ...about, ...own, wide: true };
  return guidesFor(known, hasOf(data, known), names).flatMap((group) => group.items);
}
/** The ones a text names: by their title, their line or the other words they have, never by a step. A title goes first. */
export function answersFor(answers, text) {
  const found = having(answers, text, ({ title, about, also }) => [title, about, also].join(" ")), named = new Set(having(found, text, ({ title }) => title));
  return [...found.filter((one) => named.has(one)), ...found.filter((one) => !named.has(one))].slice(0, FEW);
}
/**
 * @param {{ data: object, session: () => Promise<object>, page: string, changed: () => unknown, get?: typeof ask }} o  page: the address of Ayuda; changed: it has answered
 * @returns {{ find: (text: string) => { found: object[], pending: boolean, failed: boolean } }}
 */
export function createHelp({ data, session, page, changed, get = ask, parse }) {
  let answers = null, failed = false;
  const written = get(page, { signal: AbortSignal.timeout(10_000) }).then((response) => { if (!response.ok) throw new Error("http_" + response.status); return response.text(); });
  Promise.all([written, session().catch(() => null)]).then(([html, own]) => {
    answers = answersOf(aboutIn(html, parse), data, own);
  }).catch(() => { failed = true; }).then(changed);
  return { find: (text) => ({ found: answers && fold(text).trim() ? answersFor(answers, text) : [], pending: !answers && !failed, failed }) };
}
