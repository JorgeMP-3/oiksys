// OikSys frame v1 · a list of changes that an agent has prepared (proposals-model.js), as what leads Inicio: everything that would be done, by client,
// one yes for all of it, how it goes and what became of each thing. Its styles are in proposals.css.
import { html, nothing } from "./lib/lit-html.js";
import { button, closeButton, icon, problemLine } from "./work-controls.js";
import { firstLetter } from "./first-letter.js";
import { mailReply, replyResult } from "./mail-reply.js";
import { outsideMessage } from "./outside-message.js";
import { ownWords } from "./own-words.js";
import { momentOf } from "./clients-context.js";
import { longDay, namedDay } from "./work-dates.js";
import { agentFace, face, logo } from "./faces.js";
import { apartIn, callsAll, callsIn, dayOf, rewordedIn, whyOf, withdrawnIn } from "./proposals-model.js";
import PAGES from "./pages.js";
import T, { kindOf, letterKind, messageKind } from "./es-proposals.js";

const said = (one, program) => (typeof one === "function" ? one(program) : one);
const monthOf = new Intl.DateTimeFormat("es-ES", { month: "short", timeZone: "UTC" });
const DAY = 86_400_000;
// Intro from another place of the page, that was meant for what was there before, is not a yes to what has just come. Nor is the second press of a double click.
const NEW = 900;
/** The words of a line that whoever asks wrote whole in bold, without its marks. */
const wholeBold = (line) => /^\*\*([^*]+)\*\*\s*$/.exec(line)?.[1];

/** A text with the words that are not the same for the other clients marked: nobody has to compare eight lines by eye. */
const compared = (text, others) => (others.length ? apartIn(text, others).map((one) => (one.apart ? html`<mark class="ok-apart">${one.text}</mark>` : one.text)) : text);

/**
 * @param {{ changes: ReturnType<typeof import("./proposals-model.js").createChanges>, me?: object, timeZone?: string, close: () => void }} o
 *   me: whose agent it is, for their face
 */
export function changesView({ changes, me = null, timeZone, close }) {
  const copied = new Set();
  let fresh = { what: "", since: 0 };
  const press = (run) => (event) => { if (event.detail > 1 || !event.detail && document.activeElement !== event.currentTarget && performance.now() - fresh.since < NEW) return; run(); };
  const key = (name) => html`<kbd aria-hidden="true">${name}</kbd>`;
  /** The button that leads: Intro presses it from anywhere in the page (home-view.js). */
  const main = (label, run, disabled = false) => html`<button type="button" class="ok-btn is-primary" data-ok-main="does" ?disabled=${disabled} @click=${press(run)}>${label}${key("Intro")}</button>`;
  const second = (label, run, disabled = false) => button({ label, disabled, click: press(run) });
  /** Where a permission of their agent is given again. */
  const permits = () => html`<a class="ok-btn" href=${PAGES.perfil + "?ver=agente"}>${T.permits}</a>`;
  const until = (yes) => { const at = new Date(Date.parse(yes) + DAY), day = (date) => new Intl.DateTimeFormat("sv-SE", { timeZone }).format(date); return `${namedDay(day(at), new Date()) || longDay(day(at))} a las ${new Intl.DateTimeFormat("es-ES", { timeZone, hour: "2-digit", minute: "2-digit" }).format(at)}`; };
  const leaf = (due) => { const date = new Date(due + "T12:00:00Z"); return html`<span class="ok-date" aria-hidden="true"><i>${monthOf.format(date)}</i><strong>${date.getUTCDate()}</strong></span>`; };

  /** What is in one sheet, one row for each thing: `part` is where it is done, and `n` which one of it. */
  const rowsOf = (parts) => parts.flatMap((part) => (part.items ?? []).map((item, n) => ({ item, n, part, what: part.outcome?.[n] ?? null, gone: part.without.filter((one) => one.kind === "person" && one.item === n) })));

  /** The state of one thing, once there is a yes: a word at the side, and under its name what to do about it. */
  function stands({ part, what, n }, list, going) {
    const kind = kindOf(list.operation, list.for_you), [word, hint] = kind.outcomes[what ?? "none"], over = ["done", "stopped"].includes(part.state);
    if (what === "done") return { state: "done", word };
    if (over || what && what !== "none") return { state: what ?? "none", word, hint: [hint, kind.each && part.state === "stopped" && !rewordedIn(list) ? whyOf(list.operation, part.reason, list) : ""].filter(Boolean).join(". ") };
    if (going !== part) return { state: "next", word: T.states.next };
    const first = part.outcome ? part.outcome.findIndex((one) => one === "none") : part.made;
    return part.reason ? { state: "next", word: T.states.missing } : n === first ? { state: "now", word: part.state === "stopping" ? T.states.stopping : T.states.waiting } : { state: "next", word: T.states.next };
  }
  /** Who will have it: their faces, or an empty place when nobody can. What has nobody by its nature has a box to be ticked. */
  const signOf = ({ item, what }, kind) => (item.who.length ? html`<span class="ok-changes-who">${item.who.slice(0, 3).map((who) => face(who, "l"))}</span>`
    : kind.each || kind.app ? html`<span class="ok-changes-tick" ?data-on=${what === "done"} aria-hidden="true">${icon(kind.app ? kind.icon : "check")}</span>` : html`<span class="ok-changes-empty" aria-hidden="true"></span>`);
  /** The step in strong ink, and the piece that all of them are of in a softer one. */
  function titleOf(title, piece, others) {
    const end = " · " + piece, cut = piece && title.endsWith(end) && !others.some((other) => other !== title) ? title.length - end.length : null;
    return html`<b><bdi>${cut === null ? compared(title, others) : html`${title.slice(0, cut)}<i>${title.slice(cut)}</i>`}</bdi></b>`;
  }

  /** Everything of one client. `list` is the whole one, and `others` what the rest of the clients would have. `reads`: nothing has begun, and what would be done is read. */
  function sheet(parts, list, { reads: waits, going, others, logoOf, off }) {
    const kind = kindOf(list.operation, list.for_you), [{ client, text, without }] = parts, rows = rowsOf(parts), things = parts.reduce((n, one) => n + one.things, 0), made = parts.reduce((n, one) => n + one.made, 0), whole = !waits && made === things && parts.every(({ state, outcome }) => state === "done" && outcome?.every((what) => what === "done"));
    const days = new Set(rows.map(({ item }) => item.due)), [due] = days.size === 1 ? days : [null], alike = others.filter((one) => one.length === rows.length), piece = rows[0]?.item.title;
    const apart = (n, of) => alike.map((one) => of(one[n].item)), changed = (n) => apart(n, (item) => item.due).some((day) => day !== rows[n].item.due), marked = (what, is) => (is ? html`<mark class="ok-apart">${what}</mark>` : what);
    const stopped = !kind.each && parts.find((one) => ["stopped", "stopping"].includes(one.state)), rest = without.filter((one) => one.kind !== "person" || !rows[one.item]);
    const many = T.many(things, kind.things(things)), said_ = !waits ? kind.made(made, things) : due ? html`${many}, ${marked(`para ${dayOf(due)}`, changed(0))}` : kind.app ? "" : html`${many}${days.size === 1 ? html`, ${marked(T.noDay.toLowerCase(), changed(0))}` : nothing}`;
    return html`<section class="ok-changes-sheet" data-state=${waits ? "prepared" : whole ? "done" : stopped ? "stopped" : "waiting"}>
      <header>${client ? logo({ name: client.name, logo: logoOf(client) }) : html`<span class="ok-changes-empty" aria-hidden="true"></span>`}<div><h3>${client ? html`<bdi>${client.name}</bdi>` : kind.app ?? T.hidden}</h3>${said_ === "" ? nothing : html`<p>${said_}</p>`}</div>${due ? leaf(due) : nothing}</header>
      ${list.words ? ownWords(list, kind, changes, off) : rows.length ? html`<ol>${rows.map((one, i) => {
        const { item, gone, n } = one, how = waits ? null : stands(one, list, going), names = item.who.map(({ name }) => name), alone = gone.map(({ name }) => T.without.person(name)).join(". ");
        const about = [
          names.length ? (kind.to ? kind.to(T.list(names)) : T.list(names)) : kind.each || kind.app ? "" : html`<em>${T.nobody}.</em>`,
          alone, item.labels.length ? T.labelled(item.labels) : "", item.was !== undefined ? T.moves(item.was && dayOf(item.was), dayOf(item.due)) : days.size > 1 ? marked(item.due ? T.until(dayOf(item.due)) : T.noDay, waits && changed(i)) : "",
        ].filter(Boolean), line = how?.hint ? how.hint : about.map((what, at) => html`${at ? (names.length || at > 1 || !alone ? " · " : " ") : ""}${what}`);
        return html`<li data-state=${how?.state ?? nothing}>${signOf(one, kind)}<div>${titleOf(item.title, n || kind.each ? piece : "", apart(i, (other) => other.title))}${about.length || how?.hint ? html`<small>${line}</small>` : nothing}${waits ? item.notes.map((note) => html`<small><em>${note}</em></small>`) : nothing}</div>${how ? html`<span class="ok-changes-how">${how.state === "done" ? icon("check") : nothing}${how.word}</span>` : nothing}</li>`;
      })}</ol>` : nothing}
      ${(waits || withdrawnIn(list)) && text && !list.words ? html`<p class="ok-changes-text">${compared(text, alike.map(([{ part }]) => part.text ?? ""))}</p>` : nothing}
      ${waits && rest.length ? html`<div class="ok-changes-left"><h4>${kind.compares ? T.without.name : T.without.other}</h4><ul>${rest.map((one) => html`<li>${T.without[one.kind](one.name ?? one.count)}</li>`)}</ul></div>` : nothing}
      ${stopped && !rewordedIn(list) ? html`<p class="ok-changes-why">${whyOf(list.operation, stopped.reason, list)}</p>` : nothing}
    </section>`;
  }
  /** What is drawn for each client. The parts of the same one follow each other. */
  const byClient = (parts) => parts.reduce((all, one) => { const last = all.at(-1); if (last && last[0].client?.id === one.client?.id) last.push(one); else all.push([one]); return all; }, []);
  /** How many are not there, and what a person would tell their agent so that it prepares only those. */
  function missing(row) {
    const { list } = row;
    if (kindOf(list.operation, list.for_you).app || withdrawnIn(list)) return { said: "", errand: "" };
    const titles = (parts, which) => rowsOf(parts).filter(({ what }) => (what ?? "none") === which).map(({ item }) => T.errand.one(item.title, item.was !== undefined && dayOf(item.due))), of = byClient(list.parts.filter(({ client }) => client)).map((parts) => ({ name: parts[0].client.name, none: titles(parts, "none"), unknown: titles(parts, "unknown") })).filter(({ none, unknown }) => none.length || unknown.length);
    return { said: of.map(({ name, none, unknown }) => T.left(name, none.length, unknown.length)).join(". "),
      errand: of.length ? T.errand.says(row.title, of.flatMap(({ name, none, unknown }) => [none.length && T.errand.none(name, none), unknown.length && T.errand.unknown(name, unknown)].filter(Boolean))) : "" };
  }
  async function copy(row, text) {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    copied.add(row.key); changes.again();
    setTimeout(() => { copied.delete(row.key); changes.again(); }, 6_000);
  }

  /** The title, and the line of who under it, as the list is now. */
  function saying(row, { held, waits, going, lacks }) {
    const { list } = row, { state, all, made, good, leaves } = list, kind = kindOf(list.operation, list.for_you), where = T.where(leaves), yes = list.yes ? momentOf(list.yes, Date.now(), timeZone) : "";
    // While its title is being corrected below, it is said only there.
    if (waits) return [list.words ? kind.title(null, [row.client?.name ?? ""], all, list.parts[0].items[0].who.map(({ name }) => name)) : row.title, kind.asks(all, where), `${row.proposal.program} · ${momentOf(row.at, Date.now(), timeZone)}`];
    if (held) return [row.title, T.held, T.soon];
    if (state === "approved") { const why = going?.reason; return [kind.doing(made, all, where), why ? (T.waits[why] ?? T.waits.unavailable)(leaves ?? kind.app) : row.title, why ? (T.meanwhile[why] ?? T.meanwhile.unavailable)(until(list.yes)) : T.accepted(yes)]; }
    return good ? [kind.done(all, where), row.title, T.both(yes)] : [kind.part(made, all, list.parts[0].outcome?.[0]), lacks.said || row.title, list.waited ? T.waited : T.accepted(yes)];
  }
  function panel(row, view, { logoOf = () => null, later = nothing, turned = null } = {}) {
    const { list } = row, { state, all, leaves, parts, disabled: off } = list, kind = kindOf(list.operation, list.for_you), waits = state === "prepared", held = changes.holds(row), doing = changes.busy(row.key), problem = changes.problem(row.key);
    const now = [row.key, state, held, list.seen].join(" ");
    if (now !== fresh.what) fresh = { what: now, since: performance.now() };
    const does = (decision) => () => changes.decide(row, decision), where = T.where(leaves), moved = !parts[0].letter?.why && changes.moved(list), wrong = problem || moved ? problemLine(problem ? T.problems[problem === "changed" && moved ? "kept" : problem] : list.changed ? T.rewritten : T.moved) : waits && turned ? problemLine(T.turned[turned]) : nothing, closes = (event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); };
    if (parts[0].reply || parts[0].message || parts[0].letter) return letter(row, { waits, held, doing, off, wrong, does, closes, where });
    const going = held || state !== "approved" ? null : parts.find((one) => ["waiting", "stopping"].includes(one.state)), lacks = state === "ended" && !list.good ? missing(row) : { said: "", errand: "" };
    const [title, who, small] = saying(row, { held, waits, going, lacks }), sheets = byClient(parts), rows = sheets.map(rowsOf);
    const reads = waits || held, again = rewordedIn(list), compares = reads && kind.compares && sheets.length > 1, note = again ? T.reworded(again) : reads && kind.starts ? kind.starts + (compares && new Set(parts.map(({ text, items }) => JSON.stringify([text, items?.map(({ title: name, due }) => [name, due])]))).size > 1 ? " " + T.compared : "") : "";
    const [buttons, about] = waits ? [html`${main(doing ? T.busy : kind.yes(all), does("approve"), doing || off)}${second(T.discard, does("discard"), doing)}${later}`, off ? T.off.note(leaves ?? kind.app) : kind.will(all, where)]
      : held ? [second(T.undo, does("undo"), doing), T.heldNote]
      : state === "approved" ? [nothing, T.alone]
      : lacks.errand ? [html`${main(copied.has(row.key) ? T.errand.done : T.errand.name, () => copy(row, lacks.errand))}${again ? permits() : nothing}${second(T.understood, does("read"), doing)}`, T.errand.note]
      : [html`${main(T.understood, does("read"), doing)}${again ? permits() : nothing}`, ""];
    return html`<article class="ok-panel is-changes ok-changes" data-state=${state} ?data-held=${held} data-long=${title.length > 60 ? "very" : title.length > 34 ? "" : nothing} aria-labelledby="ok-panel-title" @keydown=${closes}>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1"><bdi>${title}</bdi></h2>
      <div class="ok-changes-by">${agentFace(me, "l")}<p role="status"><b>${who}</b><small>${small}</small></p></div>
      ${note ? html`<p class="ok-changes-note">${note}</p>` : nothing}
      <div class="ok-changes-sheets">${sheets.map((those, i) => sheet(those, list, { reads, off: doing || off, going, others: compares ? rows.filter((_, n) => n !== i) : [], logoOf }))}</div>
      <footer class="ok-changes-foot">${wrong}${buttons === nothing ? nothing : html`<div class="ok-changes-do">${buttons}</div>`}${about ? html`<p>${about}</p>` : nothing}</footer>
    </article>`;
  }
  /** The reply to a letter, a new one and the message for a program of outside are written here, so they stay on paper. */
  function letter(row, { waits, held, doing, off, wrong, does, closes, where }) {
    const { list } = row, { state, all, leaves, parts: [part] } = list, { message } = part, first_ = part.letter, kind = message ? messageKind(message) : first_ ? letterKind(first_) : kindOf(list.operation, list.for_you), gone = waits && first_?.why, blocked = gone || (part.reply ?? first_)?.ready === false, calls = waits && !off && message ? callsIn(message, changes.draft(list)) : [], quiet = (label, decision) => button({ label, variant: "quiet", disabled: doing, click: press(does(decision)) }), first = (label, decision, disabled = doing) => button({ label: doing ? T.busy : label, variant: "primary", disabled, click: press(does(decision)) });
    const { question, answer } = part, lasting = question?.choices.filter((one) => one.lasts).map((one) => one.label) ?? [], wiped = state === "ended" && part.reason === "mailbox_gone", denies = question?.choices.some((one) => one.denies);
    const answers = (one, n) => button({ label: doing ? T.busy : one.label, variant: n ? undefined : "primary", disabled: doing || off, click: press(() => changes.decide(row, "answer", one.id)) });
    return html`<article class="ok-panel is-changes" data-state=${state} ?data-asks=${question !== null} aria-labelledby="ok-panel-title" @keydown=${closes}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1"><bdi>${row.title}</bdi></h2>
      ${waits ? html`<p class="ok-meta">${row.proposal.program} · ${momentOf(row.at, Date.now(), timeZone)}</p>` : nothing}
      <div role="status">${gone ? html`<p class="ok-alert is-warn"><span>${kind.why[gone]}</span></p>` : waits ? question ? html`<p class="ok-panel-text">${T.question.before(question.from)}</p>${question.cut ? html`<p class="ok-alert is-warn"><span>${T.question.cut(question.from)}</span></p>` : nothing}` : nothing : answer && (held || answer.denies && state === "approved") ? html`<p class="ok-panel-text">${T.question.said(answer.from, answer.label)}${answer.denies ? "" : ` ${T.soon}`}</p>` : state === "ended" && !list.good ? html`<p class="ok-alert is-warn"><span>${replyResult(part, kind)}</span></p>` : html`<p class="ok-panel-text">${held ? `${T.held}. ${T.soon}` : state === "approved" ? `${kind.doing()} ${T.alone}` : replyResult(part, kind)}</p>`}</div>
      ${question ? html`<section class="ok-mail-asks" aria-labelledby="ok-mail-asks"><h3 id="ok-mail-asks"><bdi>${question.title || T.question.title(question.from)}</bdi></h3>${question.text.split("\n").filter(Boolean).map((one) => html`<p>${wholeBold(one) ? html`<b><bdi>${wholeBold(one)}</bdi></b>` : html`<bdi>${one}</bdi>`}</p>`)}</section>` : nothing}
      ${wiped ? nothing : (message ? outsideMessage : first_ ? firstLetter : mailReply)(list, kind, changes, doing || off)}
      ${state === "approved" && !held ? wrong : html`<footer class="ok-change-foot">
        ${waits && !gone ? html`<p class="ok-panel-text">${off ? T.off.note(leaves ?? kind.app) : blocked ? kind.offline(part.reply ?? first_) : question ? html`${T.question.how(until(row.at))}${lasting.length ? ` ${T.question.lasts(question.from, lasting)}` : ""}` : kind.will(all, where)}</p>` : nothing}
        <div class="ok-known-do">${wrong}${calls.length ? html`<p class="ok-alert is-warn" role="alert"><span>${kind.calls(calls, callsAll(message, calls))}</span></p>` : nothing}${held ? quiet(T.undo, "undo") : waits ? html`${blocked ? nothing : question ? question.choices.map(answers) : first(kind.yes(all, calls.length > 0, calls.length > 0 && callsAll(message, calls)), "approve", doing || off)}${denies && !blocked && !off ? nothing : quiet(T.discard, "discard")}` : html`${first(T.understood, "read")}${rewordedIn(list) ? permits() : nothing}`}</div>
      </footer>`}
    </article>`;
  }
  // What becomes of it is said at the top, and the button they have just pressed is at the bottom.
  let last = null;
  const front = () => {
    const state = document.querySelector(".ok-panel.is-changes")?.dataset.state ?? null;
    const title = document.querySelector(".ok-panel.is-changes .ok-panel-title"), here = () => document.activeElement === document.body || title.closest(".ok-panel").contains(document.activeElement);
    // The question comes some seconds after the yes, where they were, and never takes them away from something else.
    if (last === "prepared" && state === "approved" || last === "approved" && title?.closest("[data-asks]") && here()) title.focus();
    last = state;
  };
  return { panel, follow: () => { front(); changes.follow(); } };
}
