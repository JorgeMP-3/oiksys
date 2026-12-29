// OikSys frame v1 · the problems people tell, drawn with lit-html inside Ayuda (help-view.js): the list, one of them with all
// that has been said, and the form. What it remembers is in problems-state.js. The text of a person is only ever text.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import W from "./es-work.js";
import T from "./es-help.js";
import { GROUPS, LIMITS, placeIn } from "./problems-model.js";
import { together } from "./together.js";
import { longMoment, shortMoment } from "./work-dates.js";
import { ask, askEnd, button, empty, kept, loading, menu, problemLine } from "./work-controls.js";

const t = T.told, f = T.form;

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./problems-state.js").createProblems>} o.problems  @param {string} o.me  @param {boolean} o.administers
 * @param {() => string[] | null} o.reach  who else administers, by name; `null` until it is known  @param {{ row: Function, group: Function, panel: Function, missing: Function }} o.ui  what Ayuda draws its lists with
 * @param {{ repos: () => string[], nameOf: (repo: string) => string, pass: (one: { repo: string, title: string, body: string, requestId: string }) => Promise<{ ref: string } | { problem: string }>, older: () => boolean }} o.module  Incidencias, where it is installed
 */
export function problemViews({ problems, me, administers, reach, ui, module }) {
  const named = (person) => (person?.id === me ? t.you : person?.name || t.someone), needs = () => (problems.state().list.trial ? "problems" : null);
  const again = (click) => html`<button type="button" @click=${click}>${W.retry}</button>`;
  const why = (kind, by) => (kind === "changed" ? t.why.changed(by) : t.why[kind] ?? t.why.failed);

  // ── The list ──
  const context = ({ author, last, kind }) => [author.id === me ? null : author.name || t.someone, kind === "tool" ? t.tool : null, last.text ? together(last.by.id === author.id ? last.text : `${named(last.by)}: ${last.text}`) : last.did ? t.did[last.did](named(last.by)) : null];
  function list({ older }) {
    const { kind, items, next, part } = problems.state().list;
    if (kind === "loading") return loading();
    if (kind === "denied") return empty(t.denied);
    if (kind === "down") return empty(T.problems.down, button({ label: W.retry, click: () => problems.load() }));
    const some = (n) => (next ? T.least(n) : n);
    return html`
      ${part ? html`<p class="ok-list-note is-only" role="status">${T.problems.part} ${again(() => problems.load())}</p>` : nothing}
      ${GROUPS.map((id) => { const own = items.filter((item) => placeIn(item, me) === id); return own.length ? ui.group("told-" + id, t.groups[id], some(own.length), repeat(own, (item) => item.id, (item) => ui.row({ key: item.id, sign: item.kind === "tool" ? "tool" : "issues", title: item.title, context: context(item), when: shortMoment(item.updated_at) }))) : nothing; })}
      ${items.length ? nothing : empty(administers ? T.problems.noneAdmin : T.problems.none)}
      ${next ? html`<button class="ok-older" type="button" @click=${problems.more}>${T.problems.more}</button>` : nothing}
      ${older}`;
  }

  // ── A picture: chosen, taken off, and seen ──
  function pictureField(where, own) {
    const chosen = (event) => { const [file] = event.target.files; event.target.value = ""; problems.picture(where, file); };
    return html`<div class="ok-picture">${own.picture
      ? html`<img src=${own.picture.src} width=${own.picture.width} height=${own.picture.height} alt=${t.pictureAlt}>${button({ label: t.takeOff, variant: "quiet", disabled: own.sending, click: () => problems[where === "form" ? "write" : "answer"]({ picture: null }) })}`
      : html`<label class="ok-btn ok-picture-add"><input class="ok-sr" type="file" accept="image/*" ?disabled=${own.sending || own.drawing} @change=${chosen}>${own.drawing ? t.drawing : t.add}</label>`}</div>`;
  }
  /** On a computer a capture is copied, and pasted where the text is written. */
  const pasted = (where) => (event) => { const file = [...event.clipboardData?.files ?? []].find(({ type }) => type.startsWith("image/")); if (file) { event.preventDefault(); problems.picture(where, file); } };

  // ── One of them ──
  function message(one, i, item) {
    const { picture } = one, fresh = i >= item.messages.length - (item.fresh ?? item.unread) && one.by.id !== me;
    return html`<li class="ok-said" ?data-mine=${one.by.id === me} ?data-fresh=${fresh}>
      <p class="ok-said-by"><b>${named(one.by)}</b><time datetime=${one.at} title=${longMoment(one.at)}>${shortMoment(one.at)}</time>${fresh ? html`<span class="ok-said-new">${t.fresh}</span>` : nothing}</p>
      ${one.text ? html`<p class="ok-said-text">${together(one.text)}</p>` : nothing}
      ${picture?.src ? html`<a class="ok-said-picture" href=${picture.src} target="_blank" rel="noopener"><img src=${picture.src} width=${picture.width} height=${picture.height} loading="lazy" alt=${t.pictureOf(named(one.by))}></a>` : picture?.removed ? html`<p class="ok-quiet">${t.pictureGone}</p>` : nothing}
      ${one.did ? html`<p class="ok-quiet">${t.did[one.did](named(one.by))}</p>` : nothing}</li>`;
  }
  function page(id) {
    const { item, reply, busy, problem } = problems.state();
    if (item?.id !== id || item.is === "loading") return html`<article class="ok-panel" aria-busy="true">${loading()}</article>`;
    if (item.is === "gone") return ui.missing(t.gone, kept(reply?.text));
    if (item.is === "down") return ui.missing(T.problems.down, button({ label: W.retry, click: () => problems.open(id) }));
    const mine = item.author.id === me, may = (what) => item.can.includes(what), solved = item.state === "solved", passes = !mine && !solved && module.repos().length > 0;
    const items = [...(passes ? [{ id: "pass", label: t.pass.open, icon: "issues", run: () => pass(item) }] : []), ...(may("delete") ? [{ id: "delete", label: W.actions.delete, icon: "close", needs: needs(), run: () => remove(item) }] : [])];
    return ui.panel({ kind: item.kind === "tool" ? t.tool : T.problems.one, sign: item.kind === "tool" ? "tool" : "issues", title: item.title, does: items.length ? menu({ title: W.more, items, trigger: { label: W.more, disabled: Boolean(busy) } }) : nothing }, html`
      <p class="ok-quiet"><b class="ok-state-word" data-state=${solved ? "closed" : "open"}>${solved ? t.states.solved : item.waits_for === "author" ? (mine ? t.states.you : t.states.author) : mine ? t.states.waiting : t.states.asks}</b>${mine ? nothing : html`<span>${T.problems.by(item.author.name || t.someone)}</span>`}</p>
      ${problem ? problemLine(why(problem.kind, problem.who)) : nothing}
      <ol class="ok-said-list" aria-label=${t.all}>${repeat(item.messages, (one) => one.id, (one, i) => message(one, i, item))}</ol>
      ${item.page || item.device ? html`<p class="ok-quiet ok-said-from">${t.from([item.page, item.device].filter(Boolean).join(" · "))}</p>` : nothing}
      ${!mine && !item.author.active ? html`<p class="ok-list-note is-only">${t.left(item.author.name || t.someone)}</p>` : nothing}
      ${may("reply") && reply ? answer(item, reply, { mine, solved }) : nothing}`);
  }
  function answer(item, own, { mine, solved }) {
    const send = (to) => (event) => { event.preventDefault(); problems.say(to); }, off = own.sending || own.drawing, bad = own.problem;
    const says = solved ? (mine ? t.again : t.reopenAsk) : mine ? t.more : t.answerTo(item.author.name || t.someone);
    return html`<form class="ok-fill ok-answer" data-ok-kept @submit=${send(solved ? "open" : null)}>
      ${bad ? problemLine(why(bad, own.who), nothing, "ok-answer-problem") : nothing}
      <label><span>${says}</span><textarea rows="3" maxlength=${LIMITS.text} .value=${own.text} ?readonly=${own.sending} aria-describedby=${bad ? "ok-answer-problem" : nothing} @paste=${pasted("reply")} @input=${(event) => problems.answer({ text: event.target.value })}></textarea></label>
      ${pictureField("reply", own)}
      <div class="ok-help-pair">${solved ? button({ label: mine ? t.still : t.reopen, type: "submit", disabled: off, needs: needs() })
        : html`${button({ label: f.send, type: "submit", variant: "primary", disabled: off, needs: needs() })}${button({ label: t.solve, disabled: off, needs: needs(), click: send("solved") })}`}</div></form>`;
  }
  function remove(item) {
    const box = ask({ title: t.delete.title, text: item.author.id === me ? t.delete.own : t.delete.text(item.author.name || t.someone), body: (close) => askEnd(close, button({ label: W.actions.delete, variant: "primary", needs: needs(), click: () => { close(); problems.remove(); } })) });
    return box;
  }
  /** To Incidencias, which leaves the installation: who administers reads what goes, changes it, and says yes. */
  function pass(item) {
    const repos = module.repos(), own = { repo: repos[0], title: item.title, body: item.messages.filter(({ by }) => by.id === item.author.id).map(({ text }) => text).filter(Boolean).join("\n\n") };
    let still = false, wrong = null;
    const send = async (event) => {
      event.preventDefault();
      if (still || !own.title.trim()) return;
      still = true; wrong = null; box.draw();
      const answer = await module.pass({ ...own, requestId: item.id });
      still = false; wrong = answer.problem ?? null;
      if (wrong) return box.draw();
      box.close();
      problems.prepare(t.pass.said(answer.ref), { key: item.id, action: "pass", title: answer.ref });
    };
    const box = ask({ title: t.pass.title, text: t.pass.text, body: (close) => html`<form class="ok-fill" @submit=${send}>
      <label><span>${t.pass.name}</span><input type="text" maxlength="200" .value=${own.title} @input=${(event) => { own.title = event.target.value; }}></label>
      <label><span>${t.pass.body}</span><textarea rows="5" maxlength="19000" .value=${own.body} @input=${(event) => { own.body = event.target.value; }}></textarea></label>
      ${repos.length > 1 ? html`<label><span>${f.where}</span><span class="ok-select"><select @change=${(event) => { own.repo = event.target.value; }}>${repos.map((repo) => html`<option value=${repo}>${module.nameOf(repo)}</option>`)}</select></span></label>` : nothing}
      ${wrong ? problemLine(wrong) : nothing}${askEnd(close, button({ label: t.pass.send, type: "submit", variant: "primary", disabled: still }))}</form>` });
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
    return html`<form class="ok-fill" data-ok-kept novalidate @submit=${(event) => { event.preventDefault(); problems.submit(); }}>
      <label><span>${say.title}</span><input type="text" maxlength=${LIMITS.title} autocomplete="off" enterkeyhint="next" placeholder=${say.titleHint} .value=${own.title} ?readonly=${own.sending} @input=${(event) => problems.write({ title: event.target.value })} aria-invalid=${missing ? "true" : nothing} aria-describedby=${own.problem ? "ok-tell-problem" : nothing}></label>
      <label><span>${say.body}</span><textarea rows="4" maxlength=${LIMITS.text} placeholder=${say.bodyHint} .value=${own.text} ?readonly=${own.sending} @paste=${pasted("form")} @input=${(event) => problems.write({ text: event.target.value })}></textarea></label>
      ${pictureField("form", own)}
      ${also ? html`<label class="ok-pick ok-also"><input type="checkbox" .checked=${own.about} ?disabled=${own.sending} @change=${(event) => problems.write({ about: event.target.checked })}><span>${t.also}<small>${also}</small></span></label>` : nothing}
      ${own.problem ? problemLine(missing ? say.missing : why(own.problem), nothing, "ok-tell-problem") : nothing}
      <p class="ok-quiet">${goes()}</p>
      ${askEnd(close, button({ label: f.send, type: "submit", variant: "primary", needs: needs(), disabled: own.sending || own.drawing }))}
    </form>`;
  }
  return { list, page, form, needs };
}
