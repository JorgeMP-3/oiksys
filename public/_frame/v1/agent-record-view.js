// OikSys frame v1 · what each agent has done, drawn: in the record of Administración and in Mi perfil. What nobody knows goes first and large; then which
// clients each agent consulted, a logo for each one and day; and each change that it proposed, with who said yes apart from whether it was done.
// What it means is in agent-record.js and the style in agent-record.css.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { chosenOf, consulted, counted, doubtOf, marksOf, saidOf, shownDays, told, whatOf } from "./agent-record.js";
import { quoted } from "./agent-reads.js";
import { agentFace, face, logo } from "./faces.js";
import { icon } from "./work-controls.js";
import { datedDay, longDay, longMoment } from "./work-dates.js";
import D from "./es-agent-record.js";

// The days that go side by side, the agents and the changes that are there without asking for more, and the marks that can still be counted.
const DAYS = 5, AGENTS = 8, CHANGES = 12, MARKS = 24;
const two = (n) => String(n).padStart(2, "0"), dayOf = (at) => `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
const hour = (iso) => new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
/** «hoy», «ayer, martes 29 de diciembre», as it goes inside a sentence. */
const said = (day) => longDay(day).replace(/^hoy, .*/, "hoy");
/** «mar 29»: in thirty days no number is there twice, or almost. */
const shortDated = (day) => datedDay(day).split(" ").slice(0, 2).join(" ");
const first = (text) => text.replace(/^./, (letter) => letter.toUpperCase());
// What is only of the person who looks has no client: in its place there is the program where it was. `client`: as `recordView` has it.
const SIGNS = { mail: "mail" }, placeOf = (one, client, size) => (one.program ? html`<span class="ok-logo is-${size ?? "m"} ok-rec-app" aria-hidden="true">${icon(SIGNS[one.program] ?? "chat")}</span>` : logo(client(one), size));
const marks = (all) => all.map((mark) => html`<i data-mark=${mark}>${mark === "doubt" ? "?" : nothing}</i>`);

/**
 * It draws `(reads, o)`, and keeps what is only of the screen: which logo is open, which days, and what is looked for.
 * @param {{ redraw: () => void, client: (one: { id: string, name: string }) => object, person: (one: { id?: string, name: string } | null) => object, details?: Function, collapse?: Function }} o
 *   client, person: with the logo and the photo, once they are known
 */
export function recordView({ redraw, client, person, details, collapse }) {
  let back = 0, picked = null, tone = "all", text = "", wholeAgents = false, wholeChanges = false;
  const set = (change) => () => { change(); redraw(); };

  /**
   * @param {ReturnType<typeof import("./agent-reads.js").readsOf>} reads
   * @param {{ own?: { id?: string, name: string }, apart?: Set<string>, called: (agent: object) => string, open?: (id: string) => void, card?: unknown }} o
   *   own: whoever looks, when it is all of theirs. apart: the agents that need their name to be told from another one. open: to see one alone. card: that one
   */
  return (reads, { own = null, apart = new Set(), called, open = null, card = null }) => {
    const alone = Boolean(card), t = own ? D.own : alone ? { ...D.everybody, ...D.card } : D.everybody, title = (words) => (own ? html`<h3 class="ok-rec-h">${words}</h3>` : html`<h2 class="ok-rec-h">${words}</h2>`);
    const whose = (one) => (own ? D.yours : D.whose(one.person?.name)), who = (one) => (own ? null : one.person?.name ?? ""), faceOf = (one) => person(own ?? one.person ?? { name: "" });
    const read = consulted(reads), changes = reads.changes.lines, doubt = alone ? null : doubtOf(changes);

    function lead() {
      const { one, clients, count } = doubt, words = { change: one.change, personal: one.personal, clients: clients.map(({ name }) => name), count, to: one.to?.name };
      return html`<section class="ok-rec-lead"><div class="ok-rec-many" role="img" aria-label=${one.clients.map((each) => `${each.name}: ${D.marks(each)}`).join(". ")}>
          ${one.clients.filter((each) => each.unknown || one.clients.length <= 3).slice(0, 3).map((each) => html`<div>${placeOf(each, client, "l")}<span>${marks(marksOf(each).slice(0, MARKS))}</span></div>`)}</div>
        <div>${own ? html`<h3 class="ok-rec-say">${D.doubt(words)}</h3>` : html`<h2 class="ok-rec-say">${D.doubt(words)}</h2>`}
          <p class="ok-rec-who">${agentFace(faceOf(one), "l")}<span>${one.personal ? D.prepared(one.change) : D.proposed(who(one))}<small>${D.yes.yes(who(one))} ${longMoment(one.yes)}</small></span></p>
          ${one.personal ? html`<p>${D.check(one.change, one.app.name)}</p>` : nothing}
          ${one.href ? html`<p><a class="ok-btn is-primary" href=${one.href}>${D.look(one.change, count)}</a></p>` : nothing}</div></section>`;
    }

    function table() {
      const today = dayOf(new Date()), { days, before, after } = shownDays(read.days, today, DAYS, back);
      const rows = wholeAgents ? read.rows : read.rows.slice(0, AGENTS), cells = rows.flatMap((row) => days.flatMap((day) => (row.days.get(day) ?? []).map((cell) => ({ row, day, cell, key: [row.agent.id, day, cell.client.id].join() }))));
      const now = cells.find(({ key }) => key === picked) ?? cells.toSorted((a, b) => Date.parse(b.cell.at) - Date.parse(a.cell.at))[0];
      const button = ({ cell, day, key }) => html`<button type="button" aria-pressed=${String(key === now.key)} aria-label=${D.cell(cell.client.name, said(day), hour(cell.at))} @click=${set(() => { picked = key; })}>${placeOf(cell.client, client)}<time datetime=${cell.at}>${hour(cell.at)}</time></button>`;
      return html`<section class="ok-rec-read"><header>${title(t.read)}<p>${own ? D.own.seen(cells.some(({ cell }) => !cell.client.program), cells.some(({ cell }) => cell.client.program)) : `${D.logos} ${t.note}`}</p></header>
        <table><thead><tr><td></td>${days.map((day) => html`<th scope="col" ?data-today=${day === today}>${day === today ? D.today : shortDated(day)}</th>`)}</tr></thead>
          <tbody>${repeat(rows, (row) => row.agent.id, (row) => html`<tr><th scope="row"><span class="ok-rec-who">${agentFace(faceOf(row), "l")}<span>${open && !alone ? html`<button type="button" class="ok-rec-open" data-agent=${row.agent.id} @click=${() => open(row.agent.id)}>${whose(row)}</button>` : whose(row)}${apart.has(row.agent.id) ? html`<small>${called(row.agent)}</small>` : nothing}</span></span></th>
            ${days.map((day) => { const own = cells.filter((one) => one.row === row && one.day === day); return html`<td data-day=${day === today ? D.today : datedDay(day)} ?data-today=${day === today} ?data-empty=${!own.length}>${own.map(button)}</td>`; })}</tr>`)}</tbody></table>
        ${read.rows.length > rows.length || before || after ? html`<p class="ok-rec-turn">${before ? html`<button type="button" class="ok-btn" @click=${set(() => { back += 1; picked = null; })}>${D.before}</button>` : nothing}${after ? html`<button type="button" class="ok-btn" @click=${set(() => { back -= 1; picked = null; })}>${D.after}</button>` : nothing}
          ${read.rows.length > rows.length ? html`<button type="button" class="ok-btn" @click=${set(() => { wholeAgents = true; })}>${D.every(read.rows.length)}</button>` : nothing}</p>` : nothing}
        ${now ? html`<p class="ok-rec-said" role="status"><b>${D.picked.of(whose(now.row), now.cell.client.name, said(now.day))}</b> ${now.cell.parts.map(sentence).join(" ")} ${[...new Set(now.cell.parts.filter((part) => part.app).map((part) => (part.read ? D.askedOwn : D.asked(part.app.id))))].join(" ")}</p>` : nothing}
        ${read.cut ? html`<p class="ok-rec-more">${t.older}</p>` : nothing}</section>`;
    }
    const p = D.picked, sentence = (part) => (part.app ? p.at(part.purpose ?? part.app.name, part.times, hour(part.at)) : part.known && part.questions ? p.both(part.known, part.questions, hour(part.at)) : part.known ? p.at(p.known, part.known, hour(part.at)) : p.at(part.questions > 1 ? p.questions : p.question, part.questions, hour(part.at)));

    const words = (one) => [whatOf(one), one.app.name, whose(one), one.person?.name, one.agent.program, ...one.clients.map(({ name }) => name)].join(" ");
    function row(one) {
      const { yes, result } = told(one), said = saidOf(one, longMoment, who(one)), all = marksOf(counted(one)), names = one.clients.map(({ name }) => name), answered = ["yes", "no"].includes(yes.what);
      const when = first(longMoment(one.prepared)), more = own && details?.(one, said.what, when);
      return html`<li data-tone=${result.tone} data-state=${one.state} ?data-can-open=${!!more?.click} ?data-open=${more?.open} @click=${more?.click ?? nothing}>${agentFace(faceOf(one), "l")}
        <div class="ok-rec-what"><b>${one.href ? html`<a href=${one.href}>${said.what}</a>` : said.what}</b><small><time datetime=${one.prepared}>${said.changed ?? when}</time>${apart.has(one.agent.id) ? html` · ${called(one.agent)}` : nothing}</small>${more?.note ? html`<small>${more.note}</small>` : nothing}</div>
        <div class="ok-rec-of">${one.clients.slice(0, 4).map((each) => placeOf(each, client))}<span>${own && one.personal && one.app.id === "mail" ? html`<b>${D.own.mail}</b>` : names.length ? D.list(names) : D.own.lost}${one.personal ? html`<small>${D.own.alone}</small>` : nothing}</span></div>
        <div class="ok-rec-yes" data-answered=${String(answered)}>${answered ? face(faceOf(one), "l") : html`<span class="ok-rec-nobody" aria-hidden="true"></span>`}<span><b>${said.yes}</b><small>${said.when}</small></span></div>
        <div class="ok-rec-end"><span class="ok-rec-marks" ?data-one=${all.length === 1} aria-hidden="true">${all.length <= MARKS ? marks(all) : nothing}</span><b>${said.result}</b></div>${more?.content ?? nothing}</li>`;
    }
    function asked() {
      const found = chosenOf(changes, { tone, text }, words), shown = wholeChanges || text ? found : found.slice(0, CHANGES);
      return html`<section class="ok-rec-asked"><header>${title(t.asked)}<div class="ok-rec-tones" role="group" aria-label=${D.which}>${Object.entries(D.tones).map(([id, label]) => html`<button type="button" aria-pressed=${String(tone === id)} @click=${set(() => { tone = id; collapse?.(); })}>${label}</button>`)}</div></header>
        ${read.rows.length ? nothing : html`<p class="ok-rec-more">${own && changes.some((one) => one.personal) ? D.own.apart : t.note}</p>`}
        <label class="ok-rec-search">${icon("search")}<input type="search" autocomplete="off" aria-label=${D.searchName} placeholder=${D.search} .value=${text} @input=${(event) => { text = event.target.value; collapse?.(); redraw(); }}></label>
        ${shown.length ? html`<ul>${repeat(shown, (one) => one.id, row)}</ul>` : html`<p class="ok-rec-more" role="status">${D.noMatch}</p>`}
        ${found.length > shown.length ? html`<p class="ok-rec-turn"><button type="button" class="ok-btn" @click=${set(() => { wholeChanges = true; })}>${D.all(found.length)}</button></p>` : nothing}
        ${reads.changes.total > changes.length ? html`<p class="ok-rec-more">${t.older}</p>` : nothing}</section>`;
    }
    const parts = [changes.length ? asked() : nothing, read.rows.length ? table() : nothing];
    return html`<div class="ok-rec"><div class="ok-rec-in" ?data-lead=${Boolean(doubt) || alone} ?data-both=${parts.every((part) => part !== nothing)} data-first=${doubt ? "read" : "asked"}>${doubt ? lead() : alone ? card : nothing}${doubt ? parts.toReversed() : parts}</div></div>`;
  };
}

/** One agent alone, for whoever administers. `one`: as the connector knows it, or null when it does not say. `waits`: it has not been asked yet. */
export const agentCard = ({ agent, who, one, waits, may, moment, close, end }) => {
  const k = D.card, line = (name, text) => html`<div><dt>${name}</dt><dd>${text}</dd></div>`, more = (text) => html`<p class="ok-rec-more">${text}</p>`;
  return html`<section class="ok-rec-lead is-one" aria-busy=${waits ? "true" : nothing}>${agentFace(who, "l")}<div><p><button type="button" class="ok-rec-open" id="ok-rec-back" @click=${close}>${k.back}</button></p>
    <h2 class="ok-rec-say">${D.whose(who.name)}</h2>
    <dl>${line(k.program, quoted(agent.program))}${one?.connected ? html`${line(k.may, may)}${one.since ? line(k.since, k.from(moment(one.since))) : nothing}${line(k.last, one.last ? first(moment(one.last)) : k.never)}` : nothing}</dl>
    ${one?.connected ? html`<p><button type="button" class="ok-btn" @click=${end}>${k.end}</button></p>${more(k.after(who.name))}` : waits ? nothing : more(one ? k.ended : k.unknown)}</div></section>`;
};
