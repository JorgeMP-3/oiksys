// The same question as on the client page. Its draft, recipient, id and submit checks all belong to createAsking.
import { html, nothing, render } from "./lib/lit-html.js";
import { createAsking } from "./requests.js";
import { namesOf, questionForm } from "./requests-view.js";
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
  const fields = questionForm(asking, Q.ask, (send, busy, none) => html`<div class="ok-search-actions">${none ? nothing : send}
    ${write && !busy ? linkButton({ label: C.office.write, href: url + "#q=" + encodeURIComponent(words), variant: none ? "primary" : undefined }) : nothing}
    ${button({ label: t.back, variant: "quiet", disabled: busy, click: close })}</div>`);
  const draw = () => {
    const form = asking.form();
    if (!place.isConnected || !form) return;
    const { areas, area } = form, [only] = areas.list;
    const recipient = areas.kind === "ready" && !only ? t.nobody : areas.list.length === 1 && area ? t.only(namesOf(only.people ?? [], only.name)) : "";
    const hint = [recipient, office ? t.stays : t.readers].filter(Boolean).join(" ");
    render(html`<div>${picture}<span><b>${title}${ref ? " · " + ref : ""}</b><small>${recipient === t.nobody ? recipient : hint}</small></span></div>
      ${fields(form, close)}`, place);
  };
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
