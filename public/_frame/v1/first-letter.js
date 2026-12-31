// A letter that is not an answer (docs/contracts/oiksys-mail-v1.md, «Writing first»), as its person reads it in Inicio before their yes: the whole address,
// who that is and who says so, and the subject and the words, that they can correct. A contact was written by the team, so they have their face. Whoever only
// wrote to them can say to be anybody: their address goes first, and the name that they gave stays between «».
import { html, nothing } from "./lib/lit-html.js";
import { face } from "./faces.js";

export function firstLetter(list, words, changes, disabled) {
  const [{ letter, text }] = list.parts, { contact, wrote, to, from, why } = letter, edit = list.state === "prepared" && letter.ready && !why;
  // Of a client that they do not see any more nothing is left here.
  if (why === "client") return nothing;
  const address = html`<strong><bdi dir="ltr">${to}</bdi></strong>`, known = wrote?.known;
  return html`<section class="ok-mail-reply">
    ${contact ? html`<p class="ok-message-to">${face({ name: contact.name }, "l")}<span>${address}<br><bdi>${why ? words.before : words.card(contact)}</bdi></span></p>`
      : html`<p>${words.to} ${address}</p>
        <p>${words.wrote(wrote.name)} <time datetime=${wrote.received_at} title=${wrote.received}>${wrote.received}</time>. ${words.check[wrote.check]}.</p>
        <p>${known ? words.known(known) : words.stranger}</p>`}
    <p class="ok-meta">${words.from} <bdi dir="ltr">${from}</bdi></p>
    ${edit ? html`<label class="ok-field">${words.subject}
        <input class="ok-input" type="text" maxlength="200" required ?disabled=${disabled} .value=${changes.subject(list)} @input=${event => changes.retitle(list, event.target.value)}></label>
      <label class="ok-field">${words.words}
        <textarea class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled} .value=${changes.draft(list)} @input=${event => changes.edit(list, event.target.value)}></textarea></label>`
      : html`<p class="ok-message-from"><bdi>${list.subject}</bdi></p><p class="ok-panel-text">${text}</p>`}
  </section>`;
}
