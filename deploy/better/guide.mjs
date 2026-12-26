// The page the owner opens first: a list of changes to say what goes in. Each one opens in its place, one at a time, with
// how it is and how it would be, a door to touch both, and what is won and lost. The marks stay in this browser until
// they are copied. The faults that are being corrected anyway come after, and nobody is asked about them.
import t from "./texts.mjs";
import PROPOSALS from "./proposals.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const g = t.guide, SIDES = [["before", "antes"], ["after", "despues"]], asked = PROPOSALS.filter(({ fault }) => !fault), faults = PROPOSALS.filter(({ fault }) => fault);
/** The door of a company: another one listens in another port of the same machine (guide.js writes it). */
const door = ([company, path], side, only) => `href="/better/go?lado=${side}&amp;a=${encodeURIComponent(path)}&amp;solo=${only}" data-company="${esc(company)}"`;

/** The two pictures of a size: on a phone, the ones of a phone, unless it only changes on a computer. */
const pictures = ({ id, name, only }) => ["phone", "mac"].filter((size) => only !== (size === "mac" ? "phone" : "computer")).map((size) => `<div class="gd-pictures" data-size="${size}"${size === "mac" || id === "turned" ? " data-wide" : ""}${only ? " data-alone" : ""}>${
  SIDES.map(([side]) => `<a href="/muestra/${id}-${size}-${side}.webp"><img src="/muestra/${id}-${size}-${side}.webp" ${size === "mac" ? 'width="1440" height="900"' : id === "turned" ? 'width="750" height="340"' : 'width="390" height="664"'} alt="${esc(g.picture(name, g[side], g.sizes[size]))}" loading="lazy" decoding="async"><span>${esc(g[side])}</span></a>`).join("")}</div>`).join("\n        ");
const pieces = (one) => [one.piece, one.also].filter(Boolean).map(([n, name]) => `${n}, ${name}`).join("; ");
const said = (label, text) => (text ? `<p><b>${esc(label)}.</b> ${esc(text)}</p>` : "");

const opened = (one, next) => `<details id="${one.id}"${one.fault ? "" : ` data-n="${one.n}"`} data-name="${esc(one.name)}"${one.only ? ` data-only="${one.only}"` : ""}>
      <summary><span class="gd-n">${one.n ?? ""}</span><span class="gd-name">${esc(one.name)}</span><b data-said></b></summary>
      <div class="gd-in">
        <p>${esc(one.short)}</p>
        ${pictures(one)}
        ${said(g.gain, one.gain)}${said(g.lose, one.lose)}${one.state ? `<p>${esc(one.state)}</p>` : ""}${said(g.note, one.note)}
        <div class="gd-touch"><p>${esc(one.go[2])}</p>
          <div class="gd-doors"><a class="gd-btn" ${door(one.go, "antes", one.id)}>${esc(g.tryBefore)}</a><a class="gd-btn" ${door(one.go, "despues", one.id)}>${esc(g.tryAfter)}</a></div>${one.more ? `
          <p><a ${door(one.more, "despues", one.id)}>${esc(one.more[2])}</a></p>` : ""}</div>${one.only ? `
        <p class="gd-there">${esc(one.only === "phone" ? g.onlyPhone : g.onlyComputer)}</p>` : ""}${one.fault ? "" : `
        <fieldset><legend>${esc(g.ask)}</legend>${Object.entries(g.answers).map(([value, label]) => `<label><input type="radio" name="${one.id}" value="${value}"><span>${esc(label)}</span></label>`).join("")}</fieldset>`}
        <details class="gd-why"><summary>${esc(g.why)}</summary>${said(g.base, one.base)}${said(g.piece, pieces(one) + ".")}</details>${next ? `
        <button type="button" class="gd-btn gd-next" data-next="${next.id}">${esc(g.next)}: ${esc(next.name)}</button>` : ""}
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
    <div class="gd-sizes" role="group" aria-label="${esc(g.see)}"><button type="button" data-see="mac" aria-pressed="true">${esc(g.sizes.mac)}</button><button type="button" data-see="phone" aria-pressed="false">${esc(g.sizes.phone)}</button></div>
  </header>
  <section class="gd-list" aria-label="${esc(g.list)}">
    ${asked.map((one, i) => opened(one, asked[i + 1])).join("\n    ")}
  </section>
  ${faults.length ? `<section class="gd-list"><h2>${esc(g.faults)}</h2><p>${esc(g.faultsAbout)}</p>
    ${faults.map((one) => opened(one)).join("\n    ")}
  </section>` : ""}
  <section class="gd-whole"><h2>${esc(g.whole)}</h2>
    <div class="gd-doors"><a class="gd-btn" ${door(["example", "/next/"], "antes", "")}>${esc(g.allBefore)}</a><a class="gd-btn" ${door(["example", "/next/"], "despues", "")}>${esc(g.allAfter)}</a></div>
    <p>${esc(g.others)} <a ${door(["workshop", "/next/"], "despues", "")}>${esc(g.workshop)}</a> · <a ${door(["clinic", "/next/"], "despues", "")}>${esc(g.clinic)}</a></p>
    <details class="gd-why"><summary>${esc(g.know)}</summary>${g.knows.map((line) => `<p>${esc(line)}</p>`).join("")}</details>
  </section>
</main>
<footer><p role="status" data-count></p><button type="button" class="gd-btn is-main" data-copy>${esc(g.copy)}</button></footer>
<dialog data-answer aria-label="${esc(g.answer)}"><p>${esc(g.byHand)}</p><textarea readonly rows="8"></textarea><button type="button" class="gd-btn" data-close>${esc(g.close)}</button></dialog>
<script type="application/json" id="gd-words">${JSON.stringify({ count: g.count, copied: g.copied, copy: g.copy, answers: g.answers, lines: g.lines }).replaceAll("<", "\\u003c")}</script>
</body>
</html>
`;
