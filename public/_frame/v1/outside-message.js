// A message for a program of outside (docs/contracts/oiksys-outside-mcp-v1.md), as its person reads it in Inicio before their yes: where it goes, with
// which account of theirs, and the words, that they can correct. It is the paper of a reply by mail (mail-reply.js) with another place to go.
import { html, nothing } from "./lib/lit-html.js";
import { callsIn } from "./proposals-model.js";

export function outsideMessage(list, words, changes, disabled) {
  const [{ message, text }] = list.parts;
  // The button and the warning at the foot say whether everybody would be called: they change as soon as the words do.
  const write = (event) => { const before = callsIn(message, changes.draft(list)).join(); changes.edit(list, event.target.value); if (callsIn(message, event.target.value).join() !== before) changes.again(); };
  return html`<section class="ok-mail-reply">
    <p>${words.program} ${message.account ? html`<bdi>${message.account}</bdi>` : nothing}</p>
    <p>${message.place} <strong><bdi>${message.where}</bdi></strong></p>
    ${list.state === "prepared" ? html`<label class="ok-field">${words.words}
      <textarea class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled} .value=${changes.draft(list)} @input=${write}></textarea></label>`
      : html`<p class="ok-panel-text">${text}</p>`}
  </section>`;
}
