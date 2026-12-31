// The pages of the place itself: the list, and what is read where there is no page yet. Everything that comes from a page
// is written by whoever made it, so it goes escaped.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { folderOf, pagesShown, stateOf } from "./paths.mjs";
import es from "./es.mjs";

export const FONTS = `@font-face { font-family: "OK Archivo"; src: url("/_frame/v1/fonts/archivo-latin-standard-5.3.0.woff2") format("woff2"); font-weight: 100 900; font-stretch: 62% 125%; font-display: swap; }
@font-face { font-family: "OK Mono"; src: url("/_frame/v1/fonts/jetbrains-mono-latin-wght-5.3.0.woff2") format("woff2"); font-weight: 100 800; font-display: swap; }
`;

const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Title, what for and who made it, with null where the card of the page still has the words of the template. */
export function cardOf(manifest) {
  const said = (text, sample) => (typeof text === "string" && text.trim() && !sample.test(text) ? text.trim() : null);
  return { title: manifest.titulo, purpose: said(manifest.descripcion, /^Escribe aquí/), owner: said(manifest.dueno?.nombre, /^Tu nombre$/) };
}

const page = (title, body, refresh = "") => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${refresh}
<title>${esc(title)}</title><link rel="stylesheet" href="/_shell/v1/shell.css"><style>
${FONTS}body.ox { margin: 0; background: var(--ox-surface); font-size: 16px; line-height: 1.5; }
main { max-width: 1120px; margin: 0 auto; padding: 56px 32px 80px; }
h1 { margin: 0; font-size: clamp(28px, 4vw, 40px); font-weight: 750; font-stretch: 115%; line-height: 1.1; letter-spacing: -0.02em; }
main > p { margin: 12px 0 0; color: var(--ox-fg-2); }
ul { list-style: none; margin: 48px 0 0; padding: 0; display: grid; gap: 48px 40px; grid-template-columns: repeat(auto-fill, minmax(min(100%, 460px), 1fr)); }
li a { display: block; color: inherit; text-decoration: none; }
li a:focus-visible, p a:focus-visible { outline: 2px solid var(--ox-focus); outline-offset: 4px; }
.picture { display: grid; place-items: center; aspect-ratio: 16 / 10; overflow: hidden; background: var(--ox-surface-2); }
.picture img { width: 100%; height: 100%; object-fit: cover; object-position: top; display: block; }
.picture span { font-size: 32px; font-weight: 750; font-stretch: 115%; color: var(--ox-fg-3); padding: 24px; text-align: center; }
h2 { margin: 16px 0 0; font-size: 20px; font-weight: 650; line-height: 1.3; }
li a:hover h2 { text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 1px; }
li p { margin: 4px 0 0; color: var(--ox-fg-2); }
li .who { margin-top: 8px; font-size: 14px; }
</style></head><body class="ox"><main>${body}</main></body></html>`;

export function listPage() {
  const all = pagesShown().map((name) => {
    const { shown, when } = stateOf(name), version = shown.at(-1), folder = folderOf(name, version);
    return { name, version, when: new Date(when), /* the last one that there is */ picture: shown.toReversed().find((v) => existsSync(path.join(folderOf(name, v), "pictures", "list.png"))), ...cardOf(JSON.parse(readFileSync(path.join(folder, "oiksys-modulo.json"), "utf8"))) };
  }).sort((a, b) => b.when - a.when);
  const items = all.map((one) => `<li><a href="/m/${one.name}/"><div class="picture">${one.picture ? `<img src="/_place/${one.name}/${one.picture}.png" alt="">` : `<span>${esc(one.title)}</span>`}</div>
<h2>${esc(one.title)}</h2><p>${esc(one.purpose ?? es.list.noPurpose)}</p><p class="who">${one.owner ? `${esc(es.list.madeBy(one.owner))} · ` : ""}<time datetime="${one.when.toISOString()}">${es.list.changed(one.when)}</time></p></a></li>`).join("");
  return page(es.list.title, `<h1>${es.list.title}</h1><p>${es.list.lede}</p>${items ? `<ul>${items}</ul>` : `<p>${es.list.none}</p>`}`);
}
export const missingPage = () => page(es.missing.title, `<h1>${es.missing.title}</h1><p>${es.missing.text}</p><p><a href="/">${es.missing.link}</a></p>`, '<meta http-equiv="refresh" content="3">');
export const troublePage = () => page(es.trouble.title, `<h1>${es.trouble.title}</h1><p>${es.trouble.text}</p>`, '<meta http-equiv="refresh" content="3">');
