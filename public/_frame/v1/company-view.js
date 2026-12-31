// OikSys frame v1 · the page of the company (Administración, «Empresa»), drawn with lit-html: what can be changed and, beside
// it, how it is left while it is written. What is kept, sent and right is decided before (company-state.js, company-model.js).
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import C from "./es-company.js";
import T from "./es-work.js";
import PAGES from "./pages.js";
import { clientText } from "./client-words.js";
import { IN_TABS, NAME_MAX, nounOf, nounProblem, placesOf, tidy, WORD_MAX } from "./company-model.js";
import { readLogo } from "./company-logo.js";
import { longMoment } from "./work-dates.js";
import { problemText } from "./work-actions.js";
import { button, doneLine, empty, icon, loading, menu, problemLine } from "./work-controls.js";

const PLAIN = { singular: "cliente", plural: "clientes", gender: "m" };
const upper = (text) => text.charAt(0).toLocaleUpperCase("es") + text.slice(1);

/**
 * @param {object} o
 * @param {ReturnType<typeof import("./company-state.js").createCompany>} o.company
 * @param {() => void} o.redraw  what is only of this screen has changed
 * @param {(on: boolean) => void} o.look  on a phone, the preview takes the place of the form
 */
export function companyOf({ company, redraw, look }) {
  // What is only of this screen: a word that is corrected by hand, and the logo that is being read.
  let ui = { byHand: false, other: false, reading: false, logo: null };
  const mark = document.querySelector(".ok-topbar .ok-brandset"), draft = () => company.state().draft, own = (change) => { ui = { ...ui, ...change }; redraw(); };
  const clear = () => { ui = { byHand: false, other: false, reading: false, logo: null }; };
  /** The word being tried, when it can already be read; if not, the last one that was saved. */
  const noun = () => (nounProblem(tidied(draft().noun)) ? company.state().server.company.noun : tidied(draft().noun));
  const tidied = (one) => one && { ...one, singular: tidy(one.singular), plural: tidy(one.plural) };
  /** The entry of the clients goes with the word that is being tried; the others, as the menu has them now. */
  const labelOf = (entry) => (entry.id === "clients" && company.parts().includes("noun") ? upper(noun()?.plural ?? PLAIN.plural) : entry.label);
  const wrong = (part) => { const { shown } = company.state(); return shown?.part === part ? shown.problem : null; };
  const field = ({ id, label, value, problem, max, input, capital = "off" }) => html`<label><span>${label}</span><input id=${id} type="text" .value=${value} maxlength=${max} autocomplete="off" autocapitalize=${capital} spellcheck="false" enterkeyhint="done"
    aria-invalid=${problem ? "true" : nothing} aria-describedby=${problem ? `${id}-problem` : nothing} @input=${(event) => input(event.target.value)}></label>`;

  // ── The logo ──
  async function takeLogo(file) {
    if (!file || ui.reading) return;
    own({ reading: true, logo: null });
    try { const logo = await readLogo(file); ui.reading = false; company.change({ logo }); }
    catch (error) { own({ reading: false, logo: error.kind ?? "type" }); }
  }
  /** One that is being tried does not have its ground yet: the server draws it when it is saved. */
  const picture = (one, height, alt = "") => { const fit = Math.min(height / one.height, 176 / one.width, 1); return html`<img src=${one.png ? "data:image/png;base64," + one.png : company.state().server.logo_src} width=${Math.round(one.width * fit)} height=${Math.round(one.height * fit)} alt=${alt} data-on=${one.png ? one.on : nothing}>`; };
  function logo() {
    const one = draft().logo, L = C.logo, choose = (event) => { takeLogo(event.target.files[0]); event.target.value = ""; };
    // Only of one that was sent from here is it known over which ground it is seen.
    const grounds = one?.on ? ["light", "dark"] : ["light"];
    return html`<fieldset @dragover=${(event) => event.preventDefault()} @drop=${(event) => { event.preventDefault(); takeLogo(event.dataTransfer.files[0]); }}>
      <legend>${L.label}</legend>
      ${one ? html`<div class="co-grounds">${grounds.map((ground) => html`<span data-ground=${ground} data-seen=${one.on ?? "any"}>${picture(one, 56, L[ground])}</span>`)}</div>` : nothing}
      <label class="ok-btn co-file"><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ?disabled=${ui.reading} @change=${choose}><span>${ui.reading ? L.reading : one ? L.change : L.add}</span></label>
      ${ui.logo ? problemLine(L.problems[ui.logo]) : html`<p class="ok-fill-note">${one?.png && L.on[one.on] ? L.on[one.on] : L.hint}</p>`}
    </fieldset>`;
  }

  // ── The word ──
  // Its gender is asked of several, because of one a feminine word can also go with «el»: «el aula», «las aulas».
  function words() {
    const W = C.words, now = draft().noun ?? PLAIN, common = W.common.includes(now.singular) && !ui.other, problem = wrong("noun");
    const set = (next) => company.change({ noun: ["singular", "plural", "gender"].every((key) => next[key] === PLAIN[key]) ? null : next });
    const small = (text) => text.toLocaleLowerCase("es").replace(/^\s+/, "");
    const pick = (value) => { ui.other = value === "other"; ui.byHand = false; if (!ui.other) return set(nounOf(value)); redraw(); document.querySelector("#co-one")?.select(); };
    return html`<label><span>${W.label}</span><span class="ok-select"><select @change=${(event) => pick(event.target.value)}>${W.common.map((one) => html`<option value=${one} .selected=${common && one === now.singular}>${upper(nounOf(one).plural)}</option>`)}<option value="other" .selected=${!common}>${W.other}</option></select></span></label>
      ${common ? nothing : html`<div class="ok-fill-pair">
          ${field({ id: "co-one", label: W.one, value: now.singular, max: WORD_MAX, problem, input: (text) => set(ui.byHand ? { ...now, singular: small(text) } : nounOf(small(text))) })}
          ${field({ id: "co-many", label: W.many, value: now.plural, max: WORD_MAX, problem, input: (text) => { ui.byHand = true; set({ ...now, plural: small(text) }); } })}
        </div>
        ${problem ? problemLine(W[problem]) : nothing}
        <fieldset><legend>${W.gender}</legend>${["m", "f"].map((gender) => html`<label class="ok-pick"><input type="radio" name="co-gender" .checked=${now.gender === gender} @change=${() => { ui.byHand = true; set({ ...now, gender }); }}><span>${W[gender](now.plural || "…")}</span></label>`)}</fieldset>`}`;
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

  // ── How it is left ──
  function brand(name) {
    const copy = mark?.cloneNode(true), text = copy?.querySelector(".ok-brand-company");
    if (text) text.textContent = name;
    return copy ?? name;
  }
  function preview() {
    const L = C.look, one = draft(), name = tidy(one.name) || "…", role = roleNow(), { chosen: entries, rest } = placesOf(one.menus[role.id], role.entries), ordered = [...entries, ...rest], { sign_in: signIn } = company.state().server;
    return html`<aside class="ok-panel co-look" aria-label=${L.title}>
      <h2 class="co-look-title">${L.title}</h2>
      <section><h3>${L.entry}</h3><div class="co-door">${one.logo ? html`<span data-ground="light" data-seen=${one.logo.on ?? "any"}>${picture(one.logo, 44, name)}</span>` : html`<b>${name}</b>`}<p>${L.heading}</p><span class="co-enter" aria-hidden="true">${L.login}</span><small>${`OikSys · instalación de ${name}`}</small></div></section>
      <section><h3>${L.menu(role.label)}</h3><div class="co-devices">
        <figure><div class="co-top"><div>${brand(name)}<ul>${["home", "clients"].flatMap((id) => role.entries.find((entry) => entry.id === id) ?? []).map((entry, i) => html`<li ?data-here=${i === 0}>${labelOf(entry)}</li>`)}<li>${T.frame.applications}</li></ul></div>
          <ul>${ordered.filter((entry) => !Object.hasOwn(PAGES, entry.id)).map((entry) => html`<li>${icon(entry.icon)}<span>${labelOf(entry)}</span></li>`)}<li>${icon("all")}<span>${T.frame.all}</span></li></ul></div><figcaption>${L.computer}</figcaption></figure>
        <figure><div class="co-phone"><div>${brand(name)}</div><ul>${[...entries.slice(0, IN_TABS), { id: "all", icon: "all", label: L.whole }].map((entry, i) => html`<li ?data-here=${i === 0}>${icon(entry.icon)}<span>${labelOf(entry)}</span></li>`)}</ul></div><figcaption>${L.phone}</figcaption></figure></div></section>
      <section><h3>${L.reads}</h3><ul class="co-reads">${C.words.examples.map((text) => html`<li>${clientText(text, noun())}</li>`)}</ul></section>
      ${["yes", "later"].includes(signIn) ? html`<section><h3>${L.mail}</h3><p class="co-mail">${L.subject(name)}</p></section>` : nothing}
    </aside>`;
  }

  // ── Around them ──
  /** What was changed last, and the way back: one step or, with more of them, to any. */
  function history() {
    const { server, saving } = company.state(), O = C.older;
    if (!server.last) return nothing;
    const { at, by, parts } = server.last, items = server.versions.filter((version) => version.parts.length).map((version) => ({ id: version.id, label: version.id === 1 ? O.first : version.changed.join() === "name" ? O.called(version.name) : O.before(version.changed), hint: longMoment(version.until), run: () => company.back(version.id) }));
    return html`<div class="co-history"><p>${upper(C.last(longMoment(at), (by ?? C.server) || C.someone, parts))}</p>${!items.length ? nothing : items.length === 1 ? button({ label: O.one, disabled: saving || company.parts().length > 0, click: items[0].run }) : menu({ title: O.title, items, trigger: { label: O.many, disabled: saving || company.parts().length > 0 } })}</div>`;
  }
  function trouble() {
    const { problem } = company.state(), P = C.problems;
    if (!problem) return nothing;
    const text = problem.kind === "changed" ? [P.changed(problem.who, problem.theirs), problem.both.length ? P.both(problem.both) : company.parts().length ? P.apart : ""].filter(Boolean).join(" ") : P[problem.kind] ?? problemText(problem);
    return problemLine(text, problem.kind === "unknown" ? html`<button type="button" @click=${company.check}>${P.check}</button>` : ["down", "pages"].includes(problem.kind) ? html`<button type="button" @click=${company.save}>${T.retry}</button>` : nothing);
  }
  function pending(looking) {
    const { saving } = company.state(), parts = company.parts();
    return html`<div class="co-pending" ?data-idle=${!parts.length}><p role="status">${saving ? C.saving : parts.length ? C.pending(parts) : ""}</p>
      ${button({ label: looking ? C.back : C.see, click: () => look(!looking) })}
      ${parts.length ? html`${button({ label: C.discard, disabled: saving, click: () => { clear(); company.discard(); } })}${button({ label: C.save, variant: "primary", disabled: saving || ui.reading, click: company.save })}` : nothing}</div>`;
  }
  const seen = { shown: null, problem: null };
  return {
    draw(looking) {
      const { kind, done, server } = company.state();
      if (kind !== "ready") return html`<section class="ok-list-area" aria-busy=${kind === "loading" ? "true" : nothing}>${kind === "loading" ? loading() : empty(C[kind], kind === "denied" ? nothing : button({ label: T.retry, click: company.start }))}</section>`;
      const problem = wrong("name"), [title, text] = done ? C.did[done.action] : [], parts = company.parts();
      // The key of a phone says «Listo»: it only puts the keyboard away. What changes it for everybody is its button.
      return html`<div class="ok-split is-company" ?data-looking=${looking}>
        <section class="ok-list-area" aria-label=${C.form}>
          ${history()}${trouble()}
          ${C.signIn[server.sign_in] && server.last && !parts.length ? html`<p class="ok-note">${C.signIn[server.sign_in]}</p>` : nothing}
          <form class="ok-fill" novalidate @submit=${(event) => { event.preventDefault(); document.activeElement?.blur(); }}>
            ${field({ id: "co-name", label: C.name.label, value: draft().name, max: NAME_MAX, problem, capital: "words", input: (name) => company.change({ name }) })}${problem ? problemLine(C.name[problem], nothing, "co-name-problem") : nothing}
            ${logo()}${words()}${menus()}
          </form>
        </section>
        ${preview()}${pending(looking)}
        ${doneLine({ done: done && { ...done, title: text }, name: title, undo: done?.undo ? () => company.back(done.undo) : null, dismiss: company.dismiss })}
      </div>`;
    },
    /** After it is drawn: to what is not right. */
    after(place) {
      const { shown, problem } = company.state();
      if (shown && shown !== seen.shown) place.querySelector("[aria-invalid]")?.focus();
      if (problem && problem !== seen.problem) place.querySelector(".ok-problem")?.scrollIntoView({ block: "center" });
      Object.assign(seen, { shown, problem });
    },
  };
}
