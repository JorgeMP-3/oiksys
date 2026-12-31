// OikSys frame v1 · the faces between whom to call and the next visit. The list belongs to that same client:
// when the page changes or the read fails the open list goes with it.
import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { repeat } from "./lib/directives/repeat.js";
import { face } from "./faces.js";
import { dayOf } from "./client-model.js";
import { readersOf } from "./client-readers.js";
import T from "./es-client-readers.js";

function show({ currentTarget: button }) {
  const box = button.closest(".ok-readers"), list = box.querySelector("[popover]");
  if (list.matches(":popover-open")) return list.hidePopover();
  const id = button.dataset.reader;
  for (const row of list.querySelectorAll("li")) row.toggleAttribute("data-chosen", Boolean(id) && row.dataset.reader === id);
  list.showPopover({ source: button });
  const left = box.closest(".ok-cl-who").getBoundingClientRect().right + 12;
  list.style.setProperty("--left", left + "px");
  list.style.setProperty("--top", Math.max(44, Math.min(button.getBoundingClientRect().top - 24, innerHeight - list.offsetHeight - 20)) + "px");
  button.setAttribute("aria-expanded", "true");
  const chosen = list.querySelector("[data-chosen]");
  list.scrollTop = 0;
  if (chosen) chosen.scrollIntoView({ block: "nearest" });
  (chosen ?? list).focus({ preventScroll: true });
}

function closed({ currentTarget: list, newState }) {
  if (newState !== "closed") return;
  const from = list.closest(".ok-readers")?.querySelector('[aria-expanded="true"]');
  from?.setAttribute("aria-expanded", "false");
  from?.focus({ preventScroll: true });
}

export function readersView({ clients, data, people, asking, questionsForReaders, one, blocks, wholeTeam }) {
  const group = clients.answer("colleagues"), context = clients.answer("context");
  if (group?.kind !== "ready" || context?.kind !== "ready" || clients.state().list.old) return nothing;
  const work = blocks.filter(({ id }) => id.startsWith("app:")).map(({ id }) => ({ id, answer: clients.answer(id) }));
  const timeZone = data.time_zone, { rows, count, line, unnamed } = readersOf(group, { work, texts: context.texts, questions: questionsForReaders(one.id), timeZone, today: dayOf(new Date(), timeZone) });
  if (!count) {
    if (wholeTeam) return nothing;
    const give = data.can?.includes("own_permissions") ? T.own : asking(T.give);
    return html`<div class="ok-readers"><b>${T.solo}</b><small>${T.card} ${give[0].toUpperCase() + give.slice(1)}</small></div>`;
  }
  const also = wholeTeam ? nothing : T.also(count), portrait = (reader) => face(people.of(reader));
  const visible = rows.slice(0, count > 12 ? 11 : 12), more = count - visible.length;
  const name = (reader) => html`<li><button type="button" aria-haspopup="dialog" aria-expanded="false" aria-label=${reader.name} data-reader=${reader.id} @click=${show}>${portrait(reader)}<span>${reader.short}</span></button></li>`;
  const row = (reader) => html`<li tabindex="-1" data-reader=${reader.id}>${portrait(reader)}<span><b>${reader.name}</b>${reader.did ? html`<small>${reader.did}</small>` : nothing}</span></li>`;
  return keyed(one.id, html`<div class="ok-readers" ?data-single=${rows.length < 2} ?data-many=${count > 4}>
    ${wholeTeam ? nothing : html`<p>${also}</p>`}
    <ul class="ok-readers-grid">${repeat(visible, (reader) => reader.id, name)}
      ${more ? html`<li><button type="button" class="ok-readers-more" aria-haspopup="dialog" aria-expanded="false" @click=${show}>${T.more(more)}</button></li>` : nothing}</ul>
    <button type="button" class="ok-readers-line" aria-haspopup="dialog" aria-expanded="false" @click=${show}>
      ${rows.length ? html`<span class="ok-readers-faces">${rows.slice(0, 3).map(portrait)}</span>` : nothing}
      <span>${wholeTeam ? nothing : html`<small>${also}</small>`}<b>${line}</b></span>
    </button>
    <div popover="auto" class="ok-readers-list" role="dialog" aria-labelledby="ok-readers-title" tabindex="-1" @toggle=${closed}>
      <h3 class="ok-cl-h" id="ok-readers-title">${T.title}</h3>
      <ul>${repeat(rows, (reader) => reader.id, row)}
        ${unnamed ? html`<li class="ok-readers-count">${rows.length ? T.more(unnamed) : T.count(unnamed)}</li>` : nothing}</ul>
    </div>
  </div>`);
}
