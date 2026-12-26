// The page the owner opens first: each proposal with how it is and how it would be, a door to touch both, and what is
// won and lost with it. He marks what goes in, and the marks stay in this browser until he copies his answer.
import t from "./texts.mjs";
import PROPOSALS from "./proposals.mjs";

const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const g = t.guide, SIDES = [["before", "antes"], ["after", "despues"]];
/** The door of a company: another one listens in another port of the same machine (guide.js writes it). */
const door = ([company, path], side, only) => `href="/better/go?lado=${side}&amp;a=${encodeURIComponent(path)}&amp;solo=${only}" data-company="${esc(company)}"`;

function pictures({ id, name, only }) {
  const of = (size) => SIDES.map(([side]) => `<a href="/muestra/${id}-${size}-${side}.webp"><img src="/muestra/${id}-${size}-${side}.webp" alt="${esc(g.picture(name, g[side], g.sizes[size]))}" loading="lazy" decoding="async"><span>${esc(g[side])}</span></a>`).join("");
  const none = (size) => `<p class="gd-same">${esc(g.same[size])}</p>`;
  return `<div class="gd-pictures" data-size="phone"${only === "computer" ? "" : id === "turned" ? ' data-wide' : ""}>${only === "computer" ? none("phone") : of("phone")}</div>
      <div class="gd-pictures" data-size="mac" data-wide>${only === "phone" ? none("mac") : of("mac")}</div>`;
}

const proposal = (one) => `<article class="gd-one" id="${one.id}" data-n="${one.n}" data-name="${esc(one.name)}">
      <h2><span>${one.n}</span>${esc(one.name)}</h2>
      <p class="gd-short">${esc(one.short)}</p>
      ${pictures(one)}
      <p class="gd-try">${esc(one.go[2])}</p>
      <div class="gd-doors"><a class="gd-btn" ${door(one.go, "antes", one.id)}>${esc(g.tryBefore)}</a><a class="gd-btn is-main" ${door(one.go, "despues", one.id)}>${esc(g.tryAfter)}</a></div>
      <dl>
        <div><dt>${esc(g.gain)}</dt><dd>${esc(one.gain)}</dd></div>
        <div><dt>${esc(g.lose)}</dt><dd>${esc(one.lose)}</dd></div>
        <div><dt>${esc(g.base)}</dt><dd>${esc(one.base)}</dd></div>
        <div><dt>${esc(g.piece)}</dt><dd>${esc([one.piece, one.also].filter(Boolean).map(([n, name]) => `${n} · ${name}`).join("; "))}</dd></div>
        ${one.works ? `<div class="gd-not"><dt>${esc(g.works)}</dt><dd>${esc(one.works)}</dd></div>` : ""}
      </dl>
      <fieldset><legend>${esc(g.ask(one.name))}</legend>${Object.entries(g.answers).map(([value, label]) => `<label><input type="radio" name="${one.id}" value="${value}"><span>${esc(label)}</span></label>`).join("")}</fieldset>
    </article>`;

export const guide = ({ ports }) => `<!doctype html>
<html lang="es" data-ports="${esc(JSON.stringify(ports))}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>${esc(g.title)} · OikSys</title>
<link rel="stylesheet" href="/_frame/v1/tokens.css">
<link rel="stylesheet" href="/better/guide.css">
<script type="module" src="/better/guide.js"></script>
</head>
<body class="ok">
<main>
  <header>
    <p class="gd-brand">OikSys</p>
    <h1>${esc(g.title)}</h1>
    <p>${esc(g.about(PROPOSALS.length))}</p>
    <div class="gd-doors"><a class="gd-btn" ${door(["example", "/next/"], "antes", "")}>${esc(g.allBefore)}</a><a class="gd-btn is-main" ${door(["example", "/next/"], "despues", "")}>${esc(g.allAfter)}</a></div>
    <p class="gd-more">${esc(g.others)} <a ${door(["workshop", "/next/"], "despues", "")}>${esc(g.workshop)}</a> · <a ${door(["clinic", "/next/"], "despues", "")}>${esc(g.clinic)}</a></p>
    <details><summary>${esc(g.know)}</summary><ul>${g.knows.map((line) => `<li>${esc(line)}</li>`).join("")}</ul></details>
  </header>
  <nav aria-label="${esc(g.list)}"><ol>${PROPOSALS.map(({ id, name }) => `<li><a href="#${id}">${esc(name)}</a><b data-said="${id}"></b></li>`).join("")}</ol></nav>
  <div class="gd-sizes" role="group" aria-label="${esc(g.see)}"><button type="button" data-see="phone" aria-pressed="true">${esc(g.sizes.phone)}</button><button type="button" data-see="mac" aria-pressed="false">${esc(g.sizes.mac)}</button></div>
  ${PROPOSALS.map(proposal).join("\n    ")}
  <section class="gd-rest"><h2>${esc(g.restTitle)}</h2>${g.rest.map((line) => `<p>${esc(line)}</p>`).join("")}</section>
</main>
<footer><p role="status" data-count></p><button type="button" class="gd-btn is-main" data-copy>${esc(g.copy)}</button></footer>
<dialog data-answer aria-label="${esc(g.answer)}"><p>${esc(g.byHand)}</p><textarea readonly rows="8"></textarea><button type="button" class="gd-btn" data-close>${esc(g.close)}</button></dialog>
<script type="application/json" id="gd-words">${JSON.stringify({ count: g.count, copied: g.copied, copy: g.copy, answers: g.answers, lines: g.lines }).replaceAll("<", "\\u003c")}</script>
</body>
</html>
`;
