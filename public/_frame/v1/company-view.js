// OikSys frame v1 · «Empresa». Only the preview follows the draft. The real frame changes after the server saves it.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import C from "./es-company.js";
import T from "./es-work.js";
import { clientText } from "./client-words.js";
import { IN_TABS, NAME_MAX, nounOf, nounProblem, placesOf, tidy, WORD_MAX } from "./company-model.js";
import { readLogo } from "./company-logo.js";
import { longMoment } from "./work-dates.js";
import { problemText } from "./work-actions.js";
import { button, doneLine, empty, icon, loading, menu, problemLine } from "./work-controls.js";
import { session, data } from "./work-frame.js";
import { face } from "./faces.js";

const PLAIN = nounOf(C.words.common[0]);
const upper = text => text.charAt(0).toLocaleUpperCase("es") + text.slice(1);
const same = (a, b) => ["singular", "plural", "gender"].every(key => a[key] === b[key]);
const choices = C.words.common.map(nounOf);

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./company-state.js").createCompany>} o.company
 * @param {() => void} o.redraw
 */
export function companyOf({ company, redraw }) {
  const state = company.state, draft = () => state().draft;
  const mark = document.querySelector(".ok-topbar .ok-brandset");
  const fresh = () => ({ byHand: false, other: false, reading: false, logo: null });
  let ui = fresh(), inviter = "", checking = false;
  // The session has already been read by the frame. The invitation has no named recipient.
  session().then(({ user }) => { inviter = user?.display_name || ""; if (state().kind === "ready") redraw(); });
  const noun = () => {
    const current = draft().noun;
    if (!current) return PLAIN;
    const trial = { ...current, singular: tidy(current.singular), plural: tidy(current.plural) };
    return nounProblem(trial) ? state().server.company.noun ?? PLAIN : trial;
  };
  const labelOf = entry => entry.id === "clients" ? upper(noun().plural) : entry.label;
  const wrong = part => state().shown?.part === part ? state().shown.problem : null;
  const field = ({ id, label, value, problem, max, input, capital = "off" }) => html`<label><span>${label}</span>
    <input id=${id} type="text" .value=${value} maxlength=${max} autocomplete="off" autocapitalize=${capital} spellcheck="false" enterkeyhint="done"
      aria-invalid=${problem ? "true" : nothing} aria-describedby=${problem ? `${id === "co-many" ? "co-one" : id}-problem` : nothing} @input=${event => input(event.target.value)}></label>`;

  async function takeLogo(file) {
    if (!file || ui.reading || busy()) return;
    const current = ui;
    ui.reading = true;
    ui.logo = null;
    redraw();
    try {
      const logo = await readLogo(file);
      if (current !== ui) return;
      ui.reading = false;
      company.change({ logo });
    } catch (error) {
      if (current !== ui) return;
      ui.reading = false;
      ui.logo = error.kind ?? "type";
      redraw();
    }
  }
  function picture(one, alt = "") {
    if (!one) return nothing;
    const src = one.png ? "data:image/png;base64," + one.png : state().server.logo_src;
    return html`<img src=${src} width=${one.width} height=${one.height} alt=${alt} data-on=${one.png ? one.on : nothing}
      @error=${() => { if (draft().logo === one && !ui.logo) { ui.logo = "type"; redraw(); } }}>`;
  }
  function logo() {
    const one = draft().logo, L = C.logo;
    const choose = event => { takeLogo(event.target.files[0]); event.target.value = ""; };
    return html`<fieldset @dragover=${event => event.preventDefault()} @drop=${event => { event.preventDefault(); takeLogo(event.dataTransfer.files[0]); }}>
      <legend>${L.label}</legend>
      <div class="co-grounds">${["light", "dark"].map(ground => html`<span data-ground=${ground} data-seen=${one?.on}>${picture(one, L[ground])}</span>`)}</div>
      <label class="ok-btn co-file"><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ?disabled=${ui.reading} @change=${choose}>
        <span>${ui.reading ? L.reading : one ? L.change : L.add}</span></label>
      <small>${L.on[one?.on] ?? L.hint}</small>
    </fieldset>`;
  }

  // The plural is proposed until somebody writes their own. Its article also covers words like «el aula», «las aulas».
  function words() {
    const W = C.words, now = draft().noun ?? PLAIN, common = !ui.other && choices.find(one => same(now, one)), problem = wrong("noun");
    const set = next => company.change({ noun: same(next, PLAIN) ? null : next });
    const small = text => text.toLocaleLowerCase("es").replace(/^\s+/, "");
    const pick = choice => {
      ui.other = !choice;
      ui.byHand = false;
      if (choice) return set(choice);
      redraw();
      const input = document.getElementById("co-one");
      input?.focus();
      input?.select();
      input?.closest(".co-other")?.scrollIntoView({ block: "nearest" });
    };
    return html`<fieldset><legend>${W.label}</legend>
      <div class="co-choices">${choices.map(choice => html`<button type="button" aria-pressed=${String(common === choice)} @click=${() => pick(choice)}>${upper(choice.plural)}</button>`)}
        <button type="button" aria-pressed=${String(!common)} @click=${() => pick(null)}>${W.other}</button>
      </div>
      ${common ? nothing : html`<div class="co-other">
        ${field({ id: "co-one", label: W.one, value: now.singular, max: WORD_MAX, problem, input: text => set(ui.byHand ? { ...now, singular: small(text) } : nounOf(small(text))) })}
        ${field({ id: "co-many", label: W.many, value: now.plural, max: WORD_MAX, problem, input: text => { ui.byHand = true; set({ ...now, plural: small(text) }); } })}
        <div class="co-choices" role="group" aria-label=${W.gender}>${["m", "f"].map(gender => html`<button type="button" aria-pressed=${String(now.gender === gender)}
          @click=${() => { ui.byHand = true; set({ ...now, gender }); }}>${W[gender](now.plural || "…")}</button>`)}</div>
      </div>
      ${problem ? problemLine(W[problem], nothing, "co-one-problem") : nothing}`}
    </fieldset>`;
  }

  // ── The menu of a role ──
  const roleNow = () => { const { server, role } = company.state(); return server.roles.find((one) => one.id === role) ?? server.roles[0]; };
  const roles = (label) => html`<label><span>${label}</span><span class="ok-select"><select @change=${(event) => company.seeRole(event.target.value)}>${company.state().server.roles.map((one) => html`<option value=${one.id} .selected=${one.id === roleNow().id}>${one.label}</option>`)}</select></span></label>`;
  function menus() {
    const M = C.menus, role = roleNow(), { chosen, rest, away } = placesOf(draft().menus[role.id], role.entries), home = chosen[0]?.id === "home" ? 1 : 0;
    const save = (ids, focus) => { company.changeMenu(role.id, [...ids, ...away]); requestAnimationFrame(() => document.querySelector(`[data-entry="${CSS.escape(focus)}"] button:not(:disabled)`)?.focus()); };
    const ids = chosen.map((entry) => entry.id), move = (at, by) => { const next = [...ids]; [next[at], next[at + by]] = [next[at + by], next[at]]; save(next, ids[at]); };
    const row = (entry, at) => { const name = labelOf(entry); return html`<li data-entry=${entry.id}>${icon(entry.icon)}<b>${name}</b>
      ${at < 0 ? button({ label: M.put, about: name, click: () => save([...ids, entry.id], entry.id) }) : at < home ? html`<small>${M.first}</small>`
      : html`${button({ label: M.up(name), icon: "up", only: true, variant: "quiet", disabled: at === home, click: () => move(at, -1) })}${button({ label: M.down(name), icon: "down", only: true, variant: "quiet", disabled: at === ids.length - 1, click: () => move(at, 1) })}${button({ label: M.take(name), icon: "close", only: true, variant: "quiet", click: () => save(ids.filter((id) => id !== entry.id), entry.id) })}`}</li>`; };
    const group = (title, entries, from) => (entries.length ? html`<section class="co-places"><h3>${title}</h3><ul>${repeat(entries, (entry) => entry.id, (entry, i) => row(entry, from < 0 ? -1 : from + i))}</ul></section>` : nothing);
    return html`<fieldset class="co-menus"><legend>${M.label}</legend>
      ${roles(M.role)}
      ${role.entries.length ? html`${group(M.phone, chosen.slice(0, IN_TABS), 0)}${group(M.after, chosen.slice(IN_TABS), IN_TABS)}${group(M.last, rest, -1)}` : html`<p class="ok-quiet">${M.empty}</p>`}
      ${draft().menus[role.id] ? html`<div>${button({ label: M.reset, click: () => company.changeMenu(role.id, null) })}</div>` : nothing}
      <p class="ok-fill-note">${M.note}</p></fieldset>`;
  }

  // The mark of the real bar, copied into a non-interactive preview. Only this copy gets the name being tried.
  function brand(name) {
    const copy = mark?.cloneNode(true), text = copy?.querySelector(".ok-brand-company");
    if (text) text.textContent = name;
    return copy ?? name;
  }

  function invitation(name, hour, accounts) {
    const L = C.look, logo = draft().logo;
    return html`<figure class="co-invitation"><figcaption>${accounts ? L.invitation : L.entry}</figcaption>
      <div class="co-door" aria-hidden="true">
        <div class="co-welcome">${brand(name)}
          <p>${accounts ? L.place(name) : name}</p>
          ${accounts && inviter ? html`<div>${face({ name: inviter }, "l")}<span>${L.who(inviter)}<small>${L.today(hour)}</small></span></div>` : nothing}
        </div>
        <div class="co-account">
          ${logo ? html`<span class="co-logo" data-seen=${logo.on}>${picture(logo)}</span>` : nothing}
          <b>${accounts ? L.start : L.heading}</b>
          ${accounts ? html`<p>${L.unlock}</p>` : nothing}
          <span class="co-enter">${accounts ? L.open : L.login}</span>
        </div>
      </div>
    </figure>`;
  }

  function preview() {
    const L = C.look, name = tidy(draft().name) || "…", length = [...name].length;
    const { server } = state(), signIn = server.sign_in;
    const hour = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: data.time_zone ?? undefined }).format(new Date());
    return html`<section class="co-look adm-main" aria-labelledby="co-title" data-length=${length > 34 ? "long" : length > 18 ? "medium" : nothing}>
      ${trouble()}
      ${ui.logo ? problemLine(C.logo.problems[ui.logo], nothing, "co-logo-problem") : nothing}
      ${C.signIn[signIn] && server.last ? html`<p class="ok-note">${C.signIn[signIn]}</p>` : nothing}
      <h2 id="co-title">${L.title(name)}</h2>
      <div class="co-examples">${invitation(name, hour, signIn !== null)}
        <figure><figcaption>${L.bar}</figcaption><div class="co-top">${brand(name)}<ul><li>${T.titles.home}</li><li>${upper(noun().plural)}</li><li>${T.frame.applications}</li></ul></div></figure>
        ${["yes", "later"].includes(signIn) ? html`<figure><figcaption>${L.mail}</figcaption><p class="co-mail">${icon("mail")}${L.subject(name)}</p></figure>` : nothing}
        <figure class="co-reads"><figcaption>${L.reads}</figcaption><ul>${C.words.examples.map(text => html`<li>${clientText(text, noun())}</li>`)}</ul></figure>
      </div>
    </section>`;
  }

  const busy = () => state().saving || checking || state().problem?.kind === "unknown";
  const parts = () => company.parts();
  function save(event) {
    if (event.detail > 1 || busy() || ui.reading) return;
    company.save();
  }
  function discard() {
    ui = fresh();
    company.discard();
    document.getElementById("co-name")?.focus({ preventScroll: true });
  }
  function history() {
    const { server } = state(), O = C.older;
    if (!server.last) return nothing;
    const { at, by, parts } = server.last;
    const items = server.versions.filter(version => version.parts.length).map(version => ({
      id: version.id, label: version.id === 1 ? O.first : version.changed.join() === "name" ? O.called(version.name) : O.before(version.changed),
      hint: longMoment(version.until), run: () => company.back(version.id),
    }));
    return html`<p>${upper(C.last(longMoment(at), (by ?? C.server) || C.someone, parts))}</p>
      ${items.length ? html`<div class="co-history">
        <button type="button" class="adm-text" ?disabled=${busy() || ui.reading} @click=${event => { if (event.detail < 2) items[0].run(); }}>${O.one}</button>
        ${items.length > 1 ? menu({ title: O.title, items, trigger: { label: O.many, only: true, icon: "dots", disabled: busy() || ui.reading } }) : nothing}
      </div>` : nothing}`;
  }
  async function check() {
    if (checking) return;
    checking = true;
    redraw();
    try { await company.check(); } finally { checking = false; redraw(); }
  }
  function trouble() {
    const { problem } = state(), P = C.problems;
    if (!problem) return nothing;
    const text = problem.kind === "changed" ? [P.changed(problem.who, problem.theirs), problem.both.length ? P.both(problem.both) : parts().length ? P.apart : ""].filter(Boolean).join(" ") : P[problem.kind] ?? problemText(problem);
    return problemLine(text, problem.kind === "unknown" ? button({ label: P.check, click: check, disabled: checking })
      : ["down", "pages"].includes(problem.kind) && parts().length ? button({ label: T.retry, click: save, disabled: ui.reading }) : nothing);
  }
  function foot() {
    const changed = parts();
    return html`<footer class="co-pending" ?data-changed=${changed.length}>${!changed.length ? history() : html`
      <p role="status">${state().saving ? C.saving : C.pending(changed)}</p>
      <div>${button({ label: C.save, variant: "primary", disabled: busy() || ui.reading, click: save })}
        ${button({ label: C.discard, disabled: state().saving || checking, click: discard })}</div>`}</footer>`;
  }
  const seen = {};
  return {
    draw(looking) {
      const { kind, done } = state();
      if (kind !== "ready") return html`<section class="ok-list-area" aria-busy=${kind === "loading" ? "true" : nothing}>${kind === "loading" ? loading() : empty(C[kind], kind === "denied" ? nothing : button({ label: T.retry, click: company.start }))}</section>`;
      const problem = wrong("name") ?? (!tidy(draft().name) ? "missing" : null), [title, text] = done ? C.did[done.action] : [];
      return html`<div class="is-company adm-board" ?data-looking=${looking}>
        <aside class="adm-rail ok-list-area" aria-label=${C.form}>
          <header><h2>${C.title}</h2></header>
          <form class="ok-fill" novalidate @submit=${event => { event.preventDefault(); document.activeElement?.blur(); }}>
            <fieldset class="co-fields" ?disabled=${busy()}>
              <div>${field({ id: "co-name", label: C.name.label, value: draft().name, max: NAME_MAX, problem, capital: "words", input: name => company.change({ name }) })}
                ${problem ? problemLine(C.name[problem], nothing, "co-name-problem") : nothing}</div>
              ${logo()}${words()}${menus()}
            </fieldset>
          </form>
          ${foot()}
        </aside>
        ${preview()}
        ${doneLine({ done: done && { ...done, title: text }, name: title, undo: done?.undo ? () => company.back(done.undo) : null, dismiss: company.dismiss })}
      </div>`;
    },
    after(place) {
      const { shown, problem } = state();
      if (shown && shown !== seen.shown) place.querySelector('[aria-invalid="true"]')?.focus();
      if (problem && problem !== seen.problem || ui.logo && ui.logo !== seen.logo) place.querySelector(".co-look .ok-problem")?.scrollIntoView({ block: "center" });
      // Kept links to the old phone preview still arrive at it.
      const looking = place.querySelector(".is-company[data-looking] .co-look");
      if (looking && looking !== seen.looking) requestAnimationFrame(() => looking.scrollIntoView({ block: "start" }));
      Object.assign(seen, { shown, problem, logo: ui.logo, looking });
    },
  };
}
