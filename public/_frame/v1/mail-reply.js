// A reply inside the existing decision in Inicio, and what became of it or of a message (outside-message.js). Neither address is editable or shortened.
import { html, nothing } from "./lib/lit-html.js";

export function replyResult(part, words) {
  if (part.outcome?.[0] === "done") return words.done();
  if (part.outcome?.[0] !== "none") return words.unknown;
  return words.part() + " " + (words.why?.[part.reason] ? words.why[part.reason] : part.reason === "access" ? words.access : part.reason === "answered" ? words.already : part.reason === "changed" || part.reason === "gone" ? words.changed : words.stopped);
}

export function mailReply(list, words, changes, disabled) {
  const [{ reply, text }] = list.parts;
  const edit = list.state === "prepared" && reply.ready;
  return html`<section class="ok-mail-reply">
    ${list.state === "prepared" && reply.answered ? html`<p class="ok-alert is-warn"><span>${words.answered[reply.answered](reply.answered_on)}</span></p>` : nothing}
    ${reply.received ? html`<p>${words.received} <time datetime=${reply.received_at} title=${reply.received}>${reply.received}</time></p>` : nothing}
    <p>${words.to} <strong><bdi dir="ltr">${reply.to}</bdi></strong></p>
    <p class="ok-meta">${words.check[reply.check]}</p>
    <p>${words.from} <bdi dir="ltr">${reply.from}</bdi></p>
    ${edit ? html`<label class="ok-field">${words.words}
      <textarea class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled}
        .value=${changes.draft(list)} @input=${event => changes.edit(list, event.target.value)}></textarea></label>`
      : html`<p class="ok-panel-text">${text}</p>`}
  </section>`;
}
