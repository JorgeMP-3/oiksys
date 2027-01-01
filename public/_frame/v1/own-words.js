// One new thing that an agent prepared, as its person reads it before their yes and can correct it (docs/contracts/oiksys-proposals-v1.md#words-that-its-person-can-correct):
// who will have it, with their face, and its title and its text, that leave as they are left here.
import { html } from "./lib/lit-html.js";
import { face } from "./faces.js";
import { wholeBox } from "./whole-box.js";
import { headOf } from "./yours.js";

export function ownWords(list, words, changes, disabled) {
  const [{ items: [{ who, notes }] }] = list.parts;
  // The title is one line, and all of it is in sight before the yes: its box grows, and what is pasted in several lines is one.
  const retitle = ({ target }) => { if (/[\r\n]/.test(target.value)) target.value = target.value.replace(/\s*[\r\n]+\s*/g, " "); changes.retitle(list, target.value); }, oneLine = (event) => { if (event.key === "Enter" && !event.isComposing) event.preventDefault(); };
  return html`<ol>${who.map((one) => html`<li><span class="ok-changes-who">${face(one, "l")}</span><div><b><bdi>${words.you ?? one.name}</bdi></b><small>${words.has}</small></div></li>`)}</ol>
    <div class="ok-changes-words">
      ${notes.map((note) => html`<p class="ok-alert is-warn"><span>${note}</span></p>`)}
      <div class="ok-field">${headOf(words.title_, "ok-own-words", list, changes, disabled)}
        <textarea id="ok-own-words" class="ok-input is-line" rows="1" maxlength=${list.words.title} required ?disabled=${disabled} .value=${changes.subject(list)} @keydown=${oneLine} @input=${retitle} ${wholeBox()}></textarea></div>
      <label class="ok-field">${words.text}
        <textarea class="ok-input" rows="3" maxlength=${list.words.text} ?disabled=${disabled} .value=${changes.draft(list)} @input=${(event) => changes.edit(list, event.target.value)} ${wholeBox()}></textarea></label>
    </div>`;
}
