// The page the owner opens first: a list of changes to say what goes in. Each one opens in its place, one at a time, with
// how it is and how it would be, which is enough to answer, a door for whoever doubts, and what is won and lost. The last box
// is of all the small ones together: they are answered with one mark, and any of them can be left out of it. The marks stay
// in this browser until they are copied, with the names and not with a number: the order may change. The faults that are
// being corrected anyway come after, and nobody is asked about them.
import t from "./texts.mjs";
import PROPOSALS, { LEFT } from "./proposals.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const g = t.guide, SIDES = ["before", "after"], asked = PROPOSALS.filter(({ fault, fix }) => !fault && !fix), fixes = PROPOSALS.filter(({ fix }) => fix), faults = PROPOSALS.filter(({ fault }) => fault);
/** The door of a company, on the new side: another one listens in another port of the same machine (guide.js writes it). */
const door = ([company, path, , draft], only, side = "despues") => `href="/better/go?lado=${side}&amp;a=${encodeURIComponent(path)}&amp;solo=${only}&amp;nuevo" data-company="${esc(company)}"${draft ? ` data-draft="${esc(JSON.stringify(draft))}"` : ""}`;

/** The two pictures of a size: on a phone, the ones of a phone, unless it only changes on a computer. */
const pictures = ({ id, name, only }) => ["phone", "mac"].filter((size) => only !== (size === "mac" ? "phone" : "computer")).map((size) => `<div class="gd-pictures" data-size="${size}"${size === "mac" || id === "turned" ? " data-wide" : ""}${only ? " data-alone" : ""}>${
  SIDES.map((side) => `<button type="button" data-side="${side}"><img src="/muestra/${id}-${size}-${side}.webp" ${size === "mac" ? 'width="1440" height="900"' : id === "turned" ? 'width="750" height="340"' : 'width="390" height="664"'} alt="${esc(g.picture(name, g[side], g.sizes[size]))}" loading="lazy" decoding="async"><span><b>${esc(g[side])}</b> <i>${esc(g.enlarge)}</i></span></button>`).join("")}</div>`).join("\n        ");
const pieces = (one) => [one.piece, one.also].filter(Boolean).map(([n, name]) => `${n}, ${name}`).join("; ");
const said = (label, text) => (text ? `<p><b>${esc(label)}.</b> ${esc(text)}</p>` : "");

/** The question of a box, and the way to the next one. */
const ask = (id, legend, next) => `
        <fieldset><legend>${esc(legend)}</legend>${Object.entries(g.answers).map(([value, label]) => `<label><input type="radio" name="${id}" value="${value}"><span>${esc(label)}</span></label>`).join("")}</fieldset>${next ? `
        <button type="button" class="gd-btn gd-next" data-next="${next.id}">${esc(g.next)}: ${esc(next.name)}</button>` : ""}`;
const opened = (one, next) => `<details id="${one.id}"${one.fault || one.fix ? "" : ` data-ask="${esc(one.name)}"`}${one.only ? ` data-only="${one.only}"` : ""}>
      <summary><span class="gd-name">${esc(one.name)}</span><b data-said></b></summary>
      <div class="gd-in">
        <p>${esc(one.short)}</p>
        ${pictures(one)}
        <div class="gd-touch"><a class="gd-btn" ${door(one.go, one.id)}>${esc(g.try)}</a><p>${esc(one.go[2])}${one.more ? ` <a ${door(one.more, one.id)}>${esc(one.more[2])}</a>` : ""}</p></div>${one.only ? `
        <p class="gd-there">${esc(one.only === "phone" ? g.onlyPhone : g.onlyComputer)}</p>` : ""}
        ${said(g.gain, one.gain)}${said(g.lose, one.lose)}${one.state ? `<p>${esc(one.state)}</p>` : ""}${said(g.note, one.note)}
        <details class="gd-why"><summary>${esc(g.why)}</summary>${said(g.base, one.base)}${said(g.piece, pieces(one) + ".")}</details>${one.fault || one.fix ? "" : ask(one.id, g.ask, next)}
      </div>
    </details>`;
const all = { id: "fixes", name: g.fixes(fixes.length) };
/** One of the small ones, with the mark that says that it goes with the others. */
const small = (one) => `<div class="gd-small">${opened(one)}<label><input type="checkbox" checked data-with="${one.id}" aria-label="${esc(g.keep(one.name))}"></label></div>`;
const together = () => `<details id="${all.id}" data-ask="${esc(all.name)}">
      <summary><span class="gd-name">${esc(all.name)}</span><b data-said></b></summary>
      <div class="gd-in">
        <p>${esc([g.fixesAbout, ...fixes.map(({ aloud }) => aloud).filter(Boolean)].join(" "))}</p>
        <div class="gd-list is-in">
    ${fixes.map(small).join("\n    ")}
        </div>${ask(all.id, g.askAll)}
      </div>
    </details>`;

export const guide = ({ ports }) => `<!doctype html>
<html lang="es" data-ports="${esc(JSON.stringify(ports))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(g.title)}</title>
<link rel="stylesheet" href="/_frame/v1/tokens.css">
<link rel="stylesheet" href="/better/guide.css">
<script type="module" src="/better/guide.js"></script>
</head>
<body class="ok">
<main>
  <header>
    <h1>${esc(g.title)}</h1>
    <p>${esc(g.about(asked.length))}</p>
    <p class="gd-than">${esc(g.than)}</p>
    <div class="gd-sizes" role="group" aria-label="${esc(g.see)}"><button type="button" data-see="mac" aria-pressed="true">${esc(g.sizes.mac)}</button><button type="button" data-see="phone" aria-pressed="false">${esc(g.sizes.phone)}</button></div>
  </header>
  <section class="gd-list" aria-label="${esc(g.list)}">
    ${asked.map((one, i) => opened(one, asked[i + 1] ?? (fixes.length ? all : null))).join("\n    ")}${fixes.length ? `
    ${together()}` : ""}
  </section>
  ${faults.length ? `<section class="gd-list"><h2>${esc(g.faults)}</h2><p>${esc(g.faultsAbout)}</p>
    ${faults.map((one) => opened(one)).join("\n    ")}
  </section>` : ""}
  ${LEFT.length ? `<section class="gd-left"><h2>${esc(g.left)}</h2>${LEFT.map(([name, why]) => `<p><b>${esc(name)}</b>: ${esc(why)}.</p>`).join("")}</section>` : ""}
  <section class="gd-whole"><h2>${esc(g.whole)}</h2>
    <div class="gd-doors"><a class="gd-btn" ${door(["example", "/next/"], "", "antes")}>${esc(g.allBefore)}</a><a class="gd-btn" ${door(["example", "/next/"], "")}>${esc(g.allAfter)}</a></div>
    <p>${esc(g.others)} <a ${door(["workshop", "/next/"], "")}>${esc(g.workshop)}</a> · <a ${door(["clinic", "/next/"], "")}>${esc(g.clinic)}</a></p>
    <details class="gd-why"><summary>${esc(g.know)}</summary>${g.knows.map((line) => `<p>${esc(line)}</p>`).join("")}</details>
  </section>
</main>
<footer><p role="status" data-count></p><button type="button" class="gd-btn is-main" data-copy>${esc(g.copy)}</button></footer>
<dialog data-answer aria-label="${esc(g.answer)}"><p>${esc(g.byHand)}</p><textarea readonly rows="8"></textarea><button type="button" class="gd-btn" data-close>${esc(g.close)}</button></dialog>
<dialog data-large aria-label="${esc(g.pictures)}"><header><div class="gd-sides" role="group" aria-label="${esc(t.bar.sides)}">${SIDES.map((side) => `<button type="button" data-show="${side}">${esc(g[side])}</button>`).join("")}</div><button type="button" class="gd-btn" data-shut>${esc(g.close)}</button></header><button type="button" class="gd-large" data-turn><img alt=""></button></dialog>
<script type="application/json" id="gd-words">${JSON.stringify({ count: g.count, copied: g.copied, copy: g.copy, some: g.some, answers: g.answers, lines: g.lines, fixes: ["", ...fixes.map((_, i) => g.fixes(i + 1))] }).replaceAll("<", "\\u003c")}</script>
</body>
</html>
`;
