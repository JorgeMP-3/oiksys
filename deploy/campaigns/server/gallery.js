// Campañas · the pieces, seen: first and large what waits for whoever is looking, and beside it or below the rest, in rows of one
// height that fill the width. The words are in es.mjs, and what each press does, in page.js.
import { face, logo } from "/_frame/v1/faces.js";
import { html, nothing } from "/_frame/v1/lib/lit-html.js";
import { repeat } from "/_frame/v1/lib/directives/repeat.js";
import { vars } from "/_frame/v1/set-vars.js";
import t from "/campanas/es.mjs";

/** Up to this many, the ones that lead are in one line, as high as the window allows, and with their large picture. */
export const FEW = 4;
// Nothing is so wide or so tall that it takes a row alone or cannot be seen: beyond this it has ground at its sides.
const LEAST = 0.45, MOST = 2.6, ratioOf = ({ width, height }) => (width && height ? Math.min(MOST, Math.max(LEAST, width / height)) : 1);

/** It waits for this person: they can approve it, or it is theirs and somebody has asked for a change. */
const isMine = ({ state, own, can }) => can.decide || (state === "changes" && own && can.upload);
/** What there is, by how it is: the ones that wait for this person go first and in no other group. */
export function groupsOf(items) {
  const rest = (state) => items.filter((one) => one.state === state && !isMine(one));
  return [{ id: "mine", items: items.filter(isMine) }, ...["review", "changes", "approved"].map((id) => ({ id, items: rest(id) }))].filter(({ items: some }) => some.length);
}

/** What is said under the name of each one, and who says it. */
function lineOf(one, { isLate, dayOf, person, going }) {
  const { state, due, by, decision, can } = one, late = isLate(one), day = due ? dayOf(due) : "";
  if (going(one.id)) return { text: t.onItsWay };
  if (state === "changes") return { who: person(decision.by), text: html`<q>${decision.text}</q>` };
  if (state === "approved") return { who: person(decision.by), text: t.done(dayOf(new Date(decision.at).toLocaleDateString("sv"))) };
  const who = person(by), needs = can.decide && who.name;
  return { who, late, text: needs ? (day ? t.needs(who.name, day, late) : t.asks(who.name)) : day ? t.due(day, late) : "" };
}

function tile(one, among, s, { few = false, single = false } = {}) {
  const { clients, client, small, pictureOf, address, follow, isLate, dayOf } = s, whole = few ? pictureOf(one) : null, src = whole?.ready ? whole.img.src : small.get(one.picture);
  const { who, text, late } = lineOf(one, s), own = clients.get(one.client);
  return html`<li data-id=${one.id} ${vars({ "--r": ratioOf(one).toFixed(4) })}><a href=${address({ item: one.id })} @click=${follow({ item: one.id }, among)}>
    <span class="cam-see"><img class="ok-shot" data-small=${one.picture} src=${src || nothing} width=${one.width} height=${one.height} alt="" decoding="async"></span>
    <span class="cam-tell">
      ${client || clients.size < 2 ? nothing : html`<small class="cam-of">${own ? logo(own, "s") : nothing}<span>${s.nameOf(one.client)}</span></small>`}
      <b>${single && one.due ? t.lead(one.name, dayOf(one.due), isLate(one)) : one.name}</b>
      ${text ? html`<small class="cam-line ${late ? "is-late" : ""}">${who?.name ? face(who, few || one.state === "changes" ? "m" : "s") : nothing}<span>${text}</span></small>` : nothing}
    </span></a></li>`;
}
function wall(items, s, options = {}) {
  const among = items.map(({ id }) => id), few = options.lead && items.length <= FEW, single = few && items.length === 1;
  return html`<ul class=${few ? "cam-few" : options.asked ? "cam-asked" : `ok-wall ${options.lead ? "is-large" : ""}`} ?data-one=${single} ${vars({ "--sum": few ? items.reduce((sum, one) => sum + ratioOf(one), 0).toFixed(4) : null, "--gaps": few ? items.length - 1 : null })}>${repeat(items, ({ id }) => id, (one) => tile(one, among, s, { few, single }))}</ul>`;
}

/** The client whose pieces are seen, and the way to add one. */
function tools({ clients, client, uploads, go, uploading }) {
  const everyone = [...clients.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
  return html`<div class="cam-tools">
    ${clients.size > 1 || client ? html`<label class="cam-filter"><span class="ok-sr">${t.client}</span><span class="ok-select"><select .value=${client} @change=${(event) => go({ client: event.target.value, item: null })}>
      <option value="" ?selected=${!client}>${t.everybody}</option>${everyone.map(({ id, name }) => html`<option value=${id} ?selected=${id === client}>${name}</option>`)}</select></span></label>` : nothing}
    ${uploads.length ? html`<button type="button" class="ok-btn is-primary" @click=${() => uploading()}>${t.upload}</button>` : nothing}
  </div>`;
}
/** Nothing yet, or nothing of that client: what this person can do about it. */
const empty = ({ client, uploads, alone, giving }) => html`<div class="ok-state"><h2 class="cam-say">${client ? t.none.filtered : t.none.title}</h2>
  ${client ? nothing : html`<p>${!uploads.length ? t.none.look : uploads.every(alone) ? html`${t.none.alone} ${giving()}` : t.none.upload}</p>`}</div>`;

/** @param {object} s  what is on screen now, and what can be done with it: now() of page.js */
export function gallery(s) {
  const [lead, ...rest] = groupsOf(s.list.items), titleOf = ({ id, items }) => (id === "mine" ? t.mine(items.length) : t.groups[id]);
  const more = s.list.more ? html`<p class="cam-more"><button type="button" class="ok-btn" @click=${s.more}>${t.more}</button></p>` : nothing, isLast = (one) => one === (rest.at(-1) ?? lead);
  const says = s.says ? html`<p class="cam-says" role="status">${s.says}</p>` : nothing;
  return html`<div class="cam-page" ?data-alone=${!rest.length}>
    <section class="cam-lead" data-group=${lead?.id ?? "none"}><header class="cam-head">${lead ? html`<h2 class="cam-say">${titleOf(lead)}</h2>` : nothing}${tools(s)}</header>${says}
      ${lead ? wall(lead.items, s, { lead: true }) : empty(s)}${lead && isLast(lead) ? more : nothing}</section>
    ${rest.length ? html`<div class="cam-rest">${rest.map((one) => html`<section data-group=${one.id}><h2>${titleOf(one)} <span>${one.items.length + (one.id === "approved" ? s.list.more : 0)}</span></h2>${wall(one.items, s, { asked: one.id === "changes" })}${isLast(one) ? more : nothing}</section>`)}</div>` : nothing}
  </div>`;
}
