// OikSys frame v1 · the question that an agent has prepared, drawn: its panel in Inicio, with the exact words, who would read
// them and what can be done with it (requests-send.js).
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import Q from "./es-requests.js";
import PAGES from "./pages.js";
import { ask, askEnd, button, closeButton, facts, icon, loading, problemLine } from "./work-controls.js";
import { face } from "./faces.js";
import { clientPageOf } from "./client-id.js";
import { momentOf } from "./clients-context.js";
import { lineOf } from "./requests.js";
import { unkept, yours } from "./yours.js";
import { dialog, namesOf, questionForm, quiet, retry } from "./requests-view.js";

const P = Q.prepared;
/**
 * @param {{ sending: ReturnType<typeof import("./requests-send.js").createSending>, timeZone?: string, people?: object, close: () => void }} o
 * @returns {{ panel: (row: object) => unknown, follow: () => void }}  `follow`, after drawing the page
 */
export function sendingView({ sending, timeZone, people, close }) {
  const throwing = (question) => ask({ title: P.throwing.title, text: P.throwing.text, body: (shut) => html`<div class="ok-known-before"><span class="ok-known-text">${question}</span></div>
    ${askEnd(shut, button({ label: P.throwing.yes, variant: "primary", click: () => { shut(); sending.discard(); } }))}` });
  function ready({ id, question, area, can_be_answered: can }, { busy, problem, back }, { mine, area: elsewhere }) {
    // With another area, to whom it goes is seen where it is chosen, and it is sent from there.
    const doing = Boolean(busy), goes = can && !elsewhere, change = button({ label: elsewhere ? Q.resume : P.change, variant: goes ? undefined : "primary", disabled: doing, click: () => sending.change() });
    return html`${yours({ mine: mine || elsewhere, back: Boolean(back) }, { restore: sending.restore, again: sending.mineAgain }, doing)}${unkept(sending.unkept(id), () => sending.keep(id))}
      ${quiet(elsewhere ? P.elsewhere : can ? P.note : P.nobody(area.name))}
      ${problem ? problemLine(P.acted[problem] ?? P.acted.down) : nothing}
      <div class="ok-known-do">${goes ? button({ label: busy === "sending" ? P.sending : P.send, variant: "primary", disabled: doing, click: () => sending.send() }) : nothing}${change}
        ${button({ label: busy === "discarding" ? P.discarding : P.discard, variant: "quiet", disabled: doing, click: () => throwing(question) })}</div>`;
  }
  function panel(row) {
    const state = sending.open(row.id), { kind, request } = state, href = clientPageOf(row.client?.id, PAGES.clients), about = request?.to_send.about_title, front = request && sending.front();
    // The words are the ones that go, theirs if they have changed them, and never those of the list.
    return html`<article class="ok-panel is-request" data-of=${request ? row.id : nothing} aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${request ? lineOf(front.question) : row.title}</h2>
      ${request && lineOf(front.question) !== front.question.trim() ? html`<p class="ok-panel-text">${front.question}</p>` : nothing}
      ${facts([[T.home.facts.client, href ? html`<a href=${href}>${row.client.name}</a>` : row.client?.name],
        [P.whom, request?.can_be_answered && !front.area && P.from(namesOf(request.to_send.people, request.area.name), request.area.name)], [P.about, about && P.text(about)],
        [P.by, request && P.agent(request.asked_program, momentOf(request.asked_at, Date.now(), timeZone))]])}
      ${kind === "loading" ? loading() : kind === "gone" ? quiet(Q.gone) : !request ? problemLine(Q.down, retry(() => sending.look())) : ready(request, state, front)}
    </article>`;
  }
  const form = dialog({ form: () => sending.state()?.form ?? null, title: () => P.title, closed: sending.close,
    fields: questionForm(sending, { problems: { ...Q.ask.problems, ...P.problems }, send: P.send, sending: P.sending }, { portrait: people && ((person) => face(people.of(person))) }) });
  return { panel, follow: form };
}
