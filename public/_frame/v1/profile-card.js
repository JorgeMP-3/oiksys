// Mi perfil only. What the proposal actually said, beside the decision, without a second way to decide it.
import { html, nothing } from "./lib/lit-html.js";
import { logo } from "./faces.js";
import { icon } from "./work-controls.js";
import { dayOf, proposalWords as shown } from "./proposals-model.js";
import P, { kindOf } from "./es-proposals.js";
import T from "./es-profile.js";

const d = T.card;
const words = text => text ? html`<div class="ok-rec-words" dir="auto">${shown.text(text)}</div>` : nothing;
function letter({ subject, parts: [{ to, name, message, text }] }) {
  const line = (label, value) => value ? html`<p><small>${label}</small><b><bdi>${value}</bdi></b></p>` : nothing;
  return html`<div class="ok-rec-letter">
    ${message ? html`${line(d.account, message.account && shown.name(message.account))}${line(shown.name(message.place), shown.name(message.where))}${line(d.from, message.from && shown.name(message.from))}`
      : html`${line(d.to, name ? html`${shown.name(name)} <small><bdi dir="ltr">${to}</bdi></small>` : to)}${line(d.subject, shown.title(subject))}`}
    ${words(text)}${message?.adds ? html`<small>${message.adds}</small>` : nothing}</div>`;
}

function sheets({ operation, parts }, client) {
  const kind = kindOf(operation), groups = Map.groupBy(parts, part => part.client.id);
  const mark = value => value === "unknown" ? "doubt" : ["done", "differs"].includes(value) ? "done" : "none";
  function item({ title, due, was, who, labels, notes, result }) {
    const [state, hint] = kind.outcomes[result] ?? [d.waiting];
    const people = P.list(who.map(shown.name)), names = people ? kind.to ? kind.to(people) : people : kind.each || kind.app ? "" : P.nobody;
    const line = [names, labels.length && P.labelled(labels.map(shown.name)), was !== undefined && P.moves(was && dayOf(was), dayOf(due)), result === "differs" && hint].filter(Boolean).join(" · ");
    return html`<div class="ok-rec-item">
      <i role="img" aria-label=${state} title=${state} data-mark=${mark(result)}>${result === "unknown" ? "?" : nothing}</i>
      <div><bdi>${shown.title(title)}</bdi>${line ? html`<small>${line}</small>` : nothing}${notes?.map(note => html`<small><em>${shown.name(note)}</em></small>`)}</div>
      ${due && was === undefined ? html`<time datetime=${due}>${dayOf(due)}</time>` : nothing}</div>`;
  }
  return html`<div class="ok-rec-sheets">${[...groups.values()].map(group => html`<section>
    <h5>${logo(client(group[0].client))}<bdi>${group[0].client.name}</bdi></h5>
    ${group.map(({ items, text, without }) => html`${items.map(item)}${words(text)}
      ${without.length ? html`<small>${kind.compares ? P.without.name : P.without.other}</small>${without.map(one => html`<small>${P.without[one.kind](one.name ?? one.count)}</small>`)}` : nothing}`)}
  </section>`)}</div>`;
}

/** Give the shared row just its control, words and action. The existing link in the row still goes to the application. */
export function profileCard(profile, client) {
  let lastPress = null;
  return (one, what, when) => {
    const { card, cards } = profile.state();
    if (cards?.kind !== "ready") return null;
    if (!cards.available.has(one.id)) return { note: d.gone };
    const open = card?.id === one.id, body = open && card.body;
    const click = event => {
      if (event.target.closest("a, .ok-rec-card")) return;
      // On a phone the link into the record and the first row can land under the same finger.
      const twice = event.detail > 1 && lastPress?.id === one.id && event.timeStamp - lastPress.at < 500;
      lastPress = event.detail ? { id: one.id, at: event.timeStamp } : null;
      if (!twice) profile.toggleCard(one);
    };
    const escape = event => {
      if (open && event.key === "Escape") { event.stopPropagation(); profile.closeCard(); }
    };
    return { click, open, content: html`<button class="ok-rec-arrow" type="button" aria-expanded=${String(open)}
      aria-label=${d.open(what, when)} aria-controls=${open ? "ok-rec-card" : nothing} @keydown=${escape}>${icon("down")}</button>
      ${open ? html`<div class="ok-rec-card" id="ok-rec-card" role="status">${!body ? card.kind === "loading" ? d.loading : d.down
        : html`<h4>${d[body.decision]}</h4>${body.parts[0].client ? sheets(body, client) : letter(body)}`}</div>` : nothing}` };
  };
}
