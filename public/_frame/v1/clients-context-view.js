// OikSys frame v1 · «Lo que sabemos» in the page of a client, drawn: each text with who wrote it and who confirmed it, its form
// and its questions. What is half written and what became of each thing is decided before (clients-context.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import K from "./es-context.js";
import C from "./es-client.js";
import { firstTitle } from "./client-first.js";
import { noteLinks } from "./note-links.js";
import { isCompany } from "./known-topics.js";
import { callsOf, folderOf, marked, says, wordsOf } from "./client-model.js";
import { face, glow } from "./faces.js";
import { ask, askEnd, button, icon, linkButton, menu, problemLine } from "./work-controls.js";
import { quoted } from "./agent-reads.js";
import { dayIn, momentOf } from "./clients-context.js";
import { dayOf } from "./proposed-texts-view.js";

const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const whoOf = (person) => person?.display_name || K.someone;
// What the head of the page, and the bar of a phone with what has just been done over it, may cover.
const HEAD = 150;

/**
 * @param {{ me: string, people: ReturnType<typeof import("./people.js").createPeople>, draw: () => void, context: ReturnType<typeof import("./clients-context.js").createContext>, asked: ReturnType<typeof import("./requests-view.js").askingView>, timeZone?: string, offered: ReturnType<typeof import("./proposed-texts-view.js").proposedView>, answersUnder?: (text: object, client: string) => unknown, textsOf: (client: string) => object[], confirms: (client: string) => boolean, settled?: (client: string) => boolean, nameOf: (client: string) => string, readsOf: (client: string) => object | undefined, again: (client: string) => unknown, reads: string, denied: () => string, permissions: string | null }} o
 *   offered: what the agent of this person proposes to be known, and what nobody has written. readsOf: what the agents of this person read of the client (agent-reads.js). again: reading it again. reads: where all of it is
 *   confirms: whether they may confirm what they write. settled: whether what waits for them there has been read, which says what goes first
 *   denied: whom to ask for the permission, in words. permissions: where it is given
 * @returns {{ column: (answer: object, client: string) => unknown, follow: () => void, opened: () => void }}  `opened`: a client opens. `follow`, after drawing the page: the form opens and closes as its state says
 */
export function contextView({ me, people, draw, context, asked, timeZone, offered, answersUnder = () => nothing, textsOf, confirms, settled = () => true, nameOf, readsOf, again, reads, denied, permissions }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone);
  const saidOf = ({ said, written_by: author, written_at: at, confirmed }) => [said && K.said(said.by, dayOf(said.on)), K.wrote(whoOf(author), when(at)), confirmed && K.confirmed(whoOf(confirmed.by), when(confirmed.at))].filter(Boolean).join(" ");

  // ── The texts ──
  // Only a version returned by the page can be marked. The link carries positions, never the words.
  // With `corregir`, whoever comes to correct it finds its form open, once.
  let link, followed, corrects = null, find = { client: null, words: "" };
  const mark = (words, id = nothing) => html`<mark id=${id} tabindex=${id === nothing ? nothing : "-1"}>${words}</mark>`;
  /** Split before drawing marks, so that even a hit inside an address leaves the whole link usable. */
  function parts(text, confirmed, drawPart) {
    const parts = [];
    let left = 0;
    if (confirmed?.by?.id && confirmed.at) for (const { start, end, href, host } of noteLinks(text)) {
      if (left < start) parts.push(drawPart(text.slice(left, start), left));
      parts.push(html`<a class="ok-known-link" dir="ltr" href=${href} title=${host} target="_blank" rel="noopener noreferrer">${drawPart(text.slice(start, end), start)}</a>`);
      left = end;
    }
    if (!left) return drawPart(text, 0);
    if (left < text.length) parts.push(drawPart(text.slice(left), left));
    return parts;
  }
  function found(id, { version, title, text, confirmed }, words = [], current = false) {
    const linked = !words.length && link.get("texto") === id && Number(link.get("version")) === version;
    const start = Number(link.get("desde")), end = Number(link.get("hasta"));
    const hit = linked && Number.isInteger(start) && Number.isInteger(end) && start >= 0 && start < end && end <= text.length;
    const each = (whole) => words.length ? marked(whole, words).map(([part, is]) => is ? mark(part) : part) : whole;
    const body = (chunk, at) => {
      if (!hit || end <= at || start >= at + chunk.length) return each(chunk);
      const from = Math.max(start - at, 0), to = end - at;
      return html`${chunk.slice(0, from)}${mark(chunk.slice(from, to), start >= at ? "ok-found" : nothing)}${chunk.slice(to)}`;
    };
    // A first note may already say its first line in its title. Offsets from the search refer to the full text.
    if (current && !words.length && !hit && title === firstTitle(text)) text = text.slice(title.length).trimStart();
    const name = parts(title, confirmed, each);
    return { title: linked && !hit ? mark(name, "ok-found") : name, text: parts(text, confirmed, body), linked };
  }
  const box = (name, one, said) => html`<div class="ok-known-before"><span class="ok-quiet">${name}</span>${one.title ? html`<b>${one.title}</b>` : nothing}<span class="ok-known-text">${one.text}</span>${said ? html`<span class="ok-quiet">${said}</span>` : nothing}</div>`;
  const half = (client, id, said, own) => html`<div class="ok-known-half"><p>${said}${own.problem?.kind === "unknown" ? " " + K.half.unknown : nothing}</p>
    ${own.saving ? html`<span class="ok-quiet" role="status">${K.busy.saving}</span>` : html`${button({ label: K.acts.go, about: own.title, click: () => context.resume(client, id) })}${button({ label: K.acts.drop, about: own.title, variant: "quiet", click: () => drop(client, own) })}`}</div>`;
  /** Who said it last and which day, with their face. Their whole name and the hour are there for whoever stops on it. */
  let call = whoOf;
  function source({ said, written_by: author, written_at: at, confirmed, may = {} }) {
    const by = confirmed ? confirmed.by : author, moment = confirmed ? confirmed.at : at, day = dayIn(moment, Date.now(), timeZone), own = Boolean(me) && by?.id === me;
    return html`<p class="ok-known-by">${face(people.of(by), "s")}<span><time datetime=${moment ?? nothing} title=${own ? when(moment) : `${whoOf(by)}, ${when(moment)}`}>${confirmed ? (own ? C.known.you(day) : C.known.confirmed(call(whoOf(by)), day)) : own ? C.known.yours(day) : C.known.wrote(call(whoOf(by)), day)}</time>${confirmed ? nothing : html`, <span data-warn>${C.known.waits}</span>`}${said ? html`<small>${K.said(said.by, dayOf(said.on))}</small>` : nothing}</span></p>`;
  }
  function textOf(text, client, own, words, answers) {
    const now = found(text.id, text, words, true), { confirmed, last_confirmed: last, may = {} } = text, doing = context.busy(text.id), problem = context.problem(text.id);
    if (now.linked && link.has("corregir") && text.may?.edit) corrects = () => context.write(client, text);
    const why = problem && (typeof K.acted[problem.kind] === "string" ? K.acted[problem.kind] : (K.acted[problem.kind] ?? K.acted.down)[problem.action]);
    const quietly = [may.edit && !own && { id: "edit", label: K.acts.edit, run: () => context.write(client, text) }, may.delete && { id: "remove", label: K.acts.remove, run: () => remove(client, text) }].filter(Boolean);
    return html`<li class="ok-known" aria-labelledby="ok-k-${text.id}" aria-busy=${doing ? "true" : nothing}>
      <header><h4 id="ok-k-${text.id}" tabindex="-1">${now.title}</h4>${quietly.length && !doing ? menu({ title: text.title, items: quietly, trigger: { label: `${T.more}: ${text.title}`, icon: "dots", only: true, variant: "quiet" } }) : nothing}</header>
      ${now.text ? html`<p class="ok-known-text">${now.text}</p>` : nothing}
      ${source(text)}
      ${asked.under(text, client)}${answers}
      ${last ? box(K.before, found(text.id, { ...last, title: last.title === text.title ? "" : last.title }), K.confirmed(whoOf(last.confirmed?.by), when(last.confirmed?.at))) : nothing}
      ${why ? problemLine(why) : nothing}
      ${own ? half(client, text.id, K.half.change, own) : nothing}
      ${doing === "deleted" ? html`<p class="ok-quiet" role="status">${K.busy.deleted}</p>` : may.confirm && !confirmed ? html`<div class="ok-known-do">${button({ label: doing === "confirmed" ? K.busy.confirmed : K.acts.confirm, about: text.title, disabled: Boolean(doing), click: () => context.confirm(client, text) })}</div>` : nothing}
    </li>`;
  }
  /** The last time that an agent of this person read it. Nothing is said when none did: whoever has no agent has nothing to know. */
  function agentLine(client, written) {
    const { kind, lines: [last] = [] } = readsOf(client) ?? {};
    if (kind === "down") return problemLine(K.agent.down, html`<button type="button" @click=${() => again(client)}>${T.retry}</button>`);
    return last ? html`<p class="ok-quiet ok-known-read">${K.agent.read(quoted(last.agent.program), last, when(last.last), written)} <a href=${reads}>${K.agent.all}</a></p>` : nothing;
  }
  /** What saves a text. Whoever may confirm does both with the first button, and the other one leaves it for later. */
  const saves = (both, saving, one, later) => html`${button({ label: saving ? K.busy.saving : both ? K.form.both : one, type: "submit", variant: "primary", disabled: saving })}${both ? button({ label: K.form.later, disabled: saving, click: later }) : nothing}`;
  /** Something new, written where it is read: its name is asked for once there is something to give a name to. */
  function writing(client, first) {
    const both = confirms(client), own = context.noted(client), { title = "", text = "", saving = false, problem = null } = own ?? {}, bad = (...kinds) => (kinds.includes(problem?.kind) ? "true" : nothing);
    const send = (event) => { event.preventDefault(); if (own) context.noteSave(client, both); else event.target.closest("form").querySelector("textarea").focus(); };
    const save = saves(own && both, saving, C.known.save, () => context.noteSave(client)), away = own ? button({ label: K.acts.drop, variant: "quiet", disabled: saving, click: () => (text.trim().length > 40 ? drop(client, own) : context.drop(client, own.id)) }) : nothing;
    return html`<form class="ok-known-new" ?data-open=${own} novalidate @submit=${send} data-ok-kept>
      <textarea rows="1" aria-label=${C.known.new} placeholder=${first ? K.form.example : C.known.new} ?readonly=${saving} .value=${text} aria-invalid=${bad("noText", "longText")} @input=${(event) => context.note(client, { text: event.target.value })} @keydown=${(event) => { if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) send(event); }}></textarea>
      ${own ? html`<input type="text" autocomplete="off" aria-label=${K.form.title} placeholder=${C.known.title} ?readonly=${saving} .value=${title} aria-invalid=${bad("noTitle", "longTitle")} @input=${(event) => context.note(client, { title: event.target.value })}>` : nothing}
      ${own && problem ? why(own) : nothing}
      ${own && both ? [save, away] : [away, save]}
    </form>`;
  }
  // The one that somebody waits for goes first, and the others in the order in which they were written. From then on each one keeps its
  // place while the client is open: what somebody else writes or asks meanwhile goes after, and no button takes the place of another one.
  let order = null;
  function inOrder(client, texts, answers) {
    const there = new Map(texts.map((one) => [one.id, one])), placed = new Set(order ?? []);
    const ids = [...(order ?? []).filter((id) => there.has(id)), ...texts.map(({ id }) => id).filter((id) => !placed.has(id)).sort((a, b) => Boolean(answers.get(b).length) - Boolean(answers.get(a).length))];
    if (order || settled(client)) order = ids;
    return ids.map((id) => there.get(id));
  }
  // In the office the title comes first. The same saved half and version checks as in the client column.
  function officeNote(client, own) {
    const t = C.office, { title = "", text = "", saving = false, problem } = own ?? {};
    const bad = (...kinds) => kinds.includes(problem?.kind) ? "true" : nothing;
    const close = () => { find.closed = true; find.writing = false; draw(); document.querySelector(".ok-office-top > .is-primary")?.focus(); };
    const send = (event) => {
      event.preventDefault();
      if (!title.trim()) return event.target.closest("form").querySelector("input").focus();
      if (!text.trim()) return event.target.closest("form").querySelector("textarea").focus();
      context.noteSave(client, confirms(client));
    };
    const keys = (event) => {
      if (event.isComposing || saving) return;
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "Enter" && event.target.tagName === "TEXTAREA" && !event.shiftKey && matchMedia("(hover: hover)").matches) send(event);
    };
    return html`<form class="ok-office-new ok-known-new" data-ok-kept novalidate @submit=${send} @keydown=${keys}>
      <label>${t.title}<input autocomplete="off" enterkeyhint="next" placeholder=${t.about} .value=${title} ?readonly=${saving} aria-invalid=${bad("noTitle", "longTitle")} @keydown=${next} @input=${(event) => context.note(client, { title: event.target.value })}></label>
      <label>${t.text}<textarea rows="2" placeholder=${t.how} .value=${text} ?readonly=${saving} aria-invalid=${bad("noText", "longText")} @input=${(event) => context.note(client, { text: event.target.value })}></textarea></label>
      ${problem ? why(own) : nothing}
      <div class="ok-known-do">${saves(confirms(client), saving, C.known.save, () => context.noteSave(client))}
        ${button({ label: html`${t.close} <kbd aria-hidden="true">${t.escape}</kbd>`, click: close, keys: "Escape", disabled: saving })}
        ${own ? button({ label: K.acts.drop, variant: "quiet", disabled: saving, click: () => { find.writing = false; drop(client, own); } }) : nothing}
        <p>${offered.wholeTeam(client) ? `${t.team}. ` : nothing}${t.secret}</p></div>
    </form>`;
  }

  // Clearing an incoming office search also clears the address, so reloading keeps the short list open.
  function findWords(value) {
    find.words = value;
    if (!value.trim() && find.hash && new URLSearchParams(find.hash.slice(1)).has("q")) {
      history.replaceState(history.state, "", location.pathname + location.search);
      find.hash = "";
    }
  }

  function column(answer, client, extra = nothing, firstWriter = null) {
    link = new URLSearchParams(location.search);
    const top = html`<h3 class="ok-cl-h" id="ok-b-context" tabindex="-1">${K.name}</h3>`;
    if (answer.kind === "denied") return html`<div class="ok-cl-scroll">${top}${quiet(denied())}${permissions ? html`<div class="ok-known-do">${linkButton({ label: K.denied.open, href: permissions })}</div>` : nothing}</div>`;
    call = callsOf((answer.texts ?? []).flatMap((one) => [one.written_by, one.confirmed?.by]).map((one) => one?.display_name));
    const office = isCompany(nameOf(client)), hash = office ? location.hash : "";
    if (find.client !== client || find.hash !== hash) { find = { client, hash, words: new URLSearchParams(hash.slice(1)).get("q") ?? "" }; order = null; }
    const { texts, writes, deleted: [gone] } = answer, noted = context.noted(client), halves = context.halves(client), loose = [...halves].filter(([id]) => !texts.some((one) => one.id === id) && id !== noted?.id), first = !texts.length && !loose.length && !asked.waits(client) && !offered.waits(client);
    const query = find.words.trim(), words = wordsOf(query), answers = new Map(texts.map((one) => [one.id, answersUnder(one, client)])),
      all = office ? [...texts].reverse() : inOrder(client, texts, answers), shown = words.length ? all.filter((one) => says(one, words)) : all, asks = asked.button(client, first && !writes && !office && !query, query);
    const list = html`<ul class="ok-knowns">${repeat(shown, ({ id }) => id, (text) => textOf(text, client, halves.get(text.id), words, answers.get(text.id)))}</ul>`;
    const search = html`<label class="ok-cl-find">${icon("search")}<input type="search" aria-label=${office ? C.office.find : C.known.find} placeholder=${office ? C.office.example : C.known.example} autocomplete="off" spellcheck="false" .value=${find.words} @input=${(event) => { findWords(event.target.value); draw(); }}></label>`;
    const beside = html`<div class="ok-known-search">${search}${office && words.length && !shown.length ? nothing : asks}</div>`;
    const after = html`${loose.map(([id, own]) => half(client, id, K.half.new(own.title.trim()), own))}
      ${asked.own(client)}
      ${firstWriter ? nothing : asked.alone(client)}
      ${firstWriter ? nothing : offered.missing(client, !office && !folderOf(texts) ? C.folder : null)}
      ${gone ? quiet(K.deleted(whoOf(gone.by), when(gone.at))) : nothing}
      ${agentLine(client, texts.length > 0)}`;
    if (office) {
      const t = C.office, few = texts.length > 0 && texts.length <= 6 && !query;
      if (noted?.saving) find.writing = false;
      const add = () => {
        find.writing = true;
        find.closed = false;
        findWords("");
        if (!noted && query) context.note(client, { title: query[0].toUpperCase() + query.slice(1) });
        draw();
        const form = document.querySelector(".ok-office-new");
        form?.scrollIntoView({ block: "nearest" });
        form?.querySelector(noted?.title || query ? "textarea" : "input")?.focus();
      };
      return html`<header class="ok-office-top" ?data-few=${few}>${top}${few ? nothing : beside}${writes ? button({ label: noted && find.closed ? K.acts.go : t.add, icon: "plus", variant: "primary", click: add }) : nothing}${few ? asks : nothing}</header>
        <div class="ok-cl-scroll" ?data-few=${few}>
          ${writes && (find.writing || (noted && !find.closed)) ? officeNote(client, noted) : nothing}
          ${words.length && !shown.length ? html`<div class="ok-office-none" role="status"><b>${t.none(query)}</b><div class="ok-known-do">${asked.button(client, true, query, t.ask)}${writes ? button({ label: noted ? K.acts.go : t.write, click: add }) : nothing}</div></div>` : nothing}
          ${!texts.length && !words.length ? html`<div class="ok-office-empty"><h4>${t.empty}</h4><p>${t.fills(offered.wholeTeam(client))}</p>${asked.first(client)}</div>` : nothing}
          ${offered.here(client)}${list}${extra}${asked.talks(client)}${after}
        </div>`;
    }
    return html`<div class="ok-cl-scroll">${asked.talks(client)}${top}${offered.here(client)}
      ${texts.length || query ? beside : asks ? html`<div class="ok-known-do">${asks}</div>` : nothing}
      ${list}
      ${words.length && !shown.length ? html`<p class="ok-cl-nothing" role="status">${C.known.none(find.words.trim())}${writes ? " " + C.known.write : ""}</p>` : nothing}
      ${first ? html`<div class="ok-known-first"><h4>${K.empty.title}</h4><p>${writes ? K.empty.write : K.empty.read}</p></div>` : nothing}
      ${after}</div>
    ${writes ? firstWriter ?? writing(client, first) : nothing}`;
  }

  // ── The questions ──
  const question = ({ title, text, one, yes, run }) => ask({ title, text, body: (close) => html`${box(one.title, { text: one.text }, "")}${askEnd(close, button({ label: yes, variant: "primary", click: () => { close(); run(); } }))}` });
  const remove = (client, text) => question({ title: K.remove.title(text.title), text: `${K.remove.text} ${context.halves(client).has(text.id) ? K.remove.half + " " : ""}${K.remove.secret}`, one: { title: nameOf(client), text: text.text }, yes: K.remove.yes, run: () => context.remove(client, text) });
  const drop = (client, own) => question({ title: K.drop.title, one: own, yes: K.drop.yes, run: () => context.drop(client, own.id) });

  // ── The form ──
  let form = null, shown = null, said = null, wrong = null;
  function why({ problem, theirs }) {
    if (!problem) return nothing;
    const words = K.problems[problem.kind] ?? K.problems.down;
    // An answer that somebody approved was written before, maybe by another person: each one is said with their own hour.
    if (problem.kind === "changed") return html`${problemLine(words(theirs ? saidOf(theirs) : ""), nothing, "ok-known-problem")}${theirs ? box(K.problems.now, theirs, K.problems.over) : nothing}`;
    return problemLine(typeof words === "function" ? words(problem.over) : words, problem.kind === "gone" ? html`<button type="button" @click=${() => context.anew()}>${K.form.another}</button>` : nothing, "ok-known-problem");
  }
  // The keyboard says «siguiente» in the title: it goes on to the text, and does not save.
  const next = (event) => { if (event.key !== "Enter" || event.isComposing) return; event.preventDefault(); event.target.form.querySelector("textarea").focus(); };
  function fields(close) {
    const { client, id, version, title, text, problem, theirs, saving, careful } = shown, before = textsOf(client).find((one) => one.id === id), own = confirms(client), both = own && !careful, bad = (...kinds) => (kinds.includes(problem?.kind) ? "true" : nothing);
    // With both buttons, they say it themselves.
    const about = both ? nothing : before?.confirmed ? K.form.about.confirmed : own ? K.form.about.you : K.form.about.other;
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); context.save(both); }}>
      <label><span>${K.form.title}</span><input type="text" autocomplete="off" enterkeyhint="next" ?autofocus=${!title} ?readonly=${saving} .value=${title} placeholder=${K.form.exampleTitle} aria-invalid=${bad("noTitle", "longTitle")} aria-describedby=${problem ? "ok-known-problem" : nothing} @keydown=${next} @input=${(event) => context.type({ title: event.target.value })}></label>
      <label><span>${K.form.text}</span><textarea rows="6" ?autofocus=${Boolean(title)} ?readonly=${saving} .value=${text} placeholder=${K.form.example} aria-invalid=${bad("noText", "longText")} aria-describedby=${problem ? "ok-known-problem" : nothing} @input=${(event) => context.type({ text: event.target.value })}></textarea></label>
      ${why(shown)}
      <p class="ok-quiet">${about} ${K.form.keeps}</p>
      <div class="ok-ask-end">${button({ label: T.close, click: close })}${saves(both, saving, theirs && version ? K.form.mine : K.form.save, () => context.save())}</div>
    </form>`;
  }
  function follow() {
    if (corrects) {
      const write = corrects;
      corrects = null;
      link.delete("corregir");
      history.replaceState(null, "", `${location.pathname}?${link}`);
      return write();
    }
    const now = context.form();
    const match = document.getElementById("ok-found");
    if (!now && match && followed !== match) {
      followed = match;
      match.focus({ preventScroll: true });
      match.scrollIntoView({ block: "center" });
      const whole = match.closest(".ok-known");
      if (whole) glow(whole);
    }
    if (now) {
      shown = now;
      if (form) form.draw();
      else {
        // It says that it has closed a moment later, when another one may be open.
        const own = form = ask({ title: () => (shown.version ? K.form.edit(shown.was.title) : K.form.new(nameOf(shown.client))), body: fields, closed: () => { if (form === own) { form = null; context.close(); } } });
      }
      if (now.problem && now.problem !== said) {
        const dialog = document.querySelector(".ok-ask:has([data-ok-kept])"), field = dialog?.querySelector("[aria-invalid]");
        field ? field.focus() : dialog?.querySelector("#ok-known-problem")?.scrollIntoView({ block: "nearest" });
      }
      said = now.problem;
    } else if (form) { const own = form; form = said = null; own.close(); }
    // What is wrong with something new is said beside it, and its field is where they go on.
    const { problem = null } = context.noted(find.client) ?? {};
    if (problem && problem !== wrong) document.querySelector(".ok-known-new [aria-invalid]")?.focus();
    wrong = problem;
    const eyes = document.getElementById(context.eyes() ?? "");
    eyes?.focus({ preventScroll: true });
    // The whole text, down to «Confirmar»: what has just been saved is not finished yet. Of a long one, its end.
    const whole = eyes?.closest(".ok-known") ?? eyes, long = whole?.offsetHeight > innerHeight - 2 * HEAD, seen = long ? whole.lastElementChild : whole;
    // What is in sight already stays where it is.
    const { top = 0, bottom = 0 } = seen?.getBoundingClientRect() ?? {};
    if (seen && (top < HEAD || bottom > innerHeight - HEAD)) seen.scrollIntoView({ block: long ? "end" : "center" });
  }
  return { column, follow, why, agentLine, opened: () => { order = null; find = { client: null, words: "" }; } };
}
