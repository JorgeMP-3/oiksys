// OikSys frame v1 · the paper of an answer to a question of oneself, over what waits in Inicio: who answered and when, their words, and where they stay
// written. Whatever is not theirs is not between quotes: a note that was there already, or one that somebody has changed since.
import { html, nothing } from "./lib/lit-html.js";
import { face } from "./faces.js";
import { icon } from "./work-controls.js";
import Q from "./es-requests.js";

const LONG = 120, VERY = 420;
export const capital = (text) => text.replace(/^./u, (one) => one.toUpperCase());
/** @param {{ reply: string, face: object, client: { name: string } }} row @param {{ answer: object }} request @param {{ when: (at: string) => string, whoOf: (person: object) => string, seen: (person: object) => object }} o  `seen`: with their photo */
export function replyPaper({ reply, face: who, client }, { answer: { at, choice, version, text, deleted } }, { when, whoOf, seen }) {
  const same = text && text.version === version, theirs = same && choice !== "still_right", { length } = text?.text ?? "";
  return html`<p class="ok-left-place">${face(seen(who), "l")}<span><b>${reply}</b><small>${capital(when(at))}</small></span></p>
    ${!text ? nothing : theirs ? html`<blockquote ?data-long=${length > LONG} ?data-very=${length > VERY}><q>${text.text}</q></blockquote>` : html`<p class="ok-known-text">${text.text}</p>`}
    <p class="ok-left-by">${icon(deleted ? "help" : "check")}<span>${deleted ? Q.answer.deleted(whoOf(deleted.by), when(deleted.at)) : Q.reply[theirs ? "kept" : same ? "was" : "changed"](client.name)}${text ? html`<small>«${text.title}»</small>` : nothing}</span></p>`;
}
