// The same question as on the client page. Its draft, recipient, id and submit checks all belong to createAsking.
import { html, nothing, render } from "./lib/lit-html.js";
import { createAsking } from "./requests.js";
import { createPeople } from "./people.js";
import { facesOf, namesOf, questionForm } from "./requests-view.js";
import { button, linkButton } from "./work-controls.js";
import { lookOf } from "./search-look.js";
import Q from "./es-requests.js";
import C from "./es-client.js";
import ES from "./es.js";

export function question(place, { read, send, drafts }, one, words, writes, back) {
  const { id, name, office, url, ref, look } = one, t = ES.search.noMatch;
  const asking = createAsking({ read, send, drafts, done: back });
  const title = office ? t.team : t.about(name), picture = lookOf(look);
  const close = () => { if (!asking.form()?.busy) { asking.close(); back(); } };
  let write = false;
  const people = createPeople({ read });
  const portrait = (person) => {
    const { name, photo } = people.of(person);
    return lookOf({ person: { name, photo: photo?.src } });
  };
  const actions = (send, busy, none) => html`<div class="ok-search-actions">${none ? nothing : send}
    ${write && !busy ? linkButton({ label: C.office.write, href: url + "#q=" + encodeURIComponent(words), variant: none ? "primary" : undefined }) : nothing}
    ${button({ label: t.back, variant: "quiet", disabled: busy, click: close })}</div>`;
  const fields = questionForm(asking, Q.ask, { actions, portrait });
  const draw = () => {
    const form = asking.form();
    if (!place.isConnected || !form) return;
    const { areas, area } = form, [only] = areas.list;
    const single = areas.list.length === 1 && area, hint = office ? t.stays : t.readers;
    const recipient = single ? html`<strong>${t.only(namesOf(only.people ?? [], only.name))}</strong> ` : nothing;
    render(html`<div>${picture}<span><b>${title}${ref ? " · " + ref : ""}</b>
      <small>${areas.kind === "ready" && !only ? t.nobody : html`${recipient}${hint}`}</small></span>${single ? facesOf(only.people, portrait) : nothing}</div>
      ${fields(form, close)}`, place);
  };
  people.subscribe(draw);
  asking.subscribe(draw);
  asking.ask(id, words);
  if (office) writes.then((may) => { if (may) { write = true; draw(); } });
  // A second press on the option that just opened the form must not send it.
  const opened = performance.now();
  place.addEventListener("submit", (event) => {
    if (performance.now() - opened < 500) { event.preventDefault(); event.stopPropagation(); }
  }, true);
  place.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !event.isComposing) { event.preventDefault(); event.stopPropagation(); close(); }
  });
  const field = place.querySelector("textarea");
  field.focus();
  field.setSelectionRange(field.value.length, field.value.length);
}
