// OikSys frame v1 · «Lo que sabemos» in the page of a client, drawn: each text with who wrote it and who confirmed it, its form
// and its questions. What is half written and what became of each thing is decided before (clients-context.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-work.js";
import K from "./es-context.js";
import { ask, askEnd, button, icon, linkButton, problemLine } from "./work-controls.js";
import { quoted } from "./agent-reads.js";
import { momentOf } from "./clients-context.js";
import { dayOf } from "./proposed-texts-view.js";

const quiet = (text) => html`<p class="ok-quiet">${text}</p>`;
const whoOf = (person) => person?.display_name || K.someone;
// Longer than this it is read as a text, and not as an answer.
const LONG = 160;
// What the head of the page, and the bar of a phone with what has just been done over it, may cover.
const HEAD = 150;

/**
 * @param {{ context: ReturnType<typeof import("./clients-context.js").createContext>, asked: ReturnType<typeof import("./requests-view.js").askingView>, timeZone?: string, textsOf: (client: string) => object[], nameOf: (client: string) => string, readsOf: (client: string) => object | undefined, again: (client: string) => unknown, reads: string, denied: () => string, permissions: string | null }} o
 *   offered: what the agent of this person proposes to be known, and what nobody has written (proposed-texts-view.js). readsOf: what the agents of this person read of the client (agent-reads.js). again: reading it again. reads: where all of it is
 *   denied: whom to ask for the permission, in words. permissions: where it is given
 * @returns {{ block: (answer: object, client: string) => unknown, follow: () => void }}  `follow`, after drawing the page: the form opens and closes as its state says
 */
export function contextView({ context, asked, timeZone, offered, textsOf, nameOf, readsOf, again, reads, denied, permissions }) {
  const when = (iso) => momentOf(iso, Date.now(), timeZone);
  const saidOf = ({ said, written_by: author, written_at: at, confirmed }) => [said && K.said(said.by, dayOf(said.on)), K.wrote(whoOf(author), when(at)), confirmed && K.confirmed(whoOf(confirmed.by), when(confirmed.at))].filter(Boolean).join(" ");

  // ── The texts ──
  // Only a version returned by the page can be marked. The link carries positions, never the words.
  // With `corregir`, whoever comes to correct it finds its form open, once.
  let link, followed, corrects = null;
  function found(id, { version, title, text }) {
    if (link.get("texto") !== id || Number(link.get("version")) !== version) return { title, text };
    const start = Number(link.get("desde")), end = Number(link.get("hasta"));
    const mark = (words) => html`<mark id="ok-found" tabindex="-1">${words}</mark>`;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > text.length) return { title: mark(title), text };
    return { title, text: html`${text.slice(0, start)}${mark(text.slice(start, end))}${text.slice(end)}` };
  }
  const box = (name, one, said) => html`<div class="ok-known-before"><span class="ok-quiet">${name}</span>${one.title ? html`<b>${one.title}</b>` : nothing}<span class="ok-known-text">${one.text}</span>${said ? html`<span class="ok-quiet">${said}</span>` : nothing}</div>`;
  const half = (client, id, said, own) => html`<div class="ok-known-half"><p>${said}${own.problem?.kind === "unknown" ? " " + K.half.unknown : nothing}</p>
    ${own.saving ? html`<span class="ok-quiet" role="status">${K.busy.saving}</span>` : html`${button({ label: K.acts.go, about: own.title, click: () => context.resume(client, id) })}${button({ label: K.acts.drop, about: own.title, variant: "quiet", click: () => drop(client, own) })}`}</div>`;
  function textOf(text, client, own) {
    const now = found(text.id, text);
    if (now.title !== text.title && link.has("corregir") && text.may?.edit) corrects = () => context.write(client, text);
    const { confirmed, last_confirmed: last, may = {} } = text, doing = context.busy(text.id), problem = context.problem(text.id);
    const why = problem && (typeof K.acted[problem.kind] === "string" ? K.acted[problem.kind] : (K.acted[problem.kind] ?? K.acted.down)[problem.action]);
    const acts = [
      may.confirm && !confirmed && button({ label: doing === "confirmed" ? K.busy.confirmed : K.acts.confirm, about: text.title, variant: "primary", disabled: Boolean(doing), click: () => context.confirm(client, text) }),
      may.edit && !own && button({ label: K.acts.edit, about: text.title, disabled: Boolean(doing), click: () => context.write(client, text) }),
      may.delete && button({ label: doing === "deleted" ? K.busy.deleted : K.acts.remove, about: text.title, variant: "quiet", disabled: Boolean(doing), click: () => remove(client, text) }),
    ].filter(Boolean);
    return html`<article class="ok-known" aria-labelledby="ok-k-${text.id}" aria-busy=${doing ? "true" : nothing}>
      <header><h4 id="ok-k-${text.id}" tabindex="-1">${now.title}</h4><span class="ok-known-state" ?data-confirmed=${confirmed}>${icon(confirmed ? "check" : "waits")}${confirmed ? K.state.confirmed : K.state.not}</span></header>
      <p class="ok-known-text" ?data-long=${text.text.length > LONG}>${now.text}</p>
      ${quiet(`${saidOf(text)}${confirmed ? "" : ` ${may.confirm ? K.waits.you : K.waits.other}`}${last && may.confirm ? ` ${K.waits.over}` : ""}`)}
      ${asked.under(text, client)}
      ${last ? box(K.before, found(text.id, { ...last, title: last.title === text.title ? "" : last.title }), K.confirmed(whoOf(last.confirmed?.by), when(last.confirmed?.at))) : nothing}
      ${why ? problemLine(why) : nothing}
      ${own ? half(client, text.id, K.half.change, own) : nothing}
      ${acts.length ? html`<div class="ok-known-do">${acts}</div>` : nothing}
    </article>`;
  }
  /** The last time that an agent of this person read it. Nothing is said when none did: whoever has no agent has nothing to know. */
  function agentLine(client, written) {
    const { kind, lines: [last] = [] } = readsOf(client) ?? {};
    if (kind === "down") return problemLine(K.agent.down, html`<button type="button" @click=${() => again(client)}>${T.retry}</button>`);
    return last ? html`<p class="ok-quiet">${K.agent.read(quoted(last.agent.program), last, when(last.last), written)} <a href=${reads}>${K.agent.all}</a></p>` : nothing;
  }
  function block(answer, client) {
    link = new URLSearchParams(location.search);
    if (answer.kind === "denied") return html`${quiet(denied())}${permissions ? html`<div class="ok-known-do">${linkButton({ label: K.denied.open, href: permissions })}</div>` : nothing}`;
    const { texts, writes, deleted: [gone] } = answer, halves = context.halves(client), loose = [...halves].filter(([id]) => !texts.some((one) => one.id === id)), first = !texts.length && !loose.length && !asked.waits(client) && !offered.waits(client), begins = first && !writes;
    const acts = [writes && !loose.some(([, own]) => !own.version) && button({ label: first ? K.acts.first : K.acts.more, variant: first ? "primary" : undefined, click: () => context.write(client) }), asked.button(client, begins)].filter(Boolean);
    return html`${asked.talks(client)}${offered.block(client)}${repeat(texts, ({ id }) => id, (text) => textOf(text, client, halves.get(text.id)))}
      ${first ? html`<div class="ok-known-first"><h4>${K.empty.title}</h4><p>${writes ? K.empty.write : K.empty.read}</p></div>` : nothing}
      ${loose.map(([id, own]) => half(client, id, K.half.new(own.title.trim()), own))}
      ${asked.own(client)}
      ${acts.length ? html`<div class="ok-known-do">${acts}</div>` : nothing}
      ${asked.alone(client)}
      ${offered.missing(client)}
      ${gone ? quiet(K.deleted(whoOf(gone.by), when(gone.at))) : nothing}
      ${agentLine(client, texts.length > 0)}`;
  }

  // ── The questions ──
  const question = ({ title, text, one, yes, run }) => ask({ title, text, body: (close) => html`${box(one.title, { text: one.text }, "")}${askEnd(close, button({ label: yes, variant: "primary", click: () => { close(); run(); } }))}` });
  const remove = (client, text) => question({ title: K.remove.title(text.title), text: `${K.remove.text} ${context.halves(client).has(text.id) ? K.remove.half + " " : ""}${K.remove.secret}`, one: { title: nameOf(client), text: text.text }, yes: K.remove.yes, run: () => context.remove(client, text) });
  const drop = (client, own) => question({ title: K.drop.title, one: own, yes: K.drop.yes, run: () => context.drop(client, own.id) });

  // ── The form ──
  let form = null, shown = null, said = null;
  function why({ problem, theirs }) {
    if (!problem) return nothing;
    const words = K.problems[problem.kind] ?? K.problems.down;
    // An answer that somebody approved was written before, maybe by another person: each one is said with their own hour.
    if (problem.kind === "changed") return html`${problemLine(words(theirs ? saidOf(theirs) : ""), nothing, "ok-known-problem")}${theirs ? box(K.problems.now, theirs, K.problems.over) : nothing}`;
    return problemLine(typeof words === "function" ? words(problem.over) : words, problem.kind === "gone" ? html`<button type="button" @click=${() => context.anew()}>${K.form.another}</button>` : nothing, "ok-known-problem");
  }
  // The keyboard says «siguiente» in the title: it goes on to the text, and does not save.
  const next = (event) => { if (event.key !== "Enter" || event.isComposing) return; event.preventDefault(); event.target.form.querySelector("textarea").focus(); };
  function fields(close) {
    const { client, id, version, title, text, problem, theirs, saving } = shown, texts = textsOf(client), before = texts.find((one) => one.id === id), bad = (...kinds) => (kinds.includes(problem?.kind) ? "true" : nothing);
    // Who may confirm comes with each text: of a client without any, it is not known yet.
    const about = !texts.length ? K.form.about.first : before?.confirmed ? K.form.about.confirmed : (before ? before.may?.confirm : texts.some((one) => one.may?.confirm)) ? K.form.about.you : K.form.about.other;
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); context.save(); }}>
      <label><span>${K.form.title}</span><input type="text" autocomplete="off" enterkeyhint="next" ?autofocus=${!title} ?readonly=${saving} .value=${title} placeholder=${K.form.exampleTitle} aria-invalid=${bad("noTitle", "longTitle")} aria-describedby=${problem ? "ok-known-problem" : nothing} @keydown=${next} @input=${(event) => context.type({ title: event.target.value })}></label>
      <label><span>${K.form.text}</span><textarea rows="6" ?autofocus=${Boolean(title)} ?readonly=${saving} .value=${text} placeholder=${K.form.example} aria-invalid=${bad("noText", "longText")} aria-describedby=${problem ? "ok-known-problem" : nothing} @input=${(event) => context.type({ text: event.target.value })}></textarea></label>
      ${why(shown)}
      <p class="ok-quiet">${about} ${K.form.keeps}</p>
      <div class="ok-ask-end">${button({ label: T.close, click: close })}${button({ label: saving ? K.busy.saving : theirs && version ? K.form.mine : K.form.save, type: "submit", variant: "primary", disabled: saving })}</div>
    </form>`;
  }
  function follow() {
    if (corrects) {
      const write = corrects;
      corrects = null;
      link.delete("corregir");
      history.replaceState(null, "", `${location.pathname}?${link}`);
      return write();
    }
    const now = context.form();
    const match = document.getElementById("ok-found");
    if (!now && match && followed !== match) {
      followed = match;
      match.focus({ preventScroll: true });
      match.scrollIntoView({ block: "center" });
    }
    if (now) {
      shown = now;
      if (form) form.draw();
      else {
        // It says that it has closed a moment later, when another one may be open.
        const own = form = ask({ title: () => (shown.version ? K.form.edit(shown.was.title) : K.form.new(nameOf(shown.client))), body: fields, closed: () => { if (form === own) { form = null; context.close(); } } });
      }
      if (now.problem && now.problem !== said) {
        const dialog = document.querySelector(".ok-ask:has([data-ok-kept])"), field = dialog?.querySelector("[aria-invalid]");
        field ? field.focus() : dialog?.querySelector("#ok-known-problem")?.scrollIntoView({ block: "nearest" });
      }
      said = now.problem;
    } else if (form) { const own = form; form = said = null; own.close(); }
    const eyes = document.getElementById(context.eyes() ?? "");
    eyes?.focus({ preventScroll: true });
    // The whole text, down to «Confirmar»: what has just been saved is not finished yet. Of a long one, its end.
    const whole = eyes?.closest(".ok-known") ?? eyes, long = whole?.offsetHeight > innerHeight - 2 * HEAD, seen = long ? whole.lastElementChild : whole;
    // What is in sight already stays where it is.
    const { top = 0, bottom = 0 } = seen?.getBoundingClientRect() ?? {};
    if (seen && (top < HEAD || bottom > innerHeight - HEAD)) seen.scrollIntoView({ block: long ? "end" : "center" });
  }
  return { block, follow };
}
