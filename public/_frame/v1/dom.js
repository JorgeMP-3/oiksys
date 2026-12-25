// OikSys frame v1 · the helpers every frame script needs. Text goes in as text, never as HTML.
export function el(tag, attrs = {}, ...children) {
  const svg = tag === "svg" || tag === "path";
  const node = svg ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value == null || value === false) continue;
    if (name === "text") node.textContent = value;
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...children.filter((child) => child != null && child !== false));
  return node;
}

// A list on its way: grey lines where its rows will be, and `text` («Cargando…») for screen readers only. The eye
// sees the shape of what comes instead of a word in an empty card; the host keeps aria-busy while it lasts.
export function loadingRows(text, rows = 3) {
  return el("div", { class: "ok-loading", role: "status" }, el("span", { class: "ok-sr", text }),
    ...Array.from({ length: rows * 2 }, () => el("span", { class: "ok-skel", "aria-hidden": "true" })));
}

// A column heading. With `short`, the eye reads the short text and a screen reader the whole one, once: the short
// text is hidden from screen readers and the whole one is only for them (.ok-sr). The same at every width and on paper.
export function columnHead(text, cls, short) {
  if (!short) return el("th", { scope: "col", class: cls, text });
  return el("th", { scope: "col", class: cls }, el("span", { "aria-hidden": "true", text: short }), el("span", { class: "ok-sr", text }));
}

// The phone form of a data table (frame.css, `.ok-table.is-rows`, under 30rem): each row reads as a block, its row
// heading on top and every figure on a line of its own beside the name of its column, so nothing scrolls sideways.
// Each cell takes that name from its column heading (data-ok-label: the short text where the heading has one) and
// every part of the table says its role, which a table drawn as blocks would otherwise lose for a screen reader. A
// cell that spans columns (a row that says «no ads in view») stands alone, without a name. Returns the table.
export function phoneRows(table) {
  const sections = [...table.children].filter((node) => ["THEAD", "TBODY", "TFOOT"].includes(node.tagName));
  const head = sections.find((node) => node.tagName === "THEAD"), names = [];
  for (const th of head?.children[0] ? [...head.children[0].children] : []) names.push((th.children[0] ?? th).textContent);
  table.setAttribute("class", `${table.getAttribute("class") ?? ""} is-rows`.trim());
  table.setAttribute("role", "table");
  for (const section of sections) {
    section.setAttribute("role", "rowgroup");
    for (const row of [...section.children]) {
      row.setAttribute("role", "row");
      let column = 0;
      for (const cell of [...row.children]) {
        const heading = cell.tagName === "TH", span = Number(cell.getAttribute("colspan")) || 1;
        cell.setAttribute("role", !heading ? "cell" : section === head ? "columnheader" : "rowheader");
        if (!heading && span === 1 && names[column]) cell.setAttribute("data-ok-label", names[column]);
        column += span;
      }
    }
  }
  return table;
}

// The box a data table scrolls sideways in: a group with the table's name, which the keyboard can reach to scroll
// it. A table in its phone form has nothing to scroll on a phone, so its box is not a stop of the keyboard there;
// it is again when the screen grows. `attrs` names the group (aria-label or aria-labelledby).
const phone = globalThis.matchMedia?.("(max-width: 30rem)");
const inRows = (box) => (box.children[0]?.getAttribute("class") ?? "").split(/\s+/).includes("is-rows");
const reach = (box) => { if (phone?.matches && inRows(box)) box.removeAttribute("tabindex"); else box.setAttribute("tabindex", "0"); };
// The page listens to the width from its first table on: a page without tables (the bridge on a v1 page) listens to nothing.
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  phone?.addEventListener?.("change", () => { for (const box of document.querySelectorAll(".ok-table-wrap")) reach(box); });
}
// A page whose tables come written in its document (page.js: «Cómo se conecta») asks the same of their boxes.
export function tableBoxes(root = document) {
  const boxes = [...root.querySelectorAll(".ok-table-wrap")];
  if (boxes.length) listen();
  for (const box of boxes) reach(box);
}
export function tableBox(attrs, table) {
  const box = el("div", { class: "ok-table-wrap", role: "group", ...attrs }, table);
  listen();
  reach(box);
  return box;
}

// A long list keeps its first rows in view and the rest of what the page already has behind one button «Ver N
// más» (Planificador, Estudio, Paid Media). It asks for nothing: it only folds what is loaded. A held row carries
// data-ok-held, which frame.css hides on screen only, so paper prints the whole list; the button, like every
// button, stays off paper. `rows` are one group, in order and already filtered, so the count is what that group
// holds; one row more than `first` is shown whole, never held alone. `label(n)` names the button (es.js →
// frame.rest) and `opened` runs once it has shown the rest. Returns the button to put right after the rows, or null.
export function fold(rows, first, label, opened) {
  if (rows.length <= first + 1) return null;
  const held = rows.slice(first);
  for (const row of held) row.setAttribute("data-ok-held", "");
  const button = el("button", { class: "ok-btn is-sm", type: "button", "data-ok-rest": "", text: label(held.length) });
  button.addEventListener("click", () => {
    for (const row of held) row.removeAttribute("data-ok-held");
    button.remove();
    // The focus goes to the first row that appeared: the keyboard and a screen reader carry on from there.
    held[0].setAttribute("tabindex", "-1");
    held[0].focus();
    opened?.();
  });
  return button;
}

// Reads JSON from the same origin with the person's session. A failure carries its HTTP status, the BFF's code and,
// when the BFF names one, the address where the person can fix it (`connect`: plane-link.js checks it before use).
export async function read(url, { timeout = 15_000 } = {}) {
  const response = await fetch(url, { credentials: "same-origin", cache: "no-store", signal: AbortSignal.timeout(timeout) });
  if (!response.ok) {
    // Somebody may have to know at once that the session is over (shell.js, on a page with the person's menu written).
    if (response.status === 401) globalThis.document?.dispatchEvent?.(new Event("ok:refused"));
    // The BFF names what went wrong in { error: { code } }; a page may need it (a report too large to read).
    const error = await response.json().then((body) => body?.error, () => undefined);
    throw Object.assign(new Error("http_" + response.status), { status: response.status, code: error?.code, connect: error?.connect });
  }
  return response.json();
}

// A line icon from the shared set (/_frame/v1/icons.js). Its shapes are the build's own markup (src/icons.mjs),
// never data from an API, so they are parsed as SVG; an unknown name draws nothing.
export function icon(shapes, look = "") {
  const svg = el("svg", { class: ("ok-ic " + look).trim(), viewBox: "0 0 24 24", "aria-hidden": "true" });
  if (typeof shapes === "string") svg.innerHTML = shapes;
  return svg;
}
