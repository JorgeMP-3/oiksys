// Campañas · one piece in large, over the page, as Inicio opens it (docs/contracts/oiksys-frame-v1.md, «What an application may
// use»): its versions, everything that has happened to it and what this person can do. What each press does is in page.js.
import { face, logo } from "/_frame/v1/faces.js";
import { html, nothing, svg } from "/_frame/v1/lib/lit-html.js";
import { vars } from "/_frame/v1/set-vars.js";
import t from "/campanas/es.mjs";

const drawn = (inside) => html`<svg class="cam-ic" viewBox="0 0 24 24" aria-hidden="true">${inside}</svg>`;
const SIGN = drawn(svg`<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><path d="m3.5 16 4.6-4.4 3.6 3.4 3.2-3 5.6 5"/><circle cx="15.6" cy="8.8" r="1.3"/>`), BACK = drawn(svg`<path d="m14.5 5.5-6.5 6.5 6.5 6.5"/>`);
const key = (name) => html`<kbd aria-hidden="true">${name}</kbd>`, start = (text) => text && text[0].toUpperCase() + text.slice(1);

/** One version: its picture whole, or that it is coming, or that it has not come. */
function picture(version, s, now) {
  const one = s.pictureOf(version), few = s.small.get(version.picture);
  if (one.failed) return html`<div class="cam-lost" role="alert"><p>${s.piece.can.decide && now ? t.pictureFailed : t.pictureLost}</p><button type="button" class="ok-btn" @click=${() => s.retry(version.picture)}>${t.retry}</button></div>`;
  // The small one, that the list has already, until the large one has come: it is not what is approved.
  if (!one.ready) return html`<span class="cam-coming" ${vars({ "--r": (version.width / version.height).toFixed(4) })}><img data-small=${version.picture} src=${few || nothing} alt=""><span role="status">${t.pictureLoading}</span></span>`;
  one.img.alt = t.picture(s.piece.name, version.n);
  return one.img;
}
function see(s) {
  const { piece, shown, two, peek } = s, front = piece.versions.find(({ n }) => n === shown) ?? piece.versions[0], was = piece.versions.find(({ n }) => n < front.n), only = peek && was ? was : front;
  const figure = (version, now) => html`<figure class="cam-shot" data-picture=${version.picture}>${picture(version, s, now)}</figure>`, tabs = piece.versions.length > 1 ? [...piece.versions].reverse() : [];
  return html`<section class="ok-layer-see" tabindex="-1" aria-label=${piece.name}><div class="ok-layer-pics" ?data-two=${Boolean(two && was)}>${two && was ? [figure(was, false), figure(front, true)] : figure(only, only === front)}</div>
    <div class="ok-layer-vs">${tabs.length ? html`<div role="group" aria-label=${t.versions}>${tabs.map(({ n }) => html`<button type="button" aria-pressed=${String(n === only.n)} @click=${() => s.look(n)}>${t.version(n)}</button>`)}</div>` : nothing}
      ${s.pictureOf(front).ready ? html`<button type="button" class="cam-real" @click=${() => s.larger(s.pictureOf(front).img.src, front)}>${t.larger}</button>` : nothing}</div></section>`;
}

/** One thing that has happened to it. `who` and `what` come from es.mjs, and `when` is how its moment is said. */
const line = (person, [who, what], { words, file, at, when, now = false, extra } = {}) => html`<li ?data-now=${now}>${face(person, "l")}<div><b>${who}</b>${what}${words ? html`<q>${words}</q>` : nothing}
  ${at ? html`<small><time datetime=${new Date(at).toISOString()}>${start(when)}</time></small>` : when ? html`<small>${when}</small>` : nothing}${file ? html`<small><span class="ok-sr">${t.original}: </span><span class="cam-file">${file}</span></small>` : nothing}${extra ? html`<small>${extra}</small>` : nothing}</div></li>`;
function history(s) {
  const { piece, person, moment, list, going, decisions } = s, held = going(piece.id) ? decisions.of(piece.id) : null;
  // What has been pressed is not done until the server has said so: until then it is what was asked for, on its way.
  const first = held ? [line(person(list.me), [{ approve: t.approve(held.n), changes: t.changes, withdraw: t.withdraw }[held.decision], ""], { words: held.text, when: t.onItsWay, now: true })] : [];
  return html`<ol class="ok-layer-hist">${first}${piece.versions.flatMap(({ n, own, by, at, file, decision: one }) => [
    one ? line(person(one.by), t.did[one.what](one.own, person(one.by).name, n), { words: one.what === "changes" ? one.text : "", at: one.at, when: moment(one.at) }) : nothing,
    line(person(by), t.did.sent(own, person(by).name, n), { file, at, when: moment(at), extra: !one && n < piece.n ? t.noDecision : "" })])}</ol>`;
}
/** What was asked for in the version before, for whoever is uploading the next one. */
export const asked = ({ decision: one }, { person, moment }) => html`<ul class="ok-layer-hist cam-request" tabindex="0">${line(person(one.by), t.did[one.what](one.own, person(one.by).name), { words: one.text, at: one.at, when: moment(one.at) })}</ul>`;
/** Which one is good, or which one goes on being it meanwhile: what whoever has to print it opens this for. */
function goodOne({ piece, person, moment }) {
  const { state, good, decision, n } = piece, file = (name) => html`<strong class="cam-file">${name}</strong>`;
  if (state === "approved") return html`<div class="cam-good"><b>${t.good(n)}</b>${file(piece.file)}<small>${t.approvedBy(decision.own, person(decision.by).name, moment(decision.at))}</small></div>`;
  return good ? html`<div class="cam-good is-still"><b>${state === "changes" ? t.stillChanges(n, good.n) : t.still(n, good.n)}</b>${file(good.file)}</div>` : nothing;
}
function about(s, one) {
  const { clients, isLate, dayOf } = s, client = clients.get(one.client), late = isLate(one);
  return html`<div class="ok-layer-client">${client ? html`${logo(client, "s")}<a href=${"/next/clientes/?cliente=" + encodeURIComponent(client.id)}>${client.name}</a>` : html`<span>${t.hidden}</span>`}</div>
    <h2 id="cam-title">${one.name}</h2>${one.due ? html`<p class="ok-layer-due ${late ? "is-late" : ""}">${t.due(dayOf(one.due), late)}</p>` : nothing}`;
}

/** The buttons. While somebody writes a change, or is asked whether they withdraw the piece, only what does it, and the way out. `early`: what a sending needs has not been read yet. */
function acts(s) {
  const { piece, shown, last, writing, taking, settled, going, resting, field, pictureOf, person, giving, alone, decisions } = s, early = !decisions.can(), front = piece.versions.find(({ n }) => n === shown) ?? piece.versions[0], inFront = front.n === piece.n, calm = (does) => (event) => { if (!resting(event)) does(); };
  if (going(piece.id) || settled === piece.id) {
    const next = s.waitsFor(), thumb = next && s.small.get(next.picture);
    return next ? html`<button type="button" class="ok-btn is-primary ok-layer-next" @click=${calm(() => s.go({ item: next.id }, { instead: true }))}><img data-small=${next.picture} src=${thumb || nothing} alt=""><span><small>${t.upNext}</small>${next.name}</span></button>` : html`<button type="button" class="ok-btn is-primary" @click=${calm(s.close)}>${t.ready}</button>`;
  }
  if (writing) return html`<label class="ok-sr" for="cam-what">${t.what}</label>${field}<p class="cam-hint" id="cam-hint">${t.draft}</p>
    <button type="button" class="ok-btn is-primary" ?disabled=${!inFront || early} @click=${calm(() => s.decide("changes"))}>${t.send(front.own ? "" : person(piece.by).name)}${key(t.enter)}</button><button type="button" class="ok-btn" @click=${() => s.write(false)}>${t.leave}${key(t.esc)}</button>`;
  if (piece.can.decide) return !inFront ? nothing : html`<button type="button" class="ok-btn is-primary" ?disabled=${!pictureOf(front).ready || early} @click=${calm(() => s.decide("approve"))}>${t.approve(piece.n)}</button><button type="button" class="ok-btn" @click=${calm(() => s.write(true))}>${field.dataset.of === piece.id && field.value ? t.resume : t.changes}</button>`;
  // Only over what they have seen: a version that has come since is seen first.
  const theirs = piece.can.withdraw && piece.n === last;
  if (theirs && taking) return html`<div class="cam-take" role="group" aria-labelledby="cam-take" tabindex="-1"><b id="cam-take">${t.take(piece.name, s.clients.get(piece.client)?.name)}</b><span>${t.taken(piece.versions.length)}</span></div>
    <button type="button" class="ok-btn is-primary" ?disabled=${early} @click=${calm(() => s.decide("withdraw"))}>${t.withdraw}</button><button type="button" class="ok-btn" @click=${calm(() => s.take(false))}>${t.leave}${key(t.esc)}</button>`;
  const waits = piece.state !== "review" ? nothing : html`<p class="cam-hint">${!piece.own ? t.waits : alone(piece.client) ? html`${t.alone} ${giving()}` : t.notMine}</p>`;
  return html`${waits}${piece.can.upload ? html`<button type="button" class="ok-btn ${piece.state === "changes" ? "is-primary" : ""}" @click=${() => s.uploading(piece)}>${t.another(piece.n + 1)}</button>` : nothing}${theirs ? html`<button type="button" class="ok-btn is-quiet" @click=${calm(() => s.take(true))}>${t.withdraw}</button>` : nothing}`;
}
/** What has come of what was pressed, and whether what is in front is the last there is. `newer`: it came while this person was looking at the one before, which does not change under their eyes. */
function notes({ piece, shown, last, note, look }) {
  const newer = shown === last && piece.n > last;
  return html`${note ? html`<div class="cam-note ${note.look}" role="status"><span>${note.text}</span>${note.again ? html`<button type="button" class="ok-btn" @click=${note.again}>${t.retry}</button>` : nothing}</div>` : nothing}
    ${shown === piece.n ? nothing : html`<div class="cam-note ${newer ? "is-warn" : ""}" role="status"><span>${newer ? t.newer(piece.n) : t.seeing(shown, piece.n)}</span><button type="button" class="ok-btn" @click=${() => look(piece.n)}>${t.see(piece.n)}</button></div>`}`;
}

function top({ series, item, go, close }) {
  const at = series.indexOf(item), all = series.length, to = (step) => () => go({ item: series[(at + step + all) % all] }, { instead: true });
  return html`<header class="ok-layer-top"><span class="ok-layer-app">${SIGN}<b>${t.title}</b></span>
    ${all > 1 && at >= 0 ? html`<div class="ok-layer-go"><button type="button" aria-label=${t.before} @click=${to(-1)}>${BACK}</button><span>${t.of(at + 1, all)}</span><button type="button" class="is-next" aria-label=${t.next} @click=${to(1)}>${BACK}</button></div>` : nothing}
    <button type="button" class="ok-layer-shut" @click=${close}>${t.close}${key(t.esc)}</button></header>`;
}
/** @param {object} s  what is on screen now, and what can be done with it: now() of page.js */
export function large(s) {
  const { piece, lost, list, item, says } = s, known = list.items.find(({ id }) => id === item), alone = (inside, side = nothing) => html`${top(s)}<section class="ok-layer-see" tabindex="-1">${inside}</section><aside class="ok-layer-side">${side}</aside>`;
  const old = says ? html`<p class="cam-says" role="status">${says}</p>` : nothing;
  if (piece) return html`${top(s)}${see(s)}<aside class="ok-layer-side"><div class="ok-layer-text">${old}${about(s, piece)}${goodOne(s)}${history(s)}</div><div class="ok-layer-act">${notes(s)}${acts(s)}</div></aside>`;
  if (lost) return alone(html`<div class="cam-lost" role="alert"><p id="cam-title">${t.unreadOne}</p><button type="button" class="ok-btn" @click=${() => s.load()}>${t.retry}</button></div>`, old);
  if (piece === null) return alone(html`<div class="cam-lost"><p id="cam-title">${t.unknown}</p></div>`, old);
  // What the list knows of it is there from the first moment, and what can be done, when the whole piece has come.
  return alone(known ? html`<div class="ok-layer-pics"><figure><span class="cam-coming" ${vars({ "--r": (known.width / known.height).toFixed(4) })}><img data-small=${known.picture} src=${s.small.get(known.picture) || nothing} alt=""><span role="status">${t.pictureLoading}</span></span></figure></div>` : html`<div class="cam-lost" role="status"><p id="cam-title">${t.loading}</p></div>`, known ? html`<div class="ok-layer-text">${old}${about(s, known)}</div>` : old);
}
