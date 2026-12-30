// OikSys frame v1 · what the agent of this person proposes to be known of a client, drawn: one open, with its three answers, and the rest in their
// words. Whoever draws the page of a client places it where what is known is (docs/contracts/oiksys-proposed-texts-v1.md). Its state is in proposed-texts.js.
import { html, nothing, svg } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import P from "./es-proposed.js";
import T from "./es-work.js";
import { button, problemLine } from "./work-controls.js";
import { TITLES } from "./known-topics.js";
import { doubtOf } from "./proposed-texts.js";

// The one of the agents in brand/oiksys-mark.svg.
const PIECE = svg`<path d="M62.69,7.86c8.41,2.53 15.76,7.51 21.22,14.11c-1.21,0.23 -2.41,0.46 -3.62,0.69c-5.53,1.05 -11.03,2.29 -14.81,6.85c-3.13,3.77 -4.83,8.75 -5.97,13.44c-2.88,11.92 -1.56,25.91 -8.04,36.73c-2.59,4.34 -5.46,9.27 -10.35,11.37c-1.17,0.5 -2.46,0.85 -3.76,1.11c-8.4,-2.51 -15.74,-7.47 -21.2,-14.04c1.11,-0.21 2.21,-0.45 3.31,-0.73c4.51,-1.13 8.81,-1.59 12.63,-4.55c4.7,-3.64 6.96,-9.95 8.33,-15.54c2.85,-11.56 1.78,-24.6 7.24,-35.43c2.45,-4.86 5.98,-10.68 11.2,-12.92c1.19,-0.51 2.51,-0.84 3.81,-1.09z"/>`;
const initials = (name) => String(name ?? "").split(/\s+/).filter(Boolean).slice(0, 2).map((part) => [...part][0].toUpperCase()).join("");
/** Its letter, on the button that it presses. */
const KEYS = { s: "keep", c: "correct", t: "discard" }, keyOf = (act) => Object.keys(KEYS).find((key) => KEYS[key] === act).toUpperCase();
/** «el 14 de diciembre», and with the year when it is another one: a day has no hour and no time zone. */
export function dayOf(on, now = new Date()) {
  const at = new Date(`${on ?? ""}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return "";
  return "el " + new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", day: "numeric", month: "long", ...(at.getUTCFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(at);
}

/**
 * @param {{ proposed: ReturnType<typeof import("./proposed-texts.js").createProposed>, me: { name?: string }, nameOf: (client: string) => string, textOf: (client: string, id: string) => any, timeZone?: string, write: (client: string, title: string) => void }} o
 *   textOf: one of the texts that are known of that client (oiksys.context.v1), as the page has it. write: opens the way to write a text of that client by hand, with that title
 * @returns {{ block: (client: string) => unknown, missing: (client: string) => unknown, waits: (client: string) => boolean, follow: () => void }}  `follow`: to be called once the page is drawn
 */
export function proposedView({ proposed, me, nameOf, textOf, timeZone, write }) {
  const heading = (id) => "ok-pt-" + id, dayIn = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(iso));
  let drawn = null;
  // An agent is a square, with the small face of its person. What somebody said has their initials in a circle.
  const agent = html`<span class="ok-pt-agent" aria-hidden="true"><svg viewBox="22 -3 72 106">${PIECE}</svg><i>${initials(me.name)}</i></span>`;
  function said(one) {
    const { by, on } = one.said ?? {}, day = html`<time datetime=${on}>${dayOf(on)}</time>`;
    return html`<p class="ok-pt-said">${by ? html`<i aria-hidden="true">${initials(by)}</i>` : nothing}<span>${by && on ? html`${P.said.both(by)}${day}` : by ? P.said.by(by) : on ? html`${P.said.on[0]}${day}${P.said.on[1]}` : P.said.none}</span></p>`;
  }
  const field = (name, input) => html`<label><span>${P.form[name]}</span>${input}</label>`;

  function form(client, own) {
    const bad = (...kinds) => (kinds.includes(own.problem) ? "true" : nothing), type = (key) => (event) => proposed.type(client, { [key]: event.target.value });
    return html`<form class="ok-pt-form" novalidate @submit=${(event) => { event.preventDefault(); proposed.keep(client, own.id); }}>
      ${field("text", html`<textarea rows="3" maxlength="2000" .value=${own.text} aria-invalid=${bad("noText", "longText")} @input=${type("text")}></textarea>`)}
      ${field("title", html`<input type="text" maxlength="80" autocomplete="off" .value=${own.title} aria-invalid=${bad("noTitle", "longTitle")} @input=${type("title")}>`)}
      <div class="ok-pt-two">${field("by", html`<input type="text" maxlength="80" autocomplete="off" .value=${own.by} aria-invalid=${bad("longBy")} @input=${type("by")}>`)}
        ${field("on", html`<input type="date" .value=${own.on} @input=${type("on")}>`)}</div>
      ${own.problem ? problemLine(P.problems[own.problem]) : nothing}
      <p class="ok-pt-do">${button({ label: P.acts.mine, type: "submit", variant: "primary" })}${button({ label: P.acts.leave, variant: "quiet", click: () => proposed.leave(client) })}</p>
    </form>`;
  }
  /** What there is now where this one would go: who answers for it and since when, if the page has that same version. `newer`: since after this was said. */
  function thereOf(client, one) {
    const text = one.over && textOf(client, one.over.id);
    if (!text || text.version !== one.over.version) return {};
    const { by, at } = text.confirmed ?? { by: text.written_by, at: text.written_at }, day = at && dayIn(at), act = text.confirmed ? "confirmed" : "wrote";
    return { said: day && P.over[act](by?.display_name || P.over.someone, dayOf(day)), newer: Boolean(day && one.said?.on && day > one.said.on) && P.over.newer[act](one.said.by) };
  }
  const answer = (client, one, act, name, variant) => button({ label: html`${name}<kbd aria-hidden="true">${keyOf(act)}</kbd>`, name, about: one.title, keys: keyOf(act), variant, click: () => proposed[act](client, one.id) });
  /** The one that is open. What it would replace goes beside it. */
  function whole(client, one, keeps) {
    const own = proposed.edit(client), mine = own?.id === one.id, state = proposed.doing(one.id), problem = state?.kind === "refused" ? state.problem.kind : null, doubt = doubtOf(mine ? own : one), there = thereOf(client, one);
    return html`<li class="ok-pt-one is-open" data-proposed=${one.id}>
      <div class="ok-pt-top"><h5 id=${heading(one.id)} tabindex="-1">${one.title}</h5><span>${P.proposal}</span></div>
      ${one.over ? html`<div class="ok-pt-over"><p><small>${P.over.now}</small>${one.over.title === one.title ? nothing : html`<b>${one.over.title}</b> `}<s>${one.over.text}</s></p>${there.said ? html`<p>${there.said}</p>` : nothing}</div>` : nothing}
      ${mine ? form(client, own) : html`<div class="ok-pt-new">${one.over ? html`<small>${P.over.would}</small>` : nothing}<p class="ok-pt-text">${one.text}</p>${said(one)}</div>`}
      ${there.newer ? html`<p class="ok-pt-doubt">${there.newer}</p>` : nothing}
      ${doubt ? html`<p class="ok-pt-doubt">${P.doubt[doubt]}</p>` : nothing}
      ${problem ? problemLine(P.problems[problem] ?? P.problems.down) : nothing}
      ${mine ? nothing : html`<p class="ok-pt-do is-new">${keeps ? html`${answer(client, one, "keep", one.over ? P.acts.change : P.acts.keep, there.newer ? undefined : "primary")}${answer(client, one, "correct", P.acts.correct)}` : nothing}
        ${answer(client, one, "discard", one.over ? P.acts.stay : P.acts.discard, there.newer ? "primary" : "quiet")}</p>`}
    </li>`;
  }
  function line(client, one) {
    const state = proposed.doing(one.id);
    if (["held", "sending"].includes(state?.kind)) return html`<li class="ok-pt-one is-going" role="status"><span>${P.going[state.over ? { keep: "change", discard: "stay" }[state.act] : state.act](state.title)}</span>${state.kind === "held" ? button({ label: P.acts.undo, about: state.title, variant: "quiet", click: () => proposed.undo() }) : nothing}</li>`;
    return html`<li class="ok-pt-one"><button type="button" @click=${() => proposed.choose(client, one.id)}><b>${one.title}</b><span>${one.text}</span></button>${state?.kind === "refused" ? problemLine(P.problems[state.problem.kind] ?? P.problems.down) : nothing}</li>`;
  }
  function block(client) {
    drawn = client;
    const state = proposed.of(client);
    if (state.kind === "down") return problemLine(P.down, html`<button type="button" @click=${() => proposed.again(client)}>${T.retry}</button>`);
    if (state.kind !== "ready" || !state.waiting.length) return nothing;
    const open = proposed.open(client), going = state.waiting.filter(({ id }) => ["held", "sending"].includes(proposed.doing(id)?.kind)).length;
    return html`<section class="ok-pt" aria-labelledby="ok-pt-title">
      <header>${agent}<div><h4 id="ok-pt-title">${P.title(state.waiting.length - going)}</h4><p>${state.keeps ? P.who(state.readers) : P.noKeep}</p></div></header>
      <ol>${repeat(state.waiting, ({ id }) => id, (one) => (one.id === open ? whole(client, one, state.keeps) : line(client, one)))}</ol>
    </section>`;
  }

  // ── What nobody has written ──
  let copied = null;
  async function copy(client) {
    try { await navigator.clipboard.writeText(P.missing.sentence(nameOf(client))); copied = client; } catch { copied = null; }
    proposed.tell();
  }
  function missing(client) {
    const { kind, missing: ids = [], waiting = [], keeps } = proposed.of(client);
    if (kind !== "ready" || !ids.length) return nothing;
    const names = ids.map((id) => TITLES.get(id)).filter(Boolean);
    return html`<section class="ok-pt-lacks" aria-labelledby="ok-pt-lacks">
      <h4 id="ok-pt-lacks">${P.missing.title}</h4>
      <ul>${names.map((name) => html`<li>${keeps ? html`<button type="button" @click=${() => write(client, name)}>${name}</button>` : name}</li>`)}</ul>
      ${keeps && !waiting.length ? html`<p>${P.missing.ask} <q>${P.missing.sentence(nameOf(client))}</q> ${button({ label: copied === client ? P.missing.copied : P.missing.copy, variant: "quiet", click: () => copy(client) })}</p>` : nothing}
    </section>`;
  }
  /** What opens by itself is read from its name, and never lands on its yes: a second press is not one. What is corrected, in what is wrong or in the text. */
  function follow() {
    const id = proposed.eyes(), one = id && document.getElementById(heading(id))?.closest("li");
    if (!one) return;
    (one.querySelector("[aria-invalid]") ?? one.querySelector("textarea") ?? one.querySelector("h5")).focus({ preventScroll: true });
    const { top, bottom } = one.getBoundingClientRect();
    if (top < 80 || bottom > innerHeight - 80) one.scrollIntoView({ block: "center" });
  }
  /** One letter for each answer, about the one that is open and only with its answers in sight. Not while it is held down, nor where somebody writes. */
  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase(), asks = event.ctrlKey || event.metaKey;
    if (event.repeat || event.defaultPrevented || event.altKey || event.shiftKey || event.target.closest?.("input, textarea, select, [contenteditable]") || document.querySelector("dialog[open]")) return;
    const place = document.querySelector(".ok-pt"), acts = place?.querySelector(".ok-pt-do.is-new")?.getBoundingClientRect(), id = place && proposed.open(drawn);
    if (asks) { if (key === "z" && place && proposed.undo()) event.preventDefault(); return; }
    if (!KEYS[key] || !id || !acts || acts.top < 0 || acts.bottom > innerHeight || (KEYS[key] !== "discard" && !proposed.of(drawn).keeps)) return;
    event.preventDefault();
    proposed[KEYS[key]](drawn, id);
  });
  return { block, missing, follow, waits: (client) => Boolean(proposed.of(client).waiting?.length) };
}
