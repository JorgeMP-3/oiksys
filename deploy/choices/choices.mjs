// The strip over the proposal: what the owner can choose by looking (docs/interface-plan.md, «What can be chosen
// there»), and what the dotted line means. It is only of the two example companies: it goes over a page already
// written, the product knows nothing about it, and when the owner has chosen this folder is deleted.
import { readFile } from "node:fs/promises";
import t from "./texts.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pair = ([name, about]) => `<b>${esc(name)}</b> ${esc(about)}`;
const options = (list) => Object.entries(list).map(([value, name]) => `<option value="${esc(value)}">${esc(name)}</option>`).join("");
const choice = ([name, [label, values]]) => `<fieldset data-choice="${name}"><legend>${esc(label)}</legend>${Object.entries(values).map(([value, text]) => `<button type="button" value="${esc(value)}">${esc(text)}</button>`).join("")}</fieldset>`;

/** @param {{ id: string, label: string }[]} roles  @param {string} current  the name of the role of who is in */
const strip = (roles, current) => `<aside class="pr-strip" aria-label="${esc(t.region)}">
<p class="pr-long">${esc(t.about)} ${pair(t.legend)}</p><p class="pr-short">${pair(t.short)}</p>
<details><summary>${esc(t.try)}</summary><div class="pr-panel">
${Object.entries(t.choices).map(choice).join("\n")}
<label>${esc(t.role)}<select data-role>${roles.map(({ id, label }) => `<option value="${esc(id)}"${label === current ? " selected" : ""}>${esc(label || t.noRole)}</option>`).join("")}</select></label>
<label>${esc(t.save[0])}<select data-save>${options(t.save[1])}</select></label>
<p><button type="button" data-restart data-failed="${esc(t.failed)}">${esc(t.restart)}</button><span role="status">${esc(t.restartAbout)}</span></p>
</div></details>
</aside>`;

const HEAD = '<script src="/demo/choices.js"></script>\n<link rel="stylesheet" href="/demo/choices.css">\n</head>';
export const withChoices = (html, { roles, current }) => html.replace("</head>", HEAD)
  .replace(/<div class="ok-frame">|<main data-ok-frame\b/, start => strip(roles, current) + "\n" + start);

const FILES = { "/demo/choices.js": ["page.js", "text/javascript"], "/demo/choices.css": ["page.css", "text/css"] };
/** @returns {Promise<{ type: string, body: Buffer } | null>} one of the two files of the strip */
export async function choicesFile(path) {
  const [name, type] = Object.hasOwn(FILES, path) ? FILES[path] : [];
  return name ? { type, body: await readFile(new URL(name, import.meta.url)) } : null;
}
