// OikSys frame v1 · what the agent of this person proposes to be known of a client, drawn: one sentence at a time, large, in the place of the work of
// that client, with who said it and its three answers. The rest are in sight in the column of who the client is, and the open one, with a dashed edge,
// where it would live. At the end, what nobody has written (docs/contracts/oiksys-proposed-texts-v1.md). Its state is in proposed-texts.js.
import { html, nothing } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { repeat } from "./lib/directives/repeat.js";
import P from "./es-proposed.js";
import T from "./es-work.js";
import K from "./es-context.js";
import { programName } from "./agents-model.js";
import { agentFace, face } from "./faces.js";
import { button, goingOn, icon, inField, loading, plain, problemLine } from "./work-controls.js";
import { momentOf } from "./clients-context.js";
import { isCompany, TITLES } from "./known-topics.js";
import { doubtOf } from "./proposed-texts.js";
import { wholeBox } from "./whole-box.js";

/** Its letter, on the button that it presses. */
const KEYS = { s: "keep", c: "correct", t: "discard" }, keyOf = (act) => Object.keys(KEYS).find((key) => KEYS[key] === act).toUpperCase();
/** Longer than this it does not fit so large, and longer than that it is read as a text. */
const LONG = 76, VERY = 240, longOf = ({ length }) => (length > VERY ? "very" : length > LONG ? "" : nothing);
/** In the address of the page of a client: they are being decided. */
export const DECIDING = "propuestas";
/** «el 14 de diciembre», and with the year when it is another one: a day has no hour and no time zone. */
export function dayOf(on, now = new Date()) {
  const at = new Date(`${on ?? ""}T12:00:00Z`);
  if (Number.isNaN(at.getTime())) return "";
  return "el " + new Intl.DateTimeFormat("es-ES", { timeZone: "UTC", day: "numeric", month: "long", ...(at.getUTCFullYear() === now.getFullYear() ? {} : { year: "numeric" }) }).format(at).replaceAll(" ", "\u00a0");
}

/**
 * @param {{ proposed: ReturnType<typeof import("./proposed-texts.js").createProposed>, me: object, people?: { of: (person: object) => object }, nameOf: (client: string) => string, textOf: (client: string, id: string) => any, timeZone?: string, draw: () => void,
 *   note: { of: (client: string) => any, type: (client: string, change: object) => void, save: (client: string, sure?: boolean) => void, confirms: (client: string) => boolean, write: (client: string, title: string) => void, asks: (client: string) => boolean, ask: (client: string, title: string) => void } }} o
 *   textOf: one of the texts that are known of that client (oiksys.context.v1), as the page has it. note: what this person writes by hand of a client, in the page itself; `confirms`, whether they may confirm it, which `save` does too with `sure`; `write` goes to where that is written, with that title, and `ask` opens a question to somebody else, if there is anybody
 */
export function proposedView({ proposed, me, people = { of: (one) => one }, nameOf, textOf, timeZone, draw, note }) {
  const dayIn = (iso) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(new Date(iso));
  let drawn = null, over = false, seen = null;

  // ── Where they are decided ──
  const asked = () => new URLSearchParams(location.search).has(DECIDING);
  function go(on) {
    const link = new URLSearchParams(location.search);
    on ? link.set(DECIDING, "1") : link.delete(DECIDING);
    history.pushState(null, "", `${location.pathname}?${link}`);
    draw();
    document.getElementById(on ? "ok-pt-title" : "ok-client-title")?.focus({ preventScroll: true });
  }
  /** Whether the page of that client is for deciding them now: they were asked for, and there is something to decide or that has just been decided. */
  function deciding(client) {
    const { kind } = proposed.of(client);
    return asked() && (kind === "loading" || kind === "down" || (kind === "ready" && proposed.all(client).length > 0));
  }

  // ── What one says ──
  function said(one) {
    const { by, on } = one.said ?? {}, day = html`<time datetime=${on}>${dayOf(on)}</time>`;
    return html`<p class="ok-pt-said">${by ? face({ name: by }, "l") : nothing}<span>${by && on ? html`${P.said.both(by)}${day}` : by ? P.said.by(by) : on ? html`${P.said.on[0]}${day}${P.said.on[1]}` : P.said.none}</span></p>`;
  }
  /** What there is now where this one would go: who answers for it and since when, if the page has that same version. `newer`: since after this was said. */
  function thereOf(client, one) {
    const text = one.over && textOf(client, one.over.id);
    if (!text || text.version !== one.over.version) return {};
    const { by, at } = text.confirmed ?? { by: text.written_by, at: text.written_at }, day = at && dayIn(at), act = text.confirmed ? "confirmed" : "wrote";
    return { by, said: day && P.over[act](by?.display_name || P.over.someone, dayOf(day)), newer: Boolean(day && one.said?.on && day > one.said.on) && P.over.newer[act](one.said.by) };
  }
  const field = (name, input) => html`<label><span>${P.form[name]}</span>${input}</label>`;
  function form(client, own) {
    const bad = (...kinds) => (kinds.includes(own.problem) ? "true" : nothing), type = (key) => (event) => proposed.type(client, { [key]: event.target.value }), send = (event) => { event.preventDefault(); proposed.keep(client, own.id); };
    // Intro keeps it, as its button says. With Mayús, another line.
    const keys = (event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing) send(event); else if (event.key === "Escape") { event.preventDefault(); proposed.leave(client); } };
    return html`<form class="ok-pt-form" novalidate @submit=${send} @keydown=${keys}>
      <textarea class="ok-pt-text" rows="2" maxlength="2000" enterkeyhint="done" aria-label=${P.form.text} .value=${own.text} aria-invalid=${bad("noText", "longText")} @input=${type("text")} ${wholeBox()}></textarea>
      <div class="ok-pt-more">${field("title", html`<input type="text" maxlength="80" autocomplete="off" .value=${own.title} aria-invalid=${bad("noTitle", "longTitle")} @input=${type("title")}>`)}
        ${field("by", html`<input type="text" maxlength="80" autocomplete="off" .value=${own.by} aria-invalid=${bad("longBy")} @input=${type("by")}>`)}
        ${field("on", html`<input type="date" .value=${own.on} @input=${type("on")}>`)}</div>
      ${own.problem ? problemLine(P.problems[own.problem]) : nothing}
      <p class="ok-pt-do">${button({ label: html`${P.acts.mine}<kbd aria-hidden="true">${P.keys.enter}</kbd>`, type: "submit", variant: "primary", disabled: !proposed.decisions.can() })}${button({ label: html`${P.acts.leave}<kbd aria-hidden="true">Esc</kbd>`, click: () => proposed.leave(client) })}</p>
    </form>`;
  }
  const answer = (client, one, act, name, first) => button({ label: html`${name}<kbd aria-hidden="true">${keyOf(act)}</kbd>`, name, about: one.title, keys: keyOf(act), variant: first ? "primary" : undefined, disabled: act !== "correct" && !proposed.decisions.can(), click: () => proposed[act](client, one.id) });

  // ── One at a time ──
  function one(client, now, state) {
    const n = proposed.all(client).length, own = proposed.edit(client), mine = own?.id === now.id, doing = proposed.doing(now.id), problem = doing?.kind === "refused" ? doing.problem.kind : null, doubt = doubtOf(mine ? own : now), there = thereOf(client, now);
    return html`<header>${agentFace(me, "l")}<p><b id="ok-pt-title" tabindex="-1">${isCompany(nameOf(client)) ? P.row.title(n, nameOf(client)) : P.title(n)}</b><small>${P.from(programName(now.program, 60), momentOf(now.at, Date.now(), timeZone), n)}</small></p>${button({ label: P.later, variant: "quiet", click: () => go(false) })}</header>
      ${keyed(now.id, html`<div class="ok-pt-large ${now.over ? "is-over" : ""}" data-proposed=${now.id} data-long=${longOf(now.text)}>
        <h3 id="ok-pt-now" tabindex="-1">${now.title}</h3>
        ${now.over ? html`<div class="ok-pt-over"><small>${P.over.now}</small><p class="ok-pt-text">${now.over.title === now.title ? nothing : html`<b>${now.over.title}.</b> `}<s>${now.over.text}</s></p>${there.said ? html`<p class="ok-pt-said">${face(people.of(there.by), "l")}<span>${there.said}</span></p>` : nothing}</div>` : nothing}
        <div class="ok-pt-new">${now.over ? html`<small>${P.over.would}</small>` : nothing}${mine ? form(client, own) : html`<p class="ok-pt-text">${now.text}</p>${said(now)}`}</div>
        ${there.newer ? html`<p class="ok-pt-doubt">${there.newer}</p>` : nothing}
        ${doubt ? html`<p class="ok-pt-doubt">${doubt === "reach" && isCompany(nameOf(client)) ? P.office.reach : P.doubt[doubt]}</p>` : nothing}
        ${problem ? problemLine(P.problems[problem] ?? P.problems.down) : nothing}</div>
      ${mine ? nothing : html`<p class="ok-pt-do is-new">${state.keeps ? html`${answer(client, now, "keep", now.over ? P.acts.change : P.acts.keep, !there.newer)}${answer(client, now, "correct", P.acts.correct)}` : nothing}
        ${answer(client, now, "discard", now.over ? P.acts.stay : P.acts.discard, Boolean(there.newer))}</p>`}`)}
      <p class="ok-pt-readers">${state.keeps ? P.readers(state.readers) : P.noKeep}</p>`;
  }

  // ── The end: what nobody has written leads, with the place to write it ──
  /** What this person has half written of that client, unless it is of something else: nothing goes over that. */
  const free = (client, title) => { const own = note.of(client); return !own || own.title === title || !(own.title + own.text).trim(); };
  function lacking(client, { id, title }) {
    const own = note.of(client), mine = own?.title === title ? own : null, both = note.confirms(client);
    const keep = (sure, input) => (mine?.text.trim() ? note.save(client, sure) : input.focus());
    if (!free(client, title)) return html`<div class="ok-pt-large"><h3 id="ok-pt-now" tabindex="-1">${P.end.lacks(title)}</h3><p class="ok-pt-why">${P.end.why}</p></div><p class="ok-pt-do">${button({ label: P.missing.write, about: title, variant: "primary", click: () => note.write(client, title) })}</p>`;
    return html`<form class="ok-pt-large ok-pt-lack" novalidate @submit=${(event) => { event.preventDefault(); keep(both, event.target.querySelector("input")); }}>
      <h3 id="ok-pt-now" tabindex="-1">${P.end.lacks(title)}</h3>
      <label><span>${P.end.why}</span><input type="text" autocomplete="off" maxlength="2000" enterkeyhint="done" placeholder=${P.end.example[id]} .value=${mine?.text ?? ""} ?readonly=${mine?.saving} @input=${(event) => note.type(client, event.target.value ? { title, text: event.target.value } : { title: "", text: "" })}></label>
      ${mine?.problem ? problemLine(P.problems.down) : nothing}
      <p class="ok-pt-do">${button({ label: html`${both ? K.form.both : P.end.save}<kbd aria-hidden="true">${P.keys.enter}</kbd>`, type: "submit", variant: "primary", disabled: Boolean(mine?.saving) })}${both ? button({ label: K.form.later, disabled: Boolean(mine?.saving), click: (event) => keep(false, event.target.closest("form").querySelector("input")) }) : nothing}${note.asks(client) ? button({ label: P.end.ask, about: title, click: () => note.ask(client, title) }) : nothing}</p></form>`;
  }
  function end(client, state) {
    const all = proposed.all(client), n = (is) => all.filter((each) => each.is === is).length, gone = all.filter(({ is }) => is === "thrown"), first = state.keeps && state.missing.map((id) => ({ id, title: TITLES.get(id) })).find(({ title }) => title);
    return html`<header>${agentFace(me, "l")}<p role="status"><b id="ok-pt-title" tabindex="-1">${n("going") ? P.end.going : P.end.done(n("kept") + n("corrected"), n("corrected"), n("thrown"))}</b>${n("kept") + n("corrected") ? html`<small>${P.end.where}</small>` : nothing}</p>${button({ label: isCompany(nameOf(client)) ? P.office.close : P.end.close, variant: first ? "quiet" : "primary", click: () => go(false) })}</header>
      ${first ? keyed(first.id, lacking(client, first)) : html`<div class="ok-pt-large"><h3 id="ok-pt-now" tabindex="-1">${P.end.nothing}</h3></div>`}
      ${gone.length ? html`<ul class="ok-pt-thrown">${gone.map((each) => html`<li><span>${P.end.thrown(each.text)}</span>${state.keeps && free(client, each.title) ? button({ label: P.end.back, about: each.title, variant: "quiet", click: () => back(client, each) }) : nothing}</li>`)}</ul>` : nothing}`;
  }
  /** The server has no words of what was thrown away: from here it is a text of this person, in the place where they write. */
  function back(client, { id, title, text }) {
    note.type(client, { title, text });
    proposed.back(client, id);
    document.querySelector(".ok-known-new textarea")?.focus();
  }

  // ── The places ──
  const mark = ({ is, over }) => (is === "going" ? P.acts.undo : P.is[is === "thrown" && over ? "stays" : is]);
  /** Every one of this visit in its place, with what became of it. `whole`: with its words, where there is room for them. */
  function list(client, whole = false) {
    const open = proposed.open(client), all = proposed.all(client);
    return !all.length ? nothing : html`<ol class="ok-pt-list ${whole ? "is-whole" : ""}" aria-label=${P.all(all.length)}>${repeat(all, ({ id }) => id, (each, n) => html`<li><button type="button" aria-current=${each.id === open ? "true" : nothing} data-is=${each.is ?? nothing} ?data-over=${each.over} ?disabled=${each.is && each.is !== "going"} @click=${() => (each.is === "going" ? proposed.undo() : proposed.choose(client, each.id))}>
      <i aria-hidden="true">${n + 1}</i><b>${each.title}</b>${each.is ? html`<span>${mark(each)}</span>` : nothing}${whole ? html`<p>${each.text}</p>` : nothing}</button></li>`)}</ol>`;
  }
  /** In the place of the work of the client. */
  function stage(client) {
    drawn = client;
    const state = proposed.of(client), id = proposed.open(client), now = state.waiting?.find((each) => each.id === id);
    if (state.kind === "down") return html`<section class="ok-pt" aria-labelledby="ok-pt-title"><header><p><b id="ok-pt-title" tabindex="-1">${P.down}</b></p></header>${problemLine(P.down, html`<button type="button" @click=${() => proposed.again(client)}>${T.retry}</button>`)}</section>`;
    if (state.kind !== "ready") return html`<section class="ok-pt" aria-labelledby="ok-pt-title"><b class="ok-sr" id="ok-pt-title" tabindex="-1">${P.reading}</b>${loading()}</section>`;
    return html`<section class="ok-pt" aria-labelledby="ok-pt-title">${now ? one(client, now, state) : end(client, state)}</section>
      <div class="ok-pt-whole"><h3 class="ok-cl-h">${P.all(proposed.all(client).length)}</h3>${list(client, true)}</div>`;
  }
  /** In «Lo que sabemos», the one that is open, where it would live. */
  function here(client) {
    const id = deciding(client) && proposed.open(client), now = id && proposed.of(client).waiting.find((each) => each.id === id), own = now && proposed.edit(client), { title, text } = own?.id === id ? own : now || {};
    return now ? html`<div class="ok-pt-here"><h4>${title}</h4><p>${text}</p><small>${P.proposal}</small></div>` : nothing;
  }
  /** What is on its way, that can be taken back. */
  function going() {
    const held = proposed.decisions.held(), last = held ?? proposed.decisions.last();
    return held || last?.kind === "sending" ? { said: P.going[last.over ? { keep: "change", discard: "stay" }[last.act] : last.act](last.title), undo: held ? () => proposed.undo() : undefined, dismiss: proposed.flush } : null;
  }

  // ── What nobody has written ──
  let copied = null;
  async function copy(client) {
    try { await navigator.clipboard.writeText(P.missing.sentence(nameOf(client))); copied = client; } catch { copied = null; }
    proposed.tell();
  }
  function missing(client, extra) {
    const { kind, missing: ids = [], waiting = [], keeps } = proposed.of(client), names = ids.map((id) => TITLES.get(id)).filter(Boolean);
    if (extra) names.push(extra);
    if (kind !== "ready" || !names.length) return nothing;
    return html`<section class="ok-pt-lacks" aria-labelledby="ok-pt-lacks">
      <h4 id="ok-pt-lacks">${P.missing.title}</h4>
      <ul>${names.map((name) => html`<li>${keeps ? html`<button type="button" aria-label=${`${P.missing.write}: ${name}`} @click=${() => note.write(client, name)}><b>${name}</b><span>${icon("plus")}${P.missing.write}</span></button>` : name}</li>`)}</ul>
      ${keeps && !waiting.length && !deciding(client) ? html`<p>${P.missing.ask} <q>${P.missing.sentence(nameOf(client))}</q> ${button({ label: copied === client ? P.missing.copied : P.missing.copy, variant: "quiet", click: () => copy(client) })}</p>` : nothing}
    </section>`;
  }

  /** What opens by itself is read from its name, and never lands on its yes: a second press is not one. What is corrected, in what is wrong or in the text. */
  function follow() {
    const id = proposed.eyes(), place = document.querySelector(".ok-pt"), large = place?.querySelector(".ok-pt-large"), ended = Boolean(large) && !large.dataset.proposed, now = place?.querySelector("#ok-pt-now");
    const closes = ended && !over && document.activeElement === document.body, opens = Boolean(place) && seen !== drawn;
    over = ended;
    seen = place ? drawn : null;
    proposed.drawn(large?.dataset.proposed);
    // On a phone who the client is goes before it: whoever comes to decide begins at what they decide.
    if (opens && place.getBoundingClientRect().top > innerHeight / 4) return scrollBy({ top: place.getBoundingClientRect().top - 56 });
    if (!now || !(closes || (id && large.dataset.proposed === id))) return;
    (large.querySelector("[aria-invalid]") ?? large.querySelector("textarea") ?? now).focus({ preventScroll: true });
    // With its answers in sight, over what can be taken back.
    const { top } = place.getBoundingClientRect(), { bottom } = (place.querySelector(".ok-pt-do") ?? large).getBoundingClientRect(), said = document.querySelector(".ok-done-place > *")?.getBoundingClientRect().top || innerHeight;
    if (now.getBoundingClientRect().top < 80 || bottom > Math.min(innerHeight - 80, said)) scrollBy({ top: top - 56 });
  }
  const goesOn = goingOn();
  /** One letter for each answer, about the one that is open and only with its answers in sight. Not while it is held down, nor where somebody writes or was writing. */
  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase(), asks = event.ctrlKey || event.metaKey, place = document.querySelector(".ok-pt");
    if (!place || event.repeat || event.defaultPrevented || event.altKey || event.shiftKey || inField(event.target) || document.querySelector("dialog[open]")) return;
    if (asks) { if (key === "z" && proposed.undo()) event.preventDefault(); return; }
    const acts = place.querySelector(".ok-pt-do.is-new")?.getBoundingClientRect(), id = proposed.open(drawn), step = { arrowdown: 1, arrowup: -1 }[key];
    if (!id || !acts) return;
    if (step) {
      const free = proposed.of(drawn).waiting.filter((each) => !["held", "sending"].includes(proposed.doing(each.id)?.kind)), next = free[free.findIndex((each) => each.id === id) + step];
      // With a small window the arrows go down the page, as always.
      if (next && document.documentElement.scrollHeight <= innerHeight + 8) { event.preventDefault(); proposed.choose(drawn, next.id); }
      return;
    }
    if (!KEYS[key] || goesOn() || acts.top < 0 || acts.bottom > innerHeight || (KEYS[key] !== "discard" && !proposed.of(drawn).keeps)) return;
    event.preventDefault();
    proposed[KEYS[key]](drawn, id);
  });
  /** The link to decide them, pressed in the page of that same client, does not load it again. */
  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a[href]"), to = link && plain(event) && !event.defaultPrevented && !link.target && new URL(link.href), now = new URLSearchParams(location.search);
    if (!to || to.origin !== location.origin || to.pathname !== location.pathname || !to.searchParams.has(DECIDING) || to.searchParams.get("cliente") !== now.get("cliente")) return;
    event.preventDefault();
    go(true);
  });
  return { review: () => go(true), wholeTeam: (client) => proposed.of(client).wholeTeam === true, stage, list, here, going, missing, follow, deciding, waits: (client) => Boolean(proposed.of(client).waiting?.length) };
}
