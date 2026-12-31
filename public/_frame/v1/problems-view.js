// OikSys frame v1 · the problems people tell, drawn with lit-html inside Ayuda (help-view.js): the list, one of them with all
// that has been said, and the form. What it remembers is in problems-state.js. The text of a person is only ever text.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import W from "./es-work.js";
import T from "./es-help.js";
import { GROUPS, LIMITS, placeIn } from "./problems-model.js";
import { together } from "./together.js";
import { agoMoment, longMoment, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, empty, icon, loading, problemLine } from "./work-controls.js";

const t = T.told, f = T.form;

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./problems-state.js").createProblems>} o.problems  @param {string} o.me  @param {boolean} o.administers
 * @param {() => string[] | null} o.reach  who else administers, by name; `null` until it is known  @param {{ row: Function, group: Function, panel: Function, missing: Function, portrait: Function, draw: Function }} o.ui  what Ayuda draws its lists with
 */
export function problemViews({ problems, me, administers, reach, ui }) {
  let writing = null;
  const named = (person) => (person?.id === me ? t.you : person?.name || t.someone);
  const again = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const why = (kind, by) => (kind === "changed" ? t.why.changed(by) : t.why[kind] ?? t.why.failed), wrong = ({ action, kind, who }) => (action === "delete" ? t.delete.why[kind] : null) ?? why(kind, who);

  // ── The list ──
  function context({ author, last, kind, updated_at, revision }) {
    const mine = author.id === me, by = named(last.by);
    const what = last.did ? t.did[last.did](by) : last.by.id === me ? (revision === 1 ? t.told : t.replied)
      : last.by.id === author.id && revision === 1 ? T.problems.by(by) : t.answered(by);
    return [!mine && author.id !== last.by.id ? author.name || t.someone : null, kind === "tool" ? t.tool : null, `${what} ${agoMoment(updated_at)}`];
  }
  function list() {
    const { kind, items, next, part } = problems.state().list;
    if (kind === "loading") return loading();
    if (kind === "denied") return empty(t.denied);
    if (kind === "down") return empty(T.problems.down, button({ label: W.retry, click: () => problems.load() }));
    const some = (n) => (next ? T.least(n) : n);
    const row = (item) => ui.row({ key: item.id, sign: item.kind === "tool" ? "tool" : "issues",
      title: html`${ui.portrait(item.last.by)}${item.title}`, context: context(item) });
    return html`
      ${part ? html`<p class="ok-list-note is-only" role="status">${T.problems.part} ${again(() => problems.load())}</p>` : nothing}
      ${items.length ? html`<div class="ok-help-groups">${GROUPS.map((id) => {
        const own = items.filter((item) => placeIn(item, me) === id);
        return own.length ? ui.group("told-" + id, t.groups[id], some(own.length), repeat(own, (item) => item.id, row)) : nothing;
      })}</div>` : empty(administers ? T.problems.noneAdmin : t.none)}
      ${next ? html`<button class="ok-older" type="button" @click=${problems.more}>${T.problems.more}</button>` : nothing}`;
  }

  // ── A picture: chosen, taken off, and seen ──
  function pictureField(where, own) {
    const chosen = (event) => { const [file] = event.target.files; event.target.value = ""; problems.picture(where, file); };
    return html`<div class="ok-picture">${own.picture
      ? html`<img src=${own.picture.src} width=${own.picture.width} height=${own.picture.height} alt=${t.pictureAlt}>${button({ label: t.takeOff, variant: "quiet", disabled: own.sending, click: () => problems[where === "form" ? "write" : "answer"]({ picture: null }) })}`
      : html`<label class="ok-btn ok-picture-add"><input class="ok-sr" type="file" accept="image/*" ?disabled=${own.sending || own.drawing} @change=${chosen}>${icon("plus")}${own.drawing ? t.drawing : t.add}</label>`}</div>`;
  }
  /** On a computer a capture is copied, and pasted where the text is written. */
  const pasted = (where) => (event) => { const file = [...event.clipboardData?.files ?? []].find(({ type }) => type.startsWith("image/")); if (file) { event.preventDefault(); problems.picture(where, file); } };

  // ── One of them ──
  function message(one, i, item) {
    const { picture } = one, fresh = i >= item.messages.length - (item.fresh ?? item.unread) && one.by.id !== me;
    const waits = item.state !== "solved" && item.waits_for === (item.author.id === me ? "author" : "admin");
    return html`<li class="ok-said" ?data-mine=${one.by.id === me} ?data-fresh=${fresh} ?data-waits=${waits && one.by.id !== me && i === item.messages.length - 1}>
      ${ui.portrait(one.by)}
      <p class="ok-said-by"><b>${named(one.by)}</b><time datetime=${one.at} title=${longMoment(one.at)}>${shortMoment(one.at)}</time>${fresh ? html`<span class="ok-said-new">${t.fresh}</span>` : nothing}</p>
      ${one.text ? html`<p class="ok-said-text">${together(one.text)}</p>` : nothing}
      ${picture?.src ? html`<a class="ok-said-picture" href=${picture.src} target="_blank" rel="noopener"><img src=${picture.src} width=${picture.width} height=${picture.height} loading="lazy" alt=${t.pictureOf(named(one.by))}></a>` : picture?.removed ? html`<p class="ok-quiet">${t.pictureGone(LIMITS.pictureDays)}</p>` : nothing}
      ${one.did ? html`<p class="ok-quiet">${t.did[one.did](named(one.by))}</p>` : nothing}</li>`;
  }
  function page(id) {
    const { item, reply, busy, problem } = problems.state();
    if (item?.id !== id || item.is === "loading") return html`<article class="ok-panel" aria-busy="true">${loading()}</article>`;
    // What they had written is only here now: it can be copied.
    if (item.is === "gone") return ui.missing(t.gone, reply?.text ? html`<p class="ok-said-text">${reply.text}</p>` : nothing);
    if (item.is === "down") return ui.missing(T.problems.down, button({ label: W.retry, click: () => problems.open(id) }));
    const mine = item.author.id === me, may = (what) => item.can.includes(what), solved = item.state === "solved";
    return ui.panel({ kind: item.kind === "tool" ? t.tool : t.one, sign: item.kind === "tool" ? "tool" : "issues", title: item.title }, html`
      <p class="ok-quiet"><b class="ok-state-word" data-state=${solved ? "closed" : "open"}>${solved ? t.states.solved : item.waits_for === "author" ? (mine ? t.states.you : t.states.author) : mine ? t.states.waiting : t.states.asks}</b>${mine ? nothing : html`<span>${T.problems.by(item.author.name || t.someone)}</span>`}</p>
      <ol class="ok-said-list" aria-label=${t.all}>${repeat(item.messages, (one) => one.id, (one, i) => message(one, i, item))}</ol>
      ${!mine && !item.author.active ? html`<p class="ok-list-note is-only">${t.left(item.author.name || t.someone)}</p>` : nothing}
      ${may("reply") && reply ? answer(item, reply, { mine, solved }) : nothing}
      ${item.page || item.device ? html`<p class="ok-quiet ok-said-from">${t.from([item.page, item.device].filter(Boolean).join(" · "))}</p>` : nothing}
      ${problem ? problemLine(wrong(problem)) : nothing}
      ${may("delete") ? html`<div>${button({ label: t.delete.open, variant: "quiet", disabled: Boolean(busy), click: () => remove(item) })}</div>` : nothing}`);
  }
  function answer(item, own, { mine, solved }) {
    const send = (to) => (event) => { event.preventDefault(); problems.say(to); }, off = own.sending || own.drawing, bad = own.problem;
    // The person who told it can accept the answer directly. A draft or an unsuccessful send always opens the editor.
    if (mine && writing !== own.id && !own.text && !own.picture && !bad) {
      const start = () => { writing = own.id; ui.draw(); document.querySelector(".ok-answer textarea")?.focus(); };
      const waiting = item.waits_for === "author";
      return html`<div class="ok-answer-actions">
        ${waiting && item.can.includes("solve") ? button({ label: t.solve, variant: "primary", disabled: off, click: send("solved") }) : nothing}
        ${button({ label: solved ? t.reopen : waiting ? t.still : t.more, disabled: off, click: start })}
      </div>`;
    }
    const says = solved ? (mine ? t.again : t.reopenAsk) : mine ? t.more : t.answerTo(item.author.name || t.someone);
    return html`<form class="ok-fill ok-answer ok-writes-in" data-ok-kept novalidate @submit=${send(solved ? "open" : null)}>
      ${bad ? problemLine(why(bad, own.who), nothing, "ok-answer-problem") : nothing}
      <label><span>${says}</span><textarea rows="3" maxlength=${LIMITS.text} .value=${own.text} ?readonly=${own.sending} aria-describedby=${bad ? "ok-answer-problem" : nothing} @paste=${pasted("reply")} @input=${(event) => problems.answer({ text: event.target.value })}></textarea></label>
      ${pictureField("reply", own)}
      <div class="ok-fill-end">${solved ? button({ label: own.sending ? t.sending : mine ? t.still : t.reopen, type: "submit", disabled: off })
        : html`${button({ label: t.solve, disabled: off, click: send("solved") })}${button({ label: own.sending ? t.sending : f.send, type: "submit", variant: "primary", disabled: off })}`}</div></form>`;
  }
  function remove(item) {
    ask({ title: t.delete.title, text: item.author.id === me ? t.delete.own : t.delete.text(item.author.name || t.someone), body: (close) => askEnd(close, button({ label: t.delete.yes, variant: "primary", click: () => { close(); problems.remove(); } })) });
  }

  // ── Telling one ──
  /** Whom it reaches: all who administer, and nobody when the only one is who tells it. */
  function goes() {
    const names = reach();
    if (!names) return administers ? t.goesHere : t.goes(T.problems.anyone);
    return names.length ? t.goes(new Intl.ListFormat("es").format(names.length > 3 ? [...names.slice(0, 3), t.rest] : names)) : t.goesNowhere;
  }
  /** One line is enough. What is sent besides is read here as it will be sent, and one press takes it off. */
  function form(close) {
    const own = problems.state().form, { from } = problems;
    if (!own) return nothing;
    const say = own.kind === "tool" ? { ...f, ...T.toolForm } : f, missing = own.problem === "missing", also = [from.page, from.device].filter(Boolean).join(" · ");
    return html`<form class="ok-fill ok-tell" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); problems.submit(); }}>
      <label><span>${say.title}</span><input type="text" maxlength=${LIMITS.title} autocomplete="off" enterkeyhint="next" placeholder=${say.titleHint} .value=${own.title} ?readonly=${own.sending} @input=${(event) => problems.write({ title: event.target.value })} aria-invalid=${missing ? "true" : nothing} aria-describedby=${own.problem ? "ok-tell-problem" : nothing}></label>
      <label><span>${say.body}</span><textarea rows="3" maxlength=${LIMITS.text} placeholder=${say.bodyHint} .value=${own.text} ?readonly=${own.sending} @paste=${pasted("form")} @input=${(event) => problems.write({ text: event.target.value })}></textarea></label>
      ${also ? html`<label class="ok-pick ok-also"><input type="checkbox" .checked=${own.about} ?disabled=${own.sending} @change=${(event) => problems.write({ about: event.target.checked })}><span>${t.also}<small>${also}</small></span></label>` : nothing}
      ${own.problem ? problemLine(missing ? say.missing : why(own.problem), nothing, "ok-tell-problem") : nothing}
      ${own.kind === "tool" ? html`<p class="ok-quiet">${goes()}</p>` : nothing}
      <div class="ok-ask-end ok-ask-report">
        ${button({ label: own.sending ? t.sending : f.send, type: "submit", variant: "primary", disabled: own.sending || own.drawing })}
        ${pictureField("form", own)}
        ${button({ label: html`${W.cancel} <kbd aria-hidden="true">${t.escape}</kbd>`, click: close, keys: "Escape" })}
        ${own.kind === "tool" ? nothing : html`<p class="ok-quiet">${t.privacy}</p>`}
      </div>
    </form>`;
  }
  /** What has just been done, or was not, in the line that says it. */
  const said = (done) => ({ name: (done.problem ? t.asked : t.done)[done.action], problem: done.problem && wrong({ action: done.action, ...done.problem }), more: done.action === "tell" && !done.problem && reach()?.length !== 0 ? t.sent : "" });
  return { list, page, form, said, goes };
}
