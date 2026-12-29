// OikSys frame v1 · the panel of a text that somebody else has changed, in Inicio: what it says now, whose words they are and
// the last thing confirmed. It only reads: the rest is done in the page of the client. What it knows is in context-changes.js.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import K from "./es-context.js";
import PAGES from "./pages.js";
import { closeButton, facts, icon, linkButton, loading, problemLine } from "./work-controls.js";
import { clientPageOf } from "./client-id.js";
import { momentOf } from "./clients-context.js";

/**
 * @param {{ changed: ReturnType<typeof import("./context-changes.js").createChanged>, timeZone?: string, close: () => void }} o
 * @returns {{ panel: (row: object) => unknown, follow: () => void }}
 */
export function changedView({ changed, timeZone, close }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone), whoOf = (person) => person?.display_name || K.someone;
  const quiet = (text) => html`<p class="ok-quiet">${text}</p>`, confirmed = (one) => K.confirmed(whoOf(one.by), when(one.at));
  function now({ title, text, version, written_by: by, written_at: at, confirmed: yes, last_confirmed: last, may }, row) {
    // What a request wrote took the place of the other when it was approved, and that is the hour of the row.
    return html`<div class="ok-kept-text"><p class="ok-known-text">${text}</p></div>
      ${quiet(`${K.changed.said(whoOf(by), when(version === row.version ? row.at : at))} ${yes ? confirmed(yes) : may?.confirm ? K.waits.you : K.waits.other}`)}
      ${last ? html`<div class="ok-known-before"><span class="ok-quiet">${K.before}</span>${last.title === title ? nothing : html`<b>${last.title}</b>`}<span class="ok-known-text">${last.text}</span><span class="ok-quiet">${confirmed(last.confirmed)}</span></div>` : nothing}`;
  }
  function panel(row) {
    const { kind, text } = changed.open(row), href = clientPageOf(row.client.id, PAGES.clients), title = text?.title ?? row.title;
    return html`<article class="ok-panel is-request" aria-labelledby="ok-panel-title" @keydown=${(event) => { if (event.key === "Escape" && !event.defaultPrevented) close(); }}>
      <header class="ok-panel-top"><p class="ok-panel-kind">${icon(row.icon)}${row.label}</p>${closeButton(close)}</header>
      <h2 class="ok-panel-title" id="ok-panel-title" tabindex="-1">${title}</h2>
      ${facts([[T.home.facts.client, href ? html`<a href=${href}>${row.client.name}</a>` : row.client.name], [K.changed.before, row.was !== title && row.was]])}
      ${kind === "loading" ? loading() : kind === "gone" ? quiet(K.changed.gone) : text ? now(text, row) : problemLine(K.changed.down, html`<button type="button" @click=${() => changed.look()}>${T.retry}</button>`)}
      ${text && href ? html`<div class="ok-panel-do">${linkButton({ label: K.changed.open(row.client.name), href, variant: "primary" })}</div>` : nothing}
    </article>`;
  }
  return { panel, follow: () => {} };
}
