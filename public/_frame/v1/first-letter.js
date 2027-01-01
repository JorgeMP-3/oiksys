// A letter that is not an answer (docs/contracts/oiksys-mail-v1.md, «Writing first»), as its person reads it in Inicio before their yes: the whole address,
// who that is and who says so, and the subject and the words, that they can correct. A contact was written by the team, so they have their face. Whoever only
// wrote to them can say to be anybody: their address goes first, and the name that they gave stays between «».
import { html, nothing } from "./lib/lit-html.js";
import { face } from "./faces.js";
import { sender } from "./mail-reply.js";
import { wholeBox } from "./whole-box.js";
import { headOf } from "./yours.js";

export function firstLetter(list, words, changes, disabled) {
  const [{ letter, text, question }] = list.parts, { contact, wrote, to, why } = letter, waits = list.state === "prepared", edit = waits && letter.ready && !why && !question;
  // The subject is one line, and all of it is in sight before the yes: its box grows as the one of the words, and what is pasted in several lines is one.
  const retitle = ({ target }) => { if (/[\r\n]/.test(target.value)) target.value = target.value.replace(/\s*[\r\n]+\s*/g, " "); changes.retitle(list, target.value); }, oneLine = event => { if (event.key === "Enter" && !event.isComposing) event.preventDefault(); };
  // Of a client that they do not see any more nothing is left here.
  if (why === "client") return nothing;
  const address = html`<strong><bdi dir="ltr">${to}</bdi></strong>`, known = wrote?.known;
  return html`<section class="ok-mail-reply">
    ${waits && !contact && wrote?.check === "failed" ? html`<p class="ok-alert is-warn"><span>${words.forged}</span></p>` : nothing}
    ${waits && letter.repeats ? html`<p class="ok-alert is-warn"><span>${words.repeats[letter.repeats.state](letter.repeats.on)}</span></p>` : nothing}
    ${contact ? html`<p class="ok-message-to">${face({ name: contact.name }, "l")}<span>${address}<br><bdi>${why ? words.before : words.card(contact)}</bdi></span></p>`
      : html`<p>${words.to} ${address}</p>
        <p>${words.wrote(wrote.name)} <time datetime=${wrote.received_at} title=${wrote.received}>${wrote.received}</time>. ${words.check[wrote.check]}.</p>
        <p>${known ? words.known(known) : words.stranger}</p>`}
    <p class="ok-meta">${sender(words, letter)}</p>
    ${edit ? html`<div class="ok-field">${headOf(words.subject, "ok-own-words", list, changes, disabled)}
        <textarea id="ok-own-words" class="ok-input is-line" rows="1" maxlength="200" required ?disabled=${disabled} .value=${changes.subject(list)} @keydown=${oneLine} @input=${retitle} ${wholeBox()}></textarea></div>
      <label class="ok-field">${words.words}
        <textarea class="ok-input" rows="4" maxlength="2048" required ?disabled=${disabled} .value=${changes.draft(list)} @input=${event => changes.edit(list, event.target.value)} ${wholeBox()}></textarea></label>`
      : html`<p class="ok-message-from"><bdi>${waits ? changes.subject(list) : list.subject}</bdi></p><p class="ok-panel-text">${waits ? changes.draft(list) : text}</p>`}
  </section>`;
}
