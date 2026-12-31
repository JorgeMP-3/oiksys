// OikSys frame v1 · the panels of a text of «Lo que sabemos» in Inicio. Of one that somebody else has changed: what it says now,
// whose words they are and the last thing confirmed; the rest is done in the page of the client (context-changes.js). Of one that
// nobody has confirmed: the same, to be confirmed here, or corrected in that page (context-unconfirmed.js).
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import K from "./es-context.js";
import PAGES from "./pages.js";
import { button, closeButton, facts, icon, linkButton, loading, problemLine } from "./work-controls.js";
import { clientPageOf } from "./client-id.js";
import { momentOf } from "./clients-context.js";

const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, whoOf = (person) => person?.display_name || K.someone;
const wordsOf = ({ text }) => html`<div class="ok-kept-text"><p class="ok-known-text">${text}</p></div>`;
/** What was confirmed before, when it is not what it says now. */
const before = ({ title, last_confirmed: last }, confirmed) => (last ? html`<div class="ok-known-before"><span class="ok-quiet">${K.before}</span>${last.title === title ? nothing : html`<b>${last.title}</b>`}<span class="ok-known-text">${last.text}</span><span class="ok-quiet">${confirmed(last.confirmed)}</span></div>` : nothing);
/** `more`: the facts besides the client. */
function panelOf(row, { title = row.title, more = [], href, close }, content) {
  return html`<article class="ok-panel is-request" data-of=${row.id} aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
    <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
    <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${title}</h2>
    ${facts([[T.home.facts.client, href ? html`<a href=${href}>${row.client.name}</a>` : row.client.name], ...more])}
    ${content}
  </article>`;
}

/**
 * @param {{ changed: ReturnType<typeof import("./context-changes.js").createChanged>, timeZone?: string, close: () => void }} o
 * @returns {{ panel: (row: object) => unknown, follow: () => void }}
 */
export function changedView({ changed, timeZone, close }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone), confirmed = (one) => K.confirmed(whoOf(one.by), when(one.at));
  function now(text, row) {
    const { version, written_by: by, written_at: at, confirmed: yes, may } = text;
    // What a request wrote took the place of the other when it was approved, and that is the hour of the row.
    return html`${wordsOf(text)}
      ${quiet(`${K.changed.said(whoOf(by), when(version === row.version ? row.at : at))} ${yes ? confirmed(yes) : may?.confirm ? K.waits.you : K.waits.other}`)}
      ${before(text, confirmed)}`;
  }
  function panel(row) {
    const { kind, text } = changed.open(row), href = clientPageOf(row.client.id, PAGES.clients), title = text?.title ?? row.title;
    return panelOf(row, { title, href, close, more: [[K.changed.before, row.was !== title && row.was]] }, html`
      ${kind === "loading" ? loading() : kind === "gone" ? quiet(K.changed.gone) : text ? now(text, row) : problemLine(K.changed.down, html`<button type="button" @click=${() => changed.look()}>${T.retry}</button>`)}
      ${text && href ? html`<div class="ok-panel-do">${linkButton({ label: K.changed.open(row.client.name), href: clientPageOf(row.client.id, PAGES.clients, text), variant: "primary" })}</div>` : nothing}`);
  }
  return { panel, follow: () => {} };
}

/**
 * @param {{ pending: ReturnType<typeof import("./context-unconfirmed.js").createUnconfirmed>, me: string, timeZone?: string, close: () => void }} o  me: who this person is
 * @returns {{ panel: (row: object) => unknown, follow: () => void }}
 */
export function unconfirmedView({ pending, me, timeZone, close }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone), confirmed = (one) => K.confirmed(whoOf(one.by), when(one.at)), U = K.unconfirmed;
  function panel(row) {
    const { kind, text, busy, problem } = pending.open(row), may = text?.may ?? {}, href = clientPageOf(row.client.id, PAGES.clients), at = text && clientPageOf(row.client.id, PAGES.clients, text);
    const wrote = () => (text.written_by?.id === me ? U.yours(when(text.written_at)) : K.wrote(whoOf(text.written_by), when(text.written_at)));
    const said = problem && (typeof K.acted[problem] === "string" ? K.acted[problem] : (K.acted[problem] ?? K.acted.down).confirmed);
    return panelOf(row, { title: text?.title, href, close }, kind === "loading" ? loading() : kind === "gone" ? quiet(U.gone) : !text ? problemLine(U.down, html`<button type="button" @click=${() => pending.look()}>${T.retry}</button>`) : html`
      ${/* The words in front are others: a tap that was on its way to «Confirmar» is not of these (twice.js). */ said ? html`<div class=${problem === "changed" ? "ok-changed" : nothing}>${problemLine(said)}</div>` : nothing}
      ${wordsOf(text)}
      ${quiet(`${wrote()} ${may.confirm && !text.confirmed ? U.ask[may.edit ? "edit" : "read"] : ""}`)}
      ${before(text, confirmed)}
      <div class="ok-panel-do">
        ${may.confirm && !text.confirmed ? button({ label: busy ? K.busy.confirmed : K.acts.confirm, about: text.title, variant: "primary", disabled: Boolean(busy), click: pending.confirm }) : nothing}
        ${at ? linkButton({ label: may.edit ? U.edit : U.open(row.client.name), href: may.edit ? at + "&corregir=1" : at }) : nothing}
      </div>`);
  }
  return { panel, follow: () => {} };
}
