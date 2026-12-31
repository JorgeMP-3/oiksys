// OikSys frame v1 · a piece in large, over whatever page somebody is in: what it was and what it is now, who made it and what was
// asked for, and the answer that its application takes (docs/contracts/oiksys-frame-v1.md, «A piece in large»). It gets a series of
// pieces and does not know in which page it is. Its styles, layer.css, come with it: no document has to name them.
import { html, nothing, render } from "./lib/lit-html.js";
import { keyed } from "./lib/directives/keyed.js";
import { icon, problemLine } from "./work-controls.js";
import { perform, pressOf, problemText, wayOut } from "./work-actions.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { agoMoment, forDay } from "./work-dates.js";
import { CLIENT_ID, clientPageOf } from "./client-id.js";
import { data, drafts, leaving, read, returned, send, session, PAGES } from "./work-frame.js";
import { ask } from "./session.js";
import { face, logo } from "./faces.js";
import L from "./es-layer.js";
import T from "./es-work.js";

const sheet = (file) => new Promise((resolve) => {
  const node = Object.assign(document.createElement("link"), { rel: "stylesheet", href: new URL(file, import.meta.url).href, onload: resolve, onerror: resolve });
  document.head.append(node);
});
let dressed;
const dress = () => (dressed ??= sheet("layer.css"));

// After a decision, the buttons do nothing for a moment: the second of two quick presses is not for what has come under it.
const CALM = 600;
const both = matchMedia("(min-width: 105rem)"), coarse = matchMedia("(pointer: coarse)");
const start = (text) => text && text[0].toUpperCase() + text.slice(1);

/** Where the decisions of a page without its own go: to the application, by themselves. */
let own = null;
function decisionsHere() {
  if (own) return own;
  own = createDecisions({ ready: session, run: ({ press, id }) => perform(send, "answer", { id, press }) });
  sentOnLeaving(own, { out: leaving });
  return own;
}

// Whether what is in front is still for whoever looks is asked here, and not by each page: the search opens a piece over any of them.
// It is asked on coming back to the tab, and from time to time while it is left open.
const EVERY = 120_000;
let opened = null;
returned((sure) => opened?.check?.(sure));
/** The clients of this person, by their identifier, or null when nobody knows. */
const theirClients = () => read("/api/bff/v1/my-clients").then(({ clients }) => new Set(clients.map(({ id }) => id))).catch((error) => ([403, 404].includes(error?.status) ? new Set() : null));
// How long an application has to say whether a piece is still theirs, in ms.
const SAYS = 5_000;
/**
 * Whether this person may see that piece now. Only its application knows, and it says so when it is asked for its picture: with the client
 * still theirs, they may no longer have the application. `null`: it has no picture, or nobody has answered.
 */
export async function stillTheirs(piece) {
  const { picture } = piece.shows ?? piece;
  if (!picture) return null;
  const answer = await ask(picture.small, { signal: AbortSignal.timeout(SAYS) }).catch(() => null);
  answer?.body?.cancel().catch(() => { /* only its status was wanted */ });
  return answer?.ok ? true : [403, 404].includes(answer?.status) ? false : null;
}

/**
 * @param {object} o
 * @param {{ key: string, title?: string, name?: string, client?: { id: string | null, name: string } | null, label?: string, href?: string, due?: string | null, state?: string, shows?: object, answering?: object }[]} o.series
 *   each one as shownOf() gives it (application-work.js), or with it in `shows`, as a row of Inicio
 * @param {string} [o.at]  the key of the one that opens
 * @param {(key: string) => void} [o.changed]  its application has taken a decision about that one
 * @param {(key: string) => object | null} [o.find]  that piece as it is now, or null when it does not wait any more
 * @param {() => Promise<(key: string) => boolean>} [o.reread]  once the page has read everything again, whether it still has that piece, waiting or not
 * @param {ReturnType<typeof createDecisions>} [o.decisions]  the ones of the page, when it has them
 * @param {{ answer: string, words?: string } | null} [o.back]  what was being answered, when it opens because somebody has taken it back
 * @returns {Promise<void>}  it ends when the layer closes. The focus goes back to where it was
 */
export async function openLayer({ series, at, changed = () => {}, find = null, reread = null, back = null, decisions = decisionsHere() }) {
  if (opened || !series.length) return;
  opened = {};
  const giveBack = document.activeElement;
  await dress();
  const box = document.createElement("dialog"), me = data.person ?? {}, seen = new Set(), failed = new Set();
  let n = Math.max(0, series.findIndex(({ key }) => key === at)), old = false, writing = null, lacks = null, calm = 0, told = null;
  // As it is now, when the page knows it: what does not wait any more takes no answer, and stays in front of whoever is looking at it.
  const pieceAt = (i) => { const one = series[i], decided = decisions.of(one.key); return !find || one.gone || (decided && decided.kind !== "refused") ? one : find(one.key) ?? { ...one, answering: undefined }; };
  // Which version of each one has been in front. When another one takes its place it is said, and a press that was on its way is not for it.
  const versionsSeen = new Map(), renewed = new Set();
  function notice(piece) {
    const now = piece.answering?.revision;
    if (now === undefined) return;
    if (versionsSeen.has(piece.key) && versionsSeen.get(piece.key) !== now) { renewed.add(piece.key); calm = performance.now() + CALM; }
    versionsSeen.set(piece.key, now);
  }
  const shown = (piece) => piece.shows ?? piece, nameOf = (piece) => shown(piece).name ?? piece.title ?? piece.name;
  /** What stays of one that has been withdrawn: which one it was, to say so. */
  const bare = (piece) => ({ key: piece.key, title: nameOf(piece), label: piece.label, icon: piece.icon, client: piece.client, gone: true });
  const draftOf = (piece, answer) => `layer:${piece.key}:${answer}`;
  const resting = (event) => performance.now() < calm || event?.detail > 1;

  function go(to, focus = false) {
    n = (to + series.length) % series.length;
    old = false; writing = null; lacks = null;
    renewed.delete(series[n].key);
    draw();
    if (focus) box.querySelector(".ok-layer-see").focus({ preventScroll: true });
  }
  function write(answer) {
    writing = answer; lacks = null;
    draw();
    const field = box.querySelector("textarea");
    if (field) { field.focus(); field.setSelectionRange(field.value.length, field.value.length); } else box.querySelector(".ok-layer-act button")?.focus();
  }
  function decide(piece, answer) {
    const field = box.querySelector("textarea"), words = answer.words ? field?.value ?? "" : "", { picture } = shown(piece);
    const { press, lacks: missing } = pressOf({ ...piece, shows: shown(piece) }, answer.id, { words, seen: picture && seen.has(picture.src) ? picture.src : null, last: decisions.of(piece.key)?.press });
    if (!press) { lacks = missing === "words" ? { over: words.trim().length - answer.words.most } : null; draw(); return field?.focus(); }
    if (!decisions.hold({ key: piece.key, id: piece.id, client: piece.client?.id, title: nameOf(piece), label: answer.label, past: answer.past, words: press.words, action: "answer", answer: answer.id, press })) return;
    calm = performance.now() + CALM;
    writing = null; lacks = null;
    draw();
    box.querySelector(".ok-layer-act button")?.focus({ preventScroll: true });
  }
  /** The words go back to where they were being written, and the piece in front. */
  function undo() {
    const one = decisions.undo(), i = one ? series.findIndex(({ key }) => key === one.key) : -1;
    if (i < 0) return;
    if (one.words) drafts.set(`layer:${one.key}:${one.answer}`, one.words);
    go(i);
    if (one.words) write(one.answer);
  }
  const nextOpen = () => { for (let i = 1; i < series.length; i++) { const at = (n + i) % series.length, one = pieceAt(at); if (one.answering && !decisions.of(one.key)) return [at, one]; } return null; };

  const key = (name) => html`<kbd aria-hidden="true">${name}</kbd>`;
  function versions(piece) {
    const { picture, before } = shown(piece), was = before?.picture, two = was && both.matches, one = old && was ? was : picture;
    const load = (event) => { if (event.target.getAttribute("src") === picture?.src) { seen.add(picture.src); failed.delete(picture.src); if (renewed.has(piece.key)) calm = performance.now() + CALM; draw(); } };
    const lost = (event) => { if (event.target.getAttribute("src") === picture?.src) { failed.add(picture.src); draw(); } };
    const img = (value, now) => keyed(value.src, html`<img src=${value.src} width=${value.width} height=${value.height} alt=${value.alt} decoding="async" @load=${now ? load : nothing} @error=${now ? lost : nothing}>`);
    const pictures = !picture ? html`<p class="ok-layer-none">${piece.gone ? L.gone : L.noPicture}</p>` : two ? html`<figure>${img(was, false)}<figcaption>${L.was}</figcaption></figure><figure>${img(picture, true)}<figcaption data-now>${L.is}</figcaption></figure>` : html`<figure>${img(one, one === picture)}</figure>`;
    return html`<section class="ok-layer-see" tabindex="-1" aria-label=${nameOf(piece)}><div class="ok-layer-pics" ?data-two=${two}>${pictures}</div>
      ${was && !two ? html`<div class="ok-layer-vs" role="group" aria-label=${L.versions}><button type="button" aria-pressed=${String(old)} @click=${() => { old = true; draw(); }}>${L.was}${old ? nothing : key(L.space)}</button><button type="button" aria-pressed=${String(!old)} @click=${() => { old = false; draw(); }}>${L.is}</button></div>` : nothing}
    </section>`;
  }
  const line = (person, words, at, now = "") => html`<li ?data-now=${Boolean(now)}>${face(person, "l")}<div>${words}${at ? html`<small><time datetime=${at}>${start(agoMoment(at))}</time></small>` : now ? html`<small>${now}</small>` : nothing}</div></li>`;
  /** Its words are not said where its picture and its answers are in front: they are how to get here. */
  function side(piece) {
    const { person, asks, since, before } = shown(piece), decision = decisions.of(piece.key), page = clientPageOf(piece.client?.id, PAGES.clients), own = series[n], day = piece.due ? forDay(piece.due, piece.today) : "", hist = [];
    // What has been pressed is not done until its application says so: until then it is what was asked for, on its way.
    if (decision && decision.kind !== "refused") hist.push(line(me, html`<b>${decision.kind === "done" ? decision.past : decision.label}</b>${decision.words ? html`<q>${decision.words}</q>` : nothing}`, null, decision.kind === "done" ? L.now : L.onItsWay));
    if (person?.name && asks) hist.push(line(person, html`<b>${person.name}</b> ${asks}`, since));
    if (before) hist.push(line(before.person, html`<b>${before.person?.id && before.person.id === me.id ? L.yours : before.person?.name ? L.theirs(before.person.name) : L.someone}</b><q>${before.text}</q>`, before.at));
    return html`<div class="ok-layer-text">
      ${piece.client?.name ? html`<div class="ok-layer-client">${logo({ ...own.client, ...piece.client }, "s")}${page ? html`<a href=${page}>${piece.client.name}</a>` : html`<span>${piece.client.name}</span>`}</div>` : nothing}
      <h2 id="ok-layer-title">${nameOf(piece)}</h2>
      ${day ? html`<p class="ok-layer-due">${day.startsWith("era") ? L.wasFor(day) : L.for(day)}</p>` : piece.state ? html`<p class="ok-layer-due">${piece.state}</p>` : nothing}
      ${(piece.text || piece.body) && !(own.answering && shown(piece).picture) ? html`<p class="ok-layer-words">${piece.text || piece.body}</p>` : nothing}
      ${hist.length ? html`<ul class="ok-layer-hist">${hist}</ul>` : nothing}
    </div>`;
  }
  function acts(piece) {
    const { picture, person } = shown(piece), decision = decisions.of(piece.key), answers = piece.answering?.answers ?? [], open = piece.href ? html`<p class="ok-layer-open"><a href=${piece.href}>${L.open(piece.label)}</a></p>` : nothing;
    if (piece.gone || (decision && decision.kind !== "refused")) {
      const next = nextOpen(), small = next && shown(next[1]).picture?.small;
      return html`${piece.gone ? problemLine(problemText({ kind: "withdrawn" }), nothing) : nothing}${next ? html`<button type="button" class="ok-btn is-primary ok-layer-next" @click=${(event) => { if (!resting(event)) go(next[0], true); }}>${small ? html`<img src=${small} alt="">` : nothing}<span><small>${L.upNext}</small>${nameOf(next[1])}</span></button>`
        : html`<button type="button" class="ok-btn is-primary" @click=${(event) => { if (!resting(event)) box.close(); }}>${L.ready}</button>`}${open}`;
    }
    if (writing) {
      const one = answers.find(({ id }) => id === writing);
      if (one) return html`<label class="ok-sr" for="ok-layer-words">${one.words.label}</label><textarea id="ok-layer-words" rows="4" placeholder=${one.words.label} .value=${drafts.get(draftOf(piece, one.id)) ?? ""} aria-invalid=${lacks ? "true" : nothing} aria-describedby=${lacks ? "ok-layer-lacks" : nothing}
          @input=${(event) => { drafts.set(draftOf(piece, one.id), event.target.value); if (lacks) { lacks = null; draw(); } }}></textarea>
        ${lacks ? html`<p class="ok-layer-lacks" id="ok-layer-lacks" role="alert">${lacks.over > 0 ? L.long(lacks.over) : L.lacks}</p>` : nothing}
        <button type="button" class="ok-btn is-primary" ?disabled=${!decisions.can()} @click=${(event) => { if (!resting(event)) decide(piece, one); }}>${L.send(person?.name)}${key(L.enter)}</button><button type="button" class="ok-btn" @click=${() => write(null)}>${L.back}${key(L.esc)}</button>`;
    }
    const problem = decision?.problem ?? null, way = problem && wayOut(problem), over = problem && !find && !way, stuck = (picture && !seen.has(picture.src)) || !decisions.can();
    return html`${problem ? problemLine(problemText(problem), way ? html`<button type="button" @click=${() => decisions.again(piece.key)}>${way === "check" ? T.actions.check : T.retry}</button>` : nothing) : nothing}
      ${renewed.has(piece.key) && !problem ? html`<p class="ok-layer-lacks" role="status">${L.changed}</p>` : nothing}
      ${way || over ? nothing : answers.map((one, i) => html`<button type="button" class="ok-btn ${i ? "" : "is-primary"}" ?disabled=${stuck} title=${one.about || nothing} @click=${(event) => { if (!resting(event)) one.words ? write(one.id) : decide(piece, one); }}>${one.words && drafts.get(draftOf(piece, one.id)) ? L.resume : one.label}</button>`)}
      ${answers.length && picture && failed.has(picture.src) ? html`<p class="ok-layer-lacks" role="alert">${L.unseen}</p>` : nothing}${open}`;
  }
  /** What has just been done, over the piece, with six seconds to take it back. */
  function said() {
    const held = decisions.held(), last = held ?? told;
    return html`<div class="ok-layer-said" role="status">${!last ? nothing : html`<p><span>${held ? L.sending : last.kind === "done" ? html`<b>${last.past}</b> · ${last.title}` : last.kind === "undone" ? L.undone(last.title) : last.kind === "refused" ? html`<b>${last.title}</b> · ${problemText(last.problem)}` : L.sending}</span>${held ? html`<button type="button" @click=${undo}>${T.undo}</button>` : nothing}</p>`}</div>`;
  }
  function draw() {
    const piece = pieceAt(n);
    notice(piece);
    render(html`<header class="ok-layer-top"><span class="ok-layer-app">${piece.icon ? icon(piece.icon) : nothing}<b>${piece.label ?? ""}</b></span>
        ${series.length > 1 ? html`<div class="ok-layer-go"><button type="button" aria-label=${L.before} @click=${() => go(n - 1)}>${icon("back")}</button><span>${L.of(n + 1, series.length)}</span><button type="button" class="is-next" aria-label=${L.next} @click=${() => go(n + 1)}>${icon("back")}</button></div>` : nothing}
        <button type="button" class="ok-layer-shut" @click=${() => box.close()}>${L.close}${key(L.esc)}</button></header>
      ${versions(piece)}<aside class="ok-layer-side">${side(piece)}<div class="ok-layer-act">${acts(piece)}</div></aside>${said()}`, box);
  }
  // Whatever becomes of a decision is said here while the layer is open. The page hears of the ones that were taken.
  let hush;
  const heard = () => {
    const last = decisions.last();
    if (last && last !== told) {
      told = last;
      clearTimeout(hush);
      if (last.kind !== "held" && last.kind !== "sending") hush = setTimeout(() => { told = null; draw(); }, last.kind === "refused" ? 12_000 : 3_600);
      if (last.kind === "done") { drafts.set(`layer:${last.key}:${last.answer}`, ""); changed(last.key); }
      const withdrawn = last.problem?.kind === "withdrawn";
      if (last.kind === "refused" && last.words) drafts.set(`layer:${last.key}:${last.answer}`, withdrawn ? "" : last.words);
      // It is nowhere any more: neither is what was in front of whoever was looking at it.
      if (withdrawn) series = series.map((one) => (one.key === last.key ? bare(one) : one));
    }
    draw();
  };
  const unsubscribe = decisions.subscribe(heard);
  told = decisions.last();
  /**
   * What was read goes when it is not theirs any more: the piece in front closes, and the others leave the series. That is when its
   * client is not in their list, when its application says no and, with `sure`, also when nobody can say that it is still there.
   */
  async function check(sure = false) {
    // The one in front is asked for first. A yes, or no answer, is also for the others of the same client in the same application. A no is only of that one, that may have been withdrawn, and the next one is asked for.
    const says = new Map(), alike = new Map();
    for (const piece of [series[n], ...series]) { const name = `${piece.label} ${piece.client?.id}`; if (shown(piece).picture) alike.set(name, (alike.get(name) ?? new Set()).add(piece)); }
    const askAll = async (pieces) => { let is = false; for (const piece of pieces) { if (is === false) is = await stillTheirs(piece); says.set(piece.key, is); } };
    const [clients, there] = await Promise.all([theirClients(), sure ? reread?.() : null, ...[...alike.values()].map(askAll)]);
    const theirs = (piece) => {
      const known = clients && CLIENT_ID.test(piece.client?.id ?? "") ? clients.has(piece.client.id) : null, may = says.get(piece.key);
      return known !== false && may !== false && (!sure || (there ? there(piece.key) : shown(piece).picture ? may === true : known === true));
    };
    if (!box.open || series.every(theirs)) return;
    const front = series[n];
    if (!theirs(front)) return box.close();
    series = series.filter(theirs);
    n = series.indexOf(front);
    draw();
  }
  opened.check = check;
  const watch = setInterval(() => document.hidden || check(), EVERY);

  box.className = "ok-layer ok-work";
  box.setAttribute("aria-labelledby", "ok-layer-title");
  box.addEventListener("click", (event) => { if (event.target === box && !resting(event)) box.close(); });
  box.addEventListener("keydown", (event) => {
    const field = event.target.matches("textarea"), piece = pieceAt(n), one = field && piece.answering?.answers.find(({ id }) => id === writing);
    if (event.key === "Escape" && field) { event.preventDefault(); return write(null); }
    if (event.key === "Enter" && field && one && !event.shiftKey && !event.isComposing && !coarse.matches) { event.preventDefault(); return void (event.repeat || decide(piece, one)); }
    if (event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey) && !field && decisions.held()) { event.preventDefault(); return undo(); }
    if (field || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "ArrowRight" && series.length > 1) go(n + 1);
    if (event.key === "ArrowLeft" && series.length > 1) go(n - 1);
    if (event.key === " " && shown(piece).before?.picture && !both.matches && !event.target.closest("button, a")) { event.preventDefault(); if (!event.repeat && !old) { old = true; draw(); } }
  });
  // A key that is not for the page behind.
  box.addEventListener("keydown", (event) => event.stopPropagation());
  box.addEventListener("keyup", (event) => { if (event.key === " " && old && !event.target.closest("button, a, textarea")) { old = false; draw(); } });
  // Escape in the words goes back to the buttons, and does not close: whoever writes does not lose their place.
  box.addEventListener("cancel", (event) => { if (writing) { event.preventDefault(); write(null); } });
  both.addEventListener("change", draw);
  draw();
  document.body.append(box);
  box.showModal();
  box.querySelector(".ok-layer-see").focus({ preventScroll: true });
  if (back) { if (back.words) drafts.set(draftOf(series[n], back.answer), back.words); if (back.words) write(back.answer); }
  await new Promise((done) => box.addEventListener("close", done, { once: true }));
  both.removeEventListener("change", draw);
  clearInterval(watch);
  unsubscribe();
  clearTimeout(hush);
  box.remove();
  opened = null;
  if (giveBack?.isConnected) giveBack.focus({ preventScroll: true });
}

/** One piece, from any page: also one that waits for nobody. `row`: as applicationRows() or worksOf() give it. */
export const openWork = (row, { changed } = {}) => openLayer({ series: [row], at: row.key, changed });
