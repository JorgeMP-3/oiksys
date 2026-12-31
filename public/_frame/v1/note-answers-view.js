// OikSys frame v1 · the answer that comes from a note, drawn under that note: who asks, what was prepared, and the yes (note-answers.js).
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-client.js";
import W from "./es-work.js";
import { callsOf } from "./client-model.js";
import { agentFace, face } from "./faces.js";
import { button, linkButton, problemLine } from "./work-controls.js";

const a = T.answer;

/**
 * @param {{ me: { id: string, name: string }, people: { of: (person: object) => object }, notes: ReturnType<typeof import("./note-answers.js").createNoteAnswers>, decisions: ReturnType<typeof import("./decisions.js").createDecisions>,
 *   rowsOf: (client: string) => object[], homeOf: (id: string) => string, dayOf: (iso: string) => string }} o
 *   homeOf: where that question is in Inicio. dayOf: a day, inside a sentence
 */
export function noteAnswersView({ me, people, notes, decisions, rowsOf, homeOf, dayOf }) {
  function one({ id, question, asker, at, by, program, changed, words, press }, text) {
    const call = callsOf([asker?.display_name, by?.display_name]), who = call(asker?.display_name) || a.someone, state = decisions.of(id), going = ["held", "sending"].includes(state?.kind), problem = state?.kind === "refused" ? state.problem.kind : null;
    const from = program && by?.id === me.id ? a.yourAgent : program ? a.agentOf(call(by?.display_name) || a.someone) : by?.id === me.id ? a.you : call(by?.display_name) || a.someone;
    return html`<div class="ok-known-ask" data-request=${id}>
      <p class="ok-known-asks">${face(people.of({ id: asker?.id, name: asker?.display_name || who }), "m")}<span><b>${a.asks(who, dayOf(at))}</b> ${question}</span></p>
      ${words ? html`<p class="ok-known-asks">${program ? agentFace(people.of({ id: by?.id, name: by?.display_name ?? "" }), "m") : face(people.of({ id: by?.id, name: by?.display_name ?? "" }), "m")}<span>${a.words(from)} <q>${words}</q></span></p>` : html`<p>${a.withThis(from)}</p>`}
      ${changed ? html`<p data-warn>${a.changed}</p>` : nothing}
      ${problem ? problemLine(a.problems[problem] ?? a.problems.down, ["unknown", "down", "session"].includes(problem) ? html`<button type="button" @click=${() => decisions.again(id)}>${W.retry}</button>` : nothing) : nothing}
      ${going ? html`<p class="ok-known-sent" role="status"><span>${a.sending(who)}</span>${state.kind === "held" ? html`<button type="button" @click=${() => decisions.undo()}>${W.undo}</button>` : nothing}</p>`
        : html`<p class="ok-known-do">${press && !problem ? button({ label: words ? a.sendNote : a.send(who), about: words ? text.title : undefined, variant: words ? undefined : "primary", disabled: !decisions.can(), click: () => decisions.hold({ key: id, title: text.title, past: a.sent, press }) }) : nothing}
          ${linkButton({ label: words ? a.see : a.other, href: homeOf(id), variant: words ? "primary" : "quiet" })}</p>`}
    </div>`;
  }
  return { under: (text, client) => notes.of(rowsOf(client), text).map((asked) => one(asked, text)),
    /** The questions that are said under one of these notes. */
    asked: (texts, client) => new Set(texts.flatMap((text) => notes.of(rowsOf(client), text)).map(({ id }) => id)) };
}
