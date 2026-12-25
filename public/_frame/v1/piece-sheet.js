// OikSys frame v1 · what there is to know before a piece is approved, the same in Piezas and in Inicio: which version is in
// front, what nobody has answered, what arrived after it, and the question, that names the version. It brings its own
// style, and Inicio asks for it only with the pieces: a company without Piezas never loads any of this.
import { html, nothing } from "./lib/lit-html.js";
import T from "./es-work.js";
import P from "./es-pieces.js";
import { shortMoment } from "./work-dates.js";
import { ask, askEnd, button, label } from "./work-controls.js";

const sheet = (file) => document.head.append(Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL("./" + file, import.meta.url).href }));
sheet("piece-sheet.css");

/** «las 16:05», «ayer», «el 22 dic»: a moment inside a sentence. */
export const moment = (iso) => { const when = shortMoment(iso); return /^\d\d:/.test(when) ? `las ${when}` : /^\d/.test(when) ? `el ${when}` : when; };
/** What the panel is of, with the version in front when the server says it. */
export const kindOf = (row) => html`<span>${T.home.sources.pieces}${row.version ? html`, ${label("version", P.version(row.version.n))}` : nothing}</span>`;
/** The same in a list, in a few words. What nobody has answered goes first. */
export const markOf = (row) => (row.news?.length ? html`<span data-warn>${row.news.some((one) => one.open) ? P.news.row.open : P.news.row[row.news.at(-1).kind]}</span>` : nothing);

const block = (title, items, row) => (items.length ? html`<section class="pz-news"><h3>${title}</h3>
  <ul>${items.map((one) => html`<li><p><b>${P.news.kinds[one.kind](one.by || P.news.somebody)}</b><span>${shortMoment(one.at)}${row.version?.at && Date.parse(one.at) < Date.parse(row.version.at) ? P.news.before(row.version.n) : nothing}</span></p>${one.text ? html`<p>${one.text}</p>` : nothing}</li>`)}</ul></section>` : nothing);
/** It goes above the buttons: approving without having read it is the mistake. */
export const newsOf = (row) => html`${block(P.news.open, row.news.filter((one) => one.open), row)}${block(row.step === "approved" ? P.news.approved : P.news.title(row.version?.n), row.news.filter((one) => !one.open), row)}`;

/** A version that arrives while a piece is open does not change under the person's eyes: it is offered, and until then nothing is decided. */
export const newerOf = (n, see) => (n ? html`<p class="ok-problem" role="alert"><span>${P.newer(n)}</span><button type="button" @click=${see}>${P.seeNewer(n)}</button></p>` : nothing);

/** «¿Aprobar…?», with the version that is approved and what there is to look at before. */
export const askApprove = (row, approve) => ask({ title: T.home.confirm.title(row.name),
  text: [row.version && P.confirm.version(row.version.n, moment(row.version.at)), row.news.some((one) => one.open) ? P.confirm.open : row.news.length && P.confirm.news, T.home.confirm.text].filter(Boolean).join(" "),
  body: (shut) => askEnd(shut, button({ label: row.version ? P.confirm.action(row.version.n) : T.home.confirm.action, variant: "primary", click: () => { shut(); approve(); } })) });
