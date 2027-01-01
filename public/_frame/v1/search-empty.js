// When every source has answered and nothing was found. These are places for a question, outside the list of results.
// Look up the directory anew: the one read on opening the search may already be out of date.
import ES from "./es.js";
import PAGES from "./pages.js";
import { el } from "./dom.js";
import { logoOf } from "./office-logo.js";
import { placesOf } from "./search-model.js";
import { lookOf } from "./search-look.js";
import { namedSentence, readAdministrators } from "./admins-model.js";

const t = ES.search.noMatch;

/** Only the applications that the search asks, and the sources that answered. */
function where({ catalogue, sources }, places, complete, known) {
  const office = places.some((one) => one.office), count = places.filter((one) => !one.office).length;
  const apps = catalogue?.find(({ id }) => id === "applications")?.items ?? [];
  const searched = (id) => apps.some((app) => app.id === id && app.search) || sources?.includes("app:" + id);
  return t.where({ office, count, complete, known, apps: apps.length > 0, pieces: searched("campaigns"), visits: searched("appointments") });
}

function choices(work, words, places, writes) {
  const office = places.some((one) => one.office), clients = places.some((one) => !one.office);
  const title = el("p");
  const heading = (lead) => { title.textContent = [lead, clients && (office ? t.choose : t.which)].filter(Boolean).join(" "); };
  heading(t.ask);
  writes.then((may) => { if (may) heading(t.write); });
  const grid = el("div", { class: "ok-search-places" }), status = el("p", { role: "status" });
  const prompt = el("div", { class: "ok-search-ask" }, title, grid, status);
  let opening = false;
  for (const one of places) {
    const name = one.office ? ES.search.said.office : one.name;
    const label = el("span", { text: name }, one.ref && el("small", { text: one.ref }), one.office && el("small", { text: t.example }));
    const look = one.office && !logoOf({ name: one.name, logo: one.look.client.logo }) ? { icon: "home" } : one.look;
    const button = el("button", { type: "button", class: one.office ? "is-office" : null }, lookOf(look), label);
    button.addEventListener("click", async () => {
      if (opening) return;
      opening = true;
      status.textContent = "";
      try {
        const { question } = await import("./search-question.js");
        if (!button.isConnected) return;
        const place = el("div", { class: "ok-search-question" });
        const back = (kind) => {
          if (!place.isConnected) return;
          place.replaceWith(prompt);
          if (!kind) return button.focus();
          const sent = el("a", { href: one.url, text: (kind === "answered" ? t.answered : t.sent) + " · " + one.name });
          status.replaceChildren(sent);
          sent.focus();
        };
        prompt.replaceWith(place);
        try { question(place, work, { ...one, look }, words, writes, back); }
        catch (error) { back(); throw error; }
      } catch { status.textContent = t.down; }
      finally { opening = false; }
    });
    grid.append(button);
  }
  return prompt;
}

/** Nothing that was on its way for a previous search goes under the new one. */
export function noMatch(work, list, words, known) {
  const admin = el("div", { class: "ok-search-admin" });
  const title = el("b", { role: "status" });
  const box = el("div", { class: "ok-search-empty" }, title, admin);
  list.before(box);
  title.textContent = t.title(words);
  const { read, data } = work;
  async function directory() {
    const body = await read("/api/bff/v1/my-clients");
    if (!box.isConnected) return;
    const places = placesOf(body, PAGES.clients);
    if (!places) throw new Error("search_directory");
    const office = places.find((one) => one.office);
    const complete = body.plane_membership_known === true || (await work.session().catch(() => null))?.installed?.plane === false;
    if (!box.isConnected) return;
    admin.before(el("p", { text: where(data, places, complete, known) }));
    if (!places.length) return;
    const writes = office ? read(`/api/bff/v1/clients/${office.id}/context`).then((context) =>
      context?.schema_version === "oiksys.context.v1" && context.client?.id === office.id && context.may_write === true).catch(() => false) : Promise.resolve(false);
    admin.before(choices(work, words, places, writes));
  }
  function load() {
    directory().catch(() => {
      if (!box.isConnected) return;
      const retry = el("button", { type: "button", text: t.retry });
      const problem = el("p", { text: t.directory }, retry);
      retry.addEventListener("click", () => { problem.remove(); load(); });
      admin.before(problem);
    });
  }
  load();
  readAdministrators().then((people) => {
    const names = people.filter((name) => name !== data.person?.name);
    const text = namedSentence(t.missing, names, ES.admins);
    if (text && box.isConnected) admin.append(...(names.length === 1 ? [lookOf({ person: { name: names[0] } })] : []), el("span", { text }));
  });
  return box;
}
