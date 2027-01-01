// A reply inside the existing decision in Inicio, and what became of it or of a message (outside-message.js). Neither address is editable or shortened.
import { html, nothing } from "./lib/lit-html.js";
import { endingOf } from "./proposals-model.js";
import { wholeBox } from "./whole-box.js";
import { headOf } from "./yours.js";

export function replyResult(part, words) {
  const { said, why } = endingOf(words, part);
  return [said, why].filter(Boolean).join(" ");
}

/** From whom it goes, as whoever receives it reads it: their name here and their address. Of one that has left only the address is kept. */
export const sender = (words, { name, from }) => html`${words.from} ${name ? html`<bdi>${name}</bdi> · ` : nothing}<bdi dir="ltr">${from}</bdi>`;

export function mailReply(list, words, changes, disabled) {
  const [{ reply, text, question }] = list.parts;
  // What the provider asks about is what was said yes to, and it is not corrected any more.
  const edit = list.state === "prepared" && reply.ready && !question;
  // Whoever is about to answer reads it before the address, and not in small after it.
  const forged = list.state === "prepared" && reply.check === "failed";
  return html`<section class="ok-mail-reply">
    ${forged ? html`<p class="ok-alert is-warn"><span>${words.forged}</span></p>` : nothing}
    ${list.state === "prepared" && reply.answered ? html`<p class="ok-alert is-warn"><span>${words.answered[reply.answered](reply.answered_on)}</span></p>` : nothing}
    ${reply.received ? html`<p>${words.received} <time datetime=${reply.received_at} title=${reply.received}>${reply.received}</time></p>` : nothing}
    <p>${words.to} <strong><bdi dir="ltr">${reply.to}</bdi></strong></p>
    ${forged ? nothing : html`<p class="ok-meta">${words.check[reply.check]}</p>`}
    <p>${sender(words, reply)}</p>
    ${edit ? html`<div class="ok-field">${headOf(words.words, "ok-own-words", list, changes, disabled)}
      <textarea id="ok-own-words" class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled}
        .value=${changes.draft(list)} @input=${event => changes.edit(list, event.target.value)} ${wholeBox()}></textarea></div>`
      : html`<p class="ok-panel-text">${text}</p>`}
  </section>`;
}
