// A message for a program of outside (docs/contracts/oiksys-outside-mcp-v1.md), as its person reads it in Inicio before their yes: where it goes, with
// which account of theirs, and the words, that they can correct. It is the paper of a reply by mail (mail-reply.js) with another place to go.
// For somebody of the company (docs/contracts/oiksys-telegram-v1.md), their face, and above the words the line that they will read with them. Once it
// has left, the sentence of the result already says by which way.
import { html, nothing } from "./lib/lit-html.js";
import { face } from "./faces.js";
import { callsIn } from "./proposals-model.js";
import { wholeBox } from "./whole-box.js";
import { headOf } from "./yours.js";

export function outsideMessage(list, words, changes, disabled) {
  const [{ message, text, items }] = list.parts, says = message.from ? words.says(message.from) : null;
  // The button and the warning at the foot say whether everybody would be called: they change as soon as the words do.
  const write = (event) => { const before = callsIn(message, changes.draft(list)).join(); changes.edit(list, event.target.value); if (callsIn(message, event.target.value).join() !== before) changes.again(); };
  return html`<section class="ok-mail-reply">
    ${message.from && list.good ? nothing : html`<p>${words.program} ${message.account ? html`<bdi>${message.account}</bdi>` : nothing}</p>`}
    ${message.from ? html`<p class="ok-message-to">${face(items?.[0]?.who[0] ?? { name: message.where }, "l")}<span>${message.place} <strong><bdi>${message.where}</bdi></strong></span></p>` : html`<p>${message.place} <strong><bdi>${message.where}</bdi></strong></p>`}
    ${says ? html`<p class="ok-message-from"><bdi>${says}</bdi></p>` : nothing}
    ${list.state === "prepared" ? html`<div class="ok-field">${headOf(words.words, "ok-own-words", list, changes, disabled)}
      <textarea id="ok-own-words" class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled} .value=${changes.draft(list)} @input=${write} ${wholeBox()}></textarea></div>`
      : html`<p class="ok-panel-text">${text}</p>`}
    ${message.adds && list.state === "prepared" ? html`<p class="ok-quiet">${message.adds}</p>` : nothing}
  </section>`;
}
