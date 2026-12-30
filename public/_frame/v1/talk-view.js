// OikSys frame v1 · what is said about a question before it is answered, drawn: who said what, and the box where this person writes
// or sends what their agent prepared (talk.js). It goes inside the question that is open (requests-view.js), in Inicio and in the
// page of the client.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import Q from "./es-requests.js";
import L from "./es-talk.js";
import { button, problemLine } from "./work-controls.js";
import { momentOf } from "./clients-context.js";
import { agentFace, face } from "./faces.js";
import { together } from "./together.js";
import { drawnOf, lastOf } from "./talk.js";
import { lineOf } from "./requests.js";

const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, wordsOf = (words, over) => (typeof words === "function" ? words(over) : words);

/** @param {{ answers: ReturnType<typeof import("./requests.js").createAnswers>, me: string, name?: string, timeZone?: string, always?: boolean }} o  `name`: of this person, for the face of their agent. `always`: with the box open */
export function talkView({ answers, me, name, timeZone, always = false }) {
  const { talk } = answers, when = (iso) => momentOf(iso, Date.now(), timeZone), nameOf = (person) => person?.display_name || Q.someone;
  const asks = (request) => request.asked_by.id === me, faceOf = (person, size) => face({ name: person?.display_name }, size);
  // What waits for them may be the last thing that was said, and then their question is only in the conversation.
  const begins = (request, row) => Boolean(request.messages?.length) && row.title !== request.question.trim();

  function one({ id, by, at, text, program }, { last = false, fresh = false } = {}) {
    const mine = by.id === me;
    return html`<li class="ok-talk-one" id=${last ? "ok-talk-last" : nothing} tabindex=${last ? "-1" : nothing} ?data-last=${last} ?data-fresh=${fresh} data-id=${id ?? nothing}>${faceOf(by, "m")}<div>
      <p class="ok-talk-by"><b>${mine ? L.you : nameOf(by)}</b> <time datetime=${at}>${when(at)}</time>${program ? html` <span>${(mine ? L.yourAgent : L.agent)(program)}</span>` : nothing}${fresh ? html` <strong>${L.fresh}</strong>` : nothing}</p>
      <p class="ok-talk-text">${together(text)}</p></div></li>`;
  }
  const question = ({ asked_by: by, asked_at: at, question: text, asked_program: program }) => one({ by, at, text, program });
  /** What was said, in order. The last thing is the largest, because it is what waits, unless it is already the name of all this. */
  function thread(request, { had }, row) {
    const { messages = [], seen_at: seen } = request;
    if (!messages.length) return nothing;
    return html`<ol class="ok-talk" ?data-said=${row.title === lineOf(messages.at(-1).text)} aria-label=${L.name}>${begins(request, row) ? question(request) : nothing}${repeat(messages, ({ id }) => id, (said, i) => one(said, { last: i === messages.length - 1, fresh: i >= (had ?? messages.length) && said.by.id !== me }))}</ol>
      ${seen ? quiet(asks(request) ? L.youSaw(when(seen)) : L.seen(nameOf(request.asked_by), when(seen))) : nothing}`;
  }
  /** All of it, small: while the answer is written. */
  const whole = (request) => html`<ol class="ok-talk is-small" aria-label=${L.name}>${question(request)}${request.messages.map((said) => one(said))}</ol>`;

  // ── The box ──
  /** Open once somebody has said something, and otherwise when they ask for it: what the area owes is the answer. */
  const isOpen = (request, { box }) => Boolean(box && request.may?.write && (always || box.open || request.messages?.length));
  const opens = (request, state, variant) => (request.may?.write && !isOpen(request, state) ? button({ label: asks(request) ? L.add : L.ask(nameOf(request.asked_by)), variant, disabled: Boolean(state.busy), click: () => { wants = true; talk.open(); } }) : null);
  let wants = false;
  function box(request, state) {
    const { box: own, busy } = state;
    if (!isOpen(request, state)) return request.messages?.length && !request.may.write && request.turn ? quiet(L.full) : nothing;
    const { ready, beside, text, problem } = own, drawn = drawnOf(state), doing = Boolean(busy), last = lastOf(request), other = asks(request) ? (last && last.by.id !== me ? nameOf(last.by) : null) : nameOf(request.asked_by);
    const label = other ? (request.turn === "asker" === asks(request) ? L.reply : L.write)(other) : L.add, prepared = ready && !beside;
    const drop = ready && button({ label: busy === "dropping" ? L.dropping : L.drop, variant: "quiet", disabled: doing, click: () => talk.drop() });
    return html`<form class="ok-fill ok-writes-in ok-talk-box" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); talk.say(drawn); }}>
      ${prepared ? html`<p class="ok-talk-agent">${agentFace({ name })}<span>${L.ready(ready.program, when(ready.at))}${ready.behind ? html` <b>${L.behind}</b>` : nothing}</span></p>` : nothing}
      <label><span>${label}</span><textarea rows=${prepared ? 4 : 3} ?readonly=${doing} .value=${text} aria-invalid=${["noMessage", "longMessage", "invalid"].includes(problem?.kind) ? "true" : nothing} aria-describedby=${problem ? "ok-talk-problem" : nothing} @input=${(event) => talk.type(event.target.value)}></textarea></label>
      ${problem ? problemLine(wordsOf(L.problems[problem.kind] ?? L.problems.down, problem.over), nothing, "ok-talk-problem") : nothing}
      <div class="ok-fill-end">${button({ label: busy === "saying" ? L.sending : L.send, type: "submit", variant: asks(request) || prepared ? "primary" : undefined, disabled: doing })}
        ${request.may.seen ? button({ label: busy === "seeing" ? L.seeing : L.saw, disabled: doing, click: () => talk.seen(drawn) }) : nothing}${prepared ? drop : nothing}</div>
      ${beside ? html`<div class="ok-known-before"><span class="ok-quiet">${L.beside}</span><span class="ok-known-text">${ready.text}</span><span class="ok-known-do">${button({ label: L.use, disabled: doing, click: () => talk.use() })}${drop}</span></div>` : nothing}
      ${quiet(L.readers)}
    </form>`;
  }
  /** What they were writing when it was answered, or taken from them: it is there to be copied. */
  const lost = ({ box: own }, words) => (own?.typed && own.text.trim() ? html`<div class="ok-known-before"><span class="ok-quiet">${words}</span><span class="ok-known-text">${own.text}</span><span class="ok-known-do">${button({ label: L.drop, variant: "quiet", click: () => talk.forget() })}</span></div>` : nothing);
  return { thread, whole, box, opens, begins, lost, last: (said) => html`<ol class="ok-talk is-last">${one(said)}</ol>`,
    /** After drawing: whoever has just opened the box goes on writing in it. */
    follow() { if (!wants) return; const field = document.querySelector(".ok-talk-box textarea"); if (field) { wants = false; field.focus(); } } };
}
