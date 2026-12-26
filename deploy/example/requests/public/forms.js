// What is written in Peticiones: an answer with its source, and a new request. What is half written stays in this tab.
import { button, closeButton, dayField, drafts, html, linkButton, nothing, problemLine } from "./frame.js";
import { act, draw, go, hrefOf, readOrder, state } from "./store.js";
import { areaOf, first, matching } from "./model.js";
import { decide, formEnd, quote, validity } from "./view.js";
import { together } from "./words.js";
import T from "./texts.js";

/** What is half written for something, as an object. */
export const draftOf = (key) => {
  const get = () => { try { return JSON.parse(drafts.get(key) || "{}"); } catch { return {}; } };
  return { get, put: (change) => drafts.set(key, JSON.stringify({ ...get(), ...change })), clear: () => drafts.set(key, "") };
};
let missing = {};
/** What was missing in one form is not said in the next one. */
export const forget = () => { missing = {}; };
const fault = (name) => (missing[name] ? html`<small class="rq-missing" id="rq-missing-${name}">${missing[name]}</small>` : nothing);
const bad = (name) => (missing[name] ? "true" : nothing), why = (name) => (missing[name] ? "rq-missing-" + name : nothing);
function lacking(target, faults) {
  missing = faults;
  draw();
  const [name] = Object.keys(faults);
  if (name) target.elements[name]?.focus();
  return Boolean(name);
}

/** An answer by hand, or the one of the agent with changes. It always says where it comes from. */
let apart = false;
/** What is written, as an answer that takes the place of none. The button is beside the saved one, and not in the form. */
export function sendApart() {
  apart = true;
  document.querySelector('[data-rq-form="reply"]')?.requestSubmit();
  apart = false;
}
export function replyForm(one, { correcting }) {
  const draft = draftOf("answer:" + one.id), t = T.answer, kept = draft.get();
  const text = kept.text ?? (correcting ? one.draft.text : ""), source = kept.source ?? (correcting ? one.draft.source : "");
  const sheets = (state.guides ?? []).filter((sheet) => sheet.client_id === one.client_id && sheet.to === one.to);
  const save = (event) => {
    event.preventDefault();
    const [words, from] = [event.target.elements.text.value.trim(), event.target.elements.source.value.trim()];
    if (lacking(event.target, { ...(words ? {} : { text: t.missingText }), ...(from ? {} : { source: t.missingSource }) })) return;
    const command = { action: one.next_action, id: one.id, text: words, source: from, ...(correcting ? { draft_id: one.draft.id } : {}) };
    decide(one, command, { done: correcting ? "corrected" : "answered" }, { apart });
  };
  return html`${sheets.length && !correcting ? html`<section class="rq-have"><h3>${t.have}</h3><ul>${sheets.map((sheet) => html`<li><div><b>${together(sheet.source)}</b>${quote(sheet.text)}</div>${button({ label: t.use, about: sheet.source, click: () => { draft.put({ text: sheet.text, source: sheet.source }); missing = {}; draw(); } })}</li>`)}</ul></section>` : nothing}
  <form class="ok-fill ok-writes-in rq-form" data-rq-form="reply" novalidate @submit=${save}>
    <label><span>${t.text}</span><textarea name="text" rows="5" maxlength="4000" aria-invalid=${bad("text")} aria-describedby=${why("text")} .value=${text} @input=${(event) => draft.put({ text: event.target.value })}></textarea>${fault("text")}</label>
    <label><span>${t.source}</span><input name="source" maxlength="300" autocomplete="off" placeholder=${t.sourceHint} aria-invalid=${bad("source")} aria-describedby=${why("source")} .value=${source} @input=${(event) => draft.put({ source: event.target.value })}>${fault("source")}</label>
    ${formEnd(one, correcting ? t.correct : t.send)}
  </form>${one.reference && !correcting ? html`<div class="rq-instead"><p class="rq-by">${T.decide.instead}</p><div class="rq-card-do">${button({ label: T.decide.answerApart, disabled: state.busy, click: sendApart })}</div></div>` : nothing}`;
}

const KEY = "new";
/** The areas that can be asked about a client: never one's own, and only the ones that work with it. */
const askable = (board, client) => board.areas.filter((area) => area.id !== board.actor.area && (!client || area.clients?.includes(client)));
let loadingOrder = false;
/** The order that the guide of the demonstration offers comes already written, and it is sent like any other request. */
async function takeOrder() {
  if (loadingOrder) return;
  loadingOrder = true;
  const order = await readOrder();
  if (order?.to) draftOf(KEY).put({ kind: "assignment", to: order.to, subject: order.subject, text: order.text });
  loadingOrder = false;
  go({ view: state.place.view, form: "1" }, { replace: true });
}
/** @param {{ close: () => void, ask: (saved: object) => void }} o  ask: what is done with an answer that nobody has confirmed today */
export function newRequest({ close, ask }) {
  const { board } = state, t = T.form, draft = draftOf(KEY), now = draft.get(), may = board.clients.filter(({ id }) => board.grants.ask.includes(id));
  if (state.place.form === "orden") takeOrder();
  const client = now.client_id && may.some(({ id }) => id === now.client_id) ? now.client_id : may.length === 1 ? may[0].id : "";
  const areas = askable(board, client), to = areas.some(({ id }) => id === now.to) ? now.to : areas.length === 1 ? areas[0].id : "", kind = now.kind ?? "question";
  const put = (change) => { draft.put(change); for (const name of Object.keys(change)) delete missing[name]; draw(); };
  const words = [now.subject, now.text].filter(Boolean).join(" "), found = words.length > 5 && client ? matching(board, words, { client_id: client }) : [];
  const save = async (event) => {
    event.preventDefault();
    const subject = (now.subject ?? "").trim(), text = (now.text ?? "").trim();
    if (lacking(event.target, Object.fromEntries(Object.entries({ client_id: client, to, subject, text }).filter(([, value]) => !value).map(([name]) => [name, t.missing[name]])))) return;
    const sent = await act({ action: "ask", client_id: client, to, kind, subject, text, ...(now.due ? { due: now.due } : {}) }, { done: "asked", open: true, view: "open" });
    if (sent) draft.clear();
  };
  const pick = (name, label, options, value) => html`<label><span>${label}</span><span class="ok-select"><select name=${name} aria-invalid=${bad(name)} aria-describedby=${why(name)} .value=${value} @change=${(event) => put({ [name]: event.target.value })}>
    <option value="" ?selected=${!value}>${t.pick}</option>${options.map(([id, text]) => html`<option value=${id} ?selected=${id === value}>${text}</option>`)}</select></span>${fault(name)}</label>`;
  const drop = button({ label: T.cancel, click: () => { draft.clear(); missing = {}; close(); } });
  // The same as a new to-do in Inicio: beside the list where there is room, and the whole screen on a phone.
  return html`<article class="ok-panel ok-writes is-new" aria-labelledby="ok-new-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented && !event.target.closest("input, select, textarea")) close(); }}>
    <header class="ok-panel-top"><h2 class="ok-panel-title" id="ok-new-title" tabindex="-1">${T.new}</h2>${closeButton(close)}</header>
    <form class="ok-fill rq-form" data-rq-form="new" novalidate @submit=${save}>
      ${state.problem ? problemLine(T.problems[state.problem]) : nothing}
      ${state.mine?.agent ? html`<p class="rq-by">${linkButton({ label: t.agent, href: hrefOf({ view: "agent" }) })}</p>` : nothing}
      <fieldset class="rq-kinds"><legend>${t.kind}</legend><div>${Object.entries(T.kinds).map(([id, name]) => html`<button type="button" aria-pressed=${String(id === kind)} @click=${() => put({ kind: id })}>${name}</button>`)}</div></fieldset>
      ${may.length > 1 ? pick("client_id", t.client, may.map((one) => [one.id, one.name]), client) : html`<p class="rq-only"><span>${t.client}</span>${may[0]?.name}</p>`}
      ${areas.length ? pick("to", t.to, areas.map((area) => [area.id, `${area.name} · ${area.lead}`]), to) : html`<p class="rq-only"><span>${t.to}</span>${t.noArea}</p>`}
      <label><span>${t.subject}</span><input name="subject" maxlength="160" autocomplete="off" aria-invalid=${bad("subject")} aria-describedby=${why("subject")} .value=${now.subject ?? ""} @input=${(event) => put({ subject: event.target.value })}>${fault("subject")}</label>
      <label><span>${t.text}</span><textarea name="text" rows="4" maxlength="4000" aria-invalid=${bad("text")} aria-describedby=${why("text")} .value=${now.text ?? ""} @input=${(event) => put({ text: event.target.value })}></textarea>${fault("text")}</label>
      ${state.mine?.acted === false ? html`<p class="ok-fill-note">${T.agent.real}</p>` : nothing}
      <div role="status">${found.length ? html`<section class="rq-found"><h3>${t.found}</h3><ul>${found.map((one) => html`<li><p><b>${together(one.subject)}</b> ${validity(one.answer)}</p>${quote(one.answer.text)}
        ${one.answer.holds_today === null && one.to !== board.actor.area ? button({ label: T.still.button, click: () => ask(one) }) : button({ label: T.row.open, about: one.subject, click: () => go({ view: "saved", open: one.id }) })}</li>`)}</ul></section>` : nothing}</div>
      <label><span>${t.due}</span>${dayField(now.due ?? "", (event) => put({ due: event.target.value }))}</label>
      ${to ? html`<p class="ok-fill-note">${t.reaches(first(areaOf(board, to).lead), areaOf(board, to).name)}</p>` : nothing}
      <div class="ok-fill-end"><span class="ok-writes-phone ok-writes-back">${button({ label: T.title, icon: "back", variant: "quiet", click: close })}</span><span class="ok-writes-wide">${drop}</span>${button({ label: T.send, type: "submit", variant: "primary", disabled: state.busy })}</div>
      <p class="ok-writes-phone">${drop}</p>
    </form>
  </article>`;
}
