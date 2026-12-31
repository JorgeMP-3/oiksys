// OikSys frame v1 · what is said about a question before it is answered, drawn: whose turn it is, who said what, and what this person
// can do about it: send what their agent wrote, write, say that they have seen it, or keep what was agreed (talk.js). It goes inside
// the question that is open (requests-view.js), in Inicio and in the page of the client. Its styles are in talk.css.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import Q from "./es-requests.js";
import L from "./es-talk.js";
import { button, problemLine } from "./work-controls.js";
import { momentOf } from "./clients-context.js";
import { agentFace, face } from "./faces.js";
import { together } from "./together.js";
import { callOf, drawnOf, whereOf } from "./talk.js";
import { wholeBox } from "./whole-box.js";
import { visible } from "./typed.js";
import { unkept } from "./yours.js";
import Y from "./es-unsent.js";

const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, wordsOf = (words, over) => (typeof words === "function" ? words(over) : words);
// The ones before these are folded: what is read first is where it stopped.
const LAST = 4;
/** A message that asks something is not only to be read. It changes which button is the first one, and nothing else. */
const asksBack = (said) => said?.text.includes("?") === true;

/** @param {{ answers: ReturnType<typeof import("./requests.js").createAnswers>, me: string, name?: string, timeZone?: string, people?: { of: (person: object) => object }, end?: (text: string) => void }} o  `name`: of this person, for the face of their agent. `people`: who has a photo, for whoever knows it. `end`: writes what is kept, from the reply that answers the question */
export function talkView({ answers, me, name, timeZone, people, end }) {
  const { talk } = answers, when = (iso) => momentOf(iso, Date.now(), timeZone);
  function ago(iso) {
    const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
    return minutes >= 0 && minutes < 60 ? (minutes < 1 ? L.now : L.minutes(minutes)) : when(iso);
  }
  /** Only the hour of what was said today, that is almost always. */
  function hourOf(iso) { const day = when(iso), hour = new Intl.DateTimeFormat("es-ES", { timeZone, hour: "numeric", minute: "2-digit" }).format(new Date(iso)); return day.startsWith("hoy ") ? hour : day; }
  const call = (person, { asked_by: by, messages = [], last, can_answer: people = [] }) => callOf(person, [by, ...messages.map((one) => one.by), last?.by, ...(people ?? [])], Q.someone);
  const withPhoto = (person) => (people && person?.id ? people.of(person) : { name: person?.display_name }), faceOf = (person, size) => face(withPhoto(person), size), agentOf = (person) => agentFace(withPhoto(person)), myself = { id: me, display_name: name };

  // ── Whose turn it is ──
  /** In words, and since when: `[whose, what is known of it]`. `short`: where there is little room. */
  function turnOf(request, short = false) {
    const { asks, keep, mine, other, last, theirs } = whereOf(request, me), who = call(other, request), asked = ago(request.asked_at), lately = last && ago(last.at), seen = request.seen_at;
    if (keep) return [L.turn.you, seen ? L.turn.saw(who) : L.turn.keep];
    if (mine) return asks ? (asksBack(last) ? [L.turn.you, L.turn.more(who, lately)] : [L.turn.replied(who), L.turn.yours(asked)]) : [L.turn.you, seen ? L.turn.saw_(who) : theirs ? (short ? L.turn.again(who, lately) : L.turn.back(who, asked, lately)) : L.turn.asked(who, asked)];
    return [!asks || other ? L.turn.them(who) : L.turn.area, asks && seen ? L.turn.youSaw(ago(seen)) : !last ? L.turn.yours(asked) : last.by.id === me ? L.turn.sent(lately) : L.turn.wrote(call(last.by, request), lately)];
  }
  /** Whose face goes beside it: with whom they speak, or whoever asked while it is not known who that is. */
  const otherOf = (request) => whereOf(request, me).face;
  function turn(request) {
    if (!request.turn) return nothing;
    const [whose, more] = turnOf(request);
    return html`<p class="ok-talk-turn">${faceOf(otherOf(request), "l")}<span><strong>${whose}</strong> <small>${more}</small></span></p>`;
  }

  // ── What was said ──
  function one({ id, by, at, text, program }, request, { last = false, fresh = false } = {}, more = nothing) {
    const mine = by.id === me;
    return html`<li class="ok-talk-one" id=${last ? "ok-talk-last" : nothing} tabindex=${last ? "-1" : nothing} ?data-last=${last} ?data-mine=${mine} ?data-fresh=${fresh} data-id=${id ?? nothing}>${faceOf(by, "m")}<div>
      <p class="ok-talk-by"><b>${mine ? L.you : call(by, request)}</b> <time datetime=${at} title=${when(at)}>${hourOf(at)}</time>${program ? html` <span title=${program}>${mine ? L.yourAgent : L.agent}</span>` : nothing}${fresh ? html` <strong>${L.fresh}</strong>` : nothing}</p>
      <p class="ok-talk-text">${together(text)}</p>${more}</div></li>`;
  }
  const question = (request) => one({ by: request.asked_by, at: request.asked_at, text: request.question, program: request.asked_program }, request);
  /** Whether the last thing said may be the answer: the area said it, it asks nothing and nobody has written what is kept. */
  function closes(request, { changed } = {}) {
    const { asks, theirs, last } = whereOf(request, me);
    return Boolean(end && last && request.state !== "answered" && !asks && !theirs && !asksBack(last) && !request.draft && request.may?.draft && !changed);
  }
  /** What was said after the question, that is over it. From the reply that answers it, whoever may write what is kept ends it. */
  function thread(request, { had, busy, changed }) {
    const { messages = [] } = request;
    if (!messages.length) return nothing;
    const isFresh = (said, i) => i >= (had ?? messages.length) && said.by.id !== me, from = Math.min(Math.max(messages.length - LAST, 0), messages.findIndex(isFresh) + 1 ? messages.findIndex(isFresh) : Infinity), old = from > 1 ? messages.slice(0, from) : [], shown = messages.slice(old.length);
    const ends = closes(request, { changed });
    return html`${old.length ? html`<details class="ok-talk-old"><summary>${L.before(old.length)}</summary><ol class="ok-talk">${repeat(old, ({ id }) => id, (said) => one(said, request))}</ol></details>` : nothing}
      <ol class="ok-talk" aria-label=${L.name}>${repeat(shown, ({ id }) => id, (said, i) => { const last = i === shown.length - 1; return one(said, request, { last, fresh: isFresh(said, i + old.length) }, last && ends ? html`<button type="button" class="ok-talk-end" ?disabled=${Boolean(busy)} @click=${() => end(said.text)}>${L.closes}</button>` : nothing); })}</ol>`;
  }
  /** All of it, small: while what is kept is written, and under it once it is kept. */
  const whole = (request) => html`<ol class="ok-talk is-small" aria-label=${L.name}>${question(request)}${(request.messages ?? []).map((said) => one(said, request))}</ol>`;

  // ── What they can do ──
  /** Before anybody has said anything, and when what is left is to keep it, the box opens when they ask for it. */
  const isOpen = (request, { box }) => Boolean(box && request.may?.write && (box.open || (request.messages?.length && !whereOf(request, me).keep)));
  const opens = (request, state, variant) => (request.may?.write && !isOpen(request, state) ? button({ label: request.messages?.length || request.asked_by.id === me ? L.add : L.askFirst(call(request.asked_by, request)), variant, disabled: Boolean(state.busy), click: () => { wants = true; talk.open(); } }) : null);
  let wants = false;
  /** `more`: what else can be done about it, on the same paper. */
  function box(request, state, more = nothing) {
    const { box: own, busy } = state;
    if (!isOpen(request, state)) {
      const full = request.messages?.length && !request.may.write && request.turn;
      return full || more !== nothing ? html`<section class="ok-talk-paper">${full ? quiet(L.full) : nothing}${more}</section>` : nothing;
    }
    const { ready, beside, edit, text, problem } = own, drawn = drawnOf(state), doing = Boolean(busy), prepared = Boolean(ready && !beside), { asks, mine, other, theirs, last } = whereOf(request, me), who = other && call(other, request), reply = theirs || (!last && !asks);
    const send = prepared && who ? L.sendTo(who) : prepared ? L.sendIt : L.send, own_ = prepared && own.typed && text !== visible(ready.text), told = problem ? problemLine(wordsOf(L.problems[problem.kind] ?? L.problems.down, problem.over), nothing, "ok-talk-problem") : nothing;
    const drop = ready && button({ label: busy === "dropping" ? L.dropping : L.drop, variant: "quiet", disabled: doing, click: () => talk.drop(drawn) });
    // «Visto» ends it when nothing is asked of them. When something is, what they answer is first.
    const first = request.may.seen && !prepared && !asksBack(last), saw = (variant) => request.may.seen ? button({ label: busy === "seeing" ? L.seeing : L.saw, variant, disabled: doing, click: () => talk.seen(drawn) }) : nothing;
    const by = prepared ? html`<p class="ok-talk-agent">${agentOf(myself)}<span><b>${own_ ? L.ready.mine : reply ? L.ready.reply : L.ready.message}</b> ${reply ? L.ready.only : L.ready.onlyIt}${ready.behind ? html`<em>${L.ready.behind}</em>` : nothing}</span></p>` : nothing;
    // As it will go, large, and its button under it.
    if (prepared && !edit) return html`<section class="ok-talk-paper is-ready" aria-label=${reply ? L.ready.reply : L.ready.message}>${by}<p class="ok-talk-answer">${together(text)}</p>${told}
      <div class="ok-talk-do">${button({ label: busy === "saying" ? L.sending : send, variant: "primary", disabled: doing, click: () => talk.say(drawn) })}${button({ label: reply ? L.change : L.changeIt, disabled: doing, click: () => { wants = true; talk.edit(); } })}${saw()}</div>${more}</section>`;
    const label = asks && mine ? (asksBack(last) ? L.reply(who) : L.replyIf) : asks || (last && !theirs) || !who ? L.add : last ? L.reply(who) : L.ask(who);
    return html`<form class="ok-talk-paper ok-talk-box" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); talk.say(drawn); }}>${by}
      <div class="ok-talk-line"><textarea rows="1" aria-label=${label} placeholder=${label} ?readonly=${doing} .value=${text} aria-invalid=${["noMessage", "longMessage", "invalid"].includes(problem?.kind) ? "true" : nothing} aria-describedby=${problem ? "ok-talk-problem" : nothing}
        @keydown=${(event) => { if (event.key === "Enter" && !event.shiftKey && !event.isComposing && matchMedia("(pointer: fine)").matches) { event.preventDefault(); event.target.form.requestSubmit(); } }} @input=${(event) => talk.type(event.target.value)} ${wholeBox()}></textarea>${button({ label: busy === "saying" ? L.sending : send, type: "submit", variant: prepared || (mine && !first) ? "primary" : undefined, disabled: doing })}</div>
      ${told}${unkept(talk.unkept(), () => talk.again())}
      ${request.may.seen || prepared ? html`<div class="ok-talk-do">${saw(first ? "primary" : undefined)}${own_ ? button({ label: Y.restore, variant: "quiet", disabled: doing, click: () => talk.use() }) : nothing}${prepared ? drop : nothing}</div>` : nothing}
      ${beside ? html`<div class="ok-known-before"><span class="ok-quiet">${L.beside}</span><span class="ok-known-text">${ready.text}</span><span class="ok-known-do">${button({ label: L.use, disabled: doing, click: () => talk.use() })}${drop}</span></div>` : nothing}
      ${more}<p class="ok-talk-note">${L.readers}</p>
    </form>`;
  }
  /** What will be kept, once there was a conversation: why, who wrote it, and who will read it. */
  function keeps(request) {
    const { client, draft, drafted_by: author, drafted_program: program, review } = request, mine = author?.id === me, who = call(author, request);
    return html`<p class="ok-talk-agent">${program ? agentOf(mine ? myself : author) : faceOf(author, "m")}<span><b>${L.kept.why}</b> ${mine ? (program ? L.kept.yourAgent : L.kept.you) : (program ? L.kept.agent : L.kept.wrote)(who)}</span></p>
      <h3 class="ok-talk-name" id="ok-kept" tabindex="-1">${draft.title}</h3><p class="ok-talk-answer">${together(draft.text)}</p>
      ${review ? html`<p class="ok-talk-readers">${L.kept.readers(review.readers, client.name)}</p>` : nothing}`;
  }
  /** What they were writing when it was answered, or taken from them: it is there to be copied. */
  const lost = ({ box: own }, words) => (own?.typed && own.text.trim() ? html`<div class="ok-known-before"><span class="ok-quiet">${words}</span><span class="ok-known-text">${own.text}</span><span class="ok-known-do">${button({ label: L.drop, variant: "quiet", click: () => talk.forget() })}</span></div>` : nothing);
  return { faceOf, turn, turnOf, otherOf, thread, closes, whole, box, opens, keeps, lost, call, asksBack,
    /** After drawing: whoever has just opened the box goes on writing in it. */
    follow() { if (!wants) return; const field = document.querySelector(".ok-talk-box textarea"); if (field) { wants = false; field.focus(); field.setSelectionRange(field.value.length, field.value.length); } } };
}
