// A reply inside the existing decision in Inicio. Neither address is editable or shortened.
import { html } from "./lib/lit-html.js";

export function mailReply({ reply, text }, words) {
  return html`<section class="ok-mail-reply">
    <p>${words.to} <strong><bdi dir="ltr">${reply.to}</bdi></strong></p>
    <p class="ok-note">${words.check[reply.check]}</p>
    <p>${words.from} <bdi dir="ltr">${reply.from}</bdi></p>
    <p class="ok-panel-text">${text}</p>
  </section>`;
}
