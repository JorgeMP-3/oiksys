// OikSys frame v1 · «Tu empresa», drawn with lit-html: on the left what can be changed, one part at a time, and beside it
// how OikSys is left for whoever is chosen. What is kept, sent and right is decided before (company-state.js and
// company-model.js).
import { html, nothing, render } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import T from "./es-company.js";
import W from "./es-work.js";
import { clientText } from "./client-words.js";
import { colourOf, IN_MENU, IN_TABS, NAME_MAX, nounOf, nounProblem, ROLE_MAX, tidy, WORD_MAX } from "./company-model.js";
import { createLook } from "./company-preview.js";
import { ENTRY } from "./company-state.js";
import { readLogo } from "./company-logo.js";
import { problemText } from "./work-actions.js";
import { button, doneLine, empty, icon, loading, menu, onNarrow, problemLine } from "./work-controls.js";

const PLAIN = { singular: "cliente", plural: "clientes", gender: "m" }, OWN = "#0f766e";
const sameDay = (a, b) => a.toDateString() === b.toDateString();
/** «hoy, 18:52», «ayer, 9:05», «24 dic, 9:05». */
function moment(text) {
  const at = new Date(text), now = new Date(), hour = at.toLocaleTimeString("es-ES", { hour: "numeric", minute: "2-digit" }), before = new Date(now.getTime() - 86_400_000);
  return `${sameDay(at, now) ? "hoy" : sameDay(at, before) ? "ayer" : at.toLocaleDateString("es-ES", { day: "numeric", month: "short" })}, ${hour}`;
}
const upper = (text) => text.charAt(0).toUpperCase() + text.slice(1);

export function mountCompany(place, { company, needs }) {
  // «Guardar» changes it for everybody. The key of a phone says «Listo»: there it only puts the keyboard away.
  const send = (event) => { event.preventDefault(); document.documentElement.hasAttribute("data-ok-keyboard") ? document.activeElement.blur() : company.save(); };
  // What is only of this screen: a word being corrected by hand, and the logo that is being read.
  const ui = { byHand: false, other: false, reading: false, logo: null, colours: [], ours: null, hex: null }, seen = { role: null, shown: null, problem: null, looking: false, top: 0 }, look = createLook({ lost: () => company.previewLost() });
  const draft = () => company.state().draft, word = (text, noun = draft().noun) => clientText(text, noun);
  const nameOf = (entry) => (entry.id.startsWith("tool:") ? entry.label : word(entry.label));
  const peopleOf = (id) => company.state().server.people.filter((person) => person.role === id);
  // Only the example has somebody in each role: an installation sends roles, and there the name would be the role's old one.
  const named = (person) => (company.state().server.trial ? person.name : null), needsOf = () => (company.state().server.trial ? "company" : null);
  const labels = (people) => (people.length === company.state().server.people.length ? [T.applications.everyone] : people.map((person) => draft().roles[person.role].label));
  /** What is not right shows once the person has asked to save. */
  const wrongIn = (part, role) => { const { shown } = company.state(); return shown?.part === part && (role === undefined || shown.role === role) ? shown.problem : null; };
  const note = (text, id) => (text ? html`<p class="ok-fill-note" id=${id ?? nothing}>${text}</p>` : nothing);
  const field = ({ id, label, value, problem, max, input, type = "text" }) => html`<label><span>${label}</span><input id=${id} type=${type} .value=${value} maxlength=${max} autocomplete="off" autocapitalize=${id === "ok-name" ? "words" : "off"} spellcheck="false" enterkeyhint="done"
    aria-invalid=${problem ? "true" : nothing} aria-describedby=${problem ? `${id}-problem` : nothing} @input=${(event) => input(event.target.value)}></label>${problem ? problemLine(problem, nothing, `${id}-problem`) : nothing}`;

  // ── Its brand ──
  async function takeLogo(file) {
    if (!file) return;
    Object.assign(ui, { reading: true, logo: null });
    draw();
    try {
      const { colours, ...logo } = await readLogo(file);
      Object.assign(ui, { reading: false, colours });
      company.change({ logo });
    } catch (error) { Object.assign(ui, { reading: false, logo: error.kind ?? "type" }); draw(); }
  }
  function logo() {
    const { logo: one } = draft(), fit = one && Math.min(56 / one.height, 150 / one.width), choose = (event) => { takeLogo(event.target.files[0]); event.target.value = ""; };
    return html`<fieldset class="ok-part" @dragover=${(event) => event.preventDefault()} @drop=${(event) => { event.preventDefault(); takeLogo(event.dataTransfer.files[0]); }}>
      <legend>${T.logo.label}</legend>
      ${one ? html`<div class="ok-grounds">${["light", "dark"].map((ground) => html`<figure data-ground=${ground} data-on=${one.on}><span><img src=${one.src} width=${Math.round(one.width * fit)} height=${Math.round(one.height * fit)} alt=${T.logo[ground]}></span></figure>`)}</div>` : nothing}
      <div class="ok-part-do">
        <label class="ok-btn ok-file"><input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" ?disabled=${ui.reading} @change=${choose}><span>${ui.reading ? T.logo.reading : one ? T.logo.change : T.logo.add}</span></label>
        ${one ? button({ label: T.logo.remove, variant: "quiet", click: () => { ui.colours = []; company.change({ logo: null }); } }) : nothing}
      </div>
      ${ui.logo ? problemLine(T.logo.problems[ui.logo]) : note([!one ? T.logo.drop : one.id === "first" ? "" : T.logo.on[one.on], T.logo.where].filter(Boolean).join(" "))}
    </fieldset>`;
  }
  function colour() {
    const now = draft().colour, { problem, nearest } = now ? colourOf(now) : {}, choose = (value) => { ui.hex = null; ui.ours = value; company.change({ colour: value }); };
    const write = (text) => { const value = text.trim().toLowerCase().replace(/^#?/, "#"); ui.hex = text; if (/^#[0-9a-f]{6}$/.test(value)) { ui.ours = value; company.change({ colour: value }); } else draw(); };
    const swatch = (value, name) => html`<button type="button" class="ok-swatch" aria-label=${name ?? value} title=${name ?? value} aria-pressed=${String(value === now)} @click=${() => choose(value)}><svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" fill=${value} /></svg></button>`;
    const bad = ui.hex !== null && !/^#?[0-9a-f]{6}$/i.test(ui.hex.trim());
    return html`<fieldset class="ok-part">
      <legend>${T.colour.label}</legend>
      <label class="ok-pick"><input type="radio" name="colour" .checked=${!now} @change=${() => { ui.hex = null; company.change({ colour: null }); }}><span>${T.colour.own}</span></label>
      <label class="ok-pick"><input type="radio" name="colour" .checked=${Boolean(now)} @change=${() => choose(ui.colours[0] ?? ui.ours ?? company.state().server.company.colour ?? OWN)}><span>${T.colour.ours}</span></label>
      ${!now ? nothing : html`<div class="ok-colours">
          <input type="color" aria-label=${T.colour.pick} .value=${now} @input=${(event) => choose(event.target.value)}>
          <input type="text" class="ok-hex" aria-label=${T.colour.hex} maxlength="7" autocomplete="off" autocapitalize="off" spellcheck="false" .value=${ui.hex ?? now} aria-invalid=${bad ? "true" : nothing} @input=${(event) => write(event.target.value)}>
          ${ui.colours.length ? html`<span class="ok-from-logo"><small>${T.colour.logo}</small>${ui.colours.map((value) => swatch(value))}</span>` : nothing}
        </div>
        ${bad ? problemLine(T.colour.invalid) : problem === "faint" ? html`<div class="ok-nearest" role="alert"><p>${T.colour.faint}</p><p>${swatch(nearest, T.colour.nearest)}<span>${T.colour.nearest}</span>${button({ label: T.colour.use, click: () => choose(nearest) })}</p></div>` : note(T.colour.reach)}`}
    </fieldset>`;
  }
  const brand = () => { const problem = wrongIn("name"); return html`${field({ id: "ok-name", label: T.name.label, value: draft().name, max: NAME_MAX, problem: problem && T.name[problem], input: (name) => company.change({ name }) })}${logo()}${colour()}`; };

  // ── Its word ──
  function words() {
    const now = draft().noun ?? PLAIN, common = T.words.common.includes(now.singular) && !ui.other, problem = wrongIn("noun") && nounProblem(now);
    const set = (noun) => company.change({ noun: noun.singular === "cliente" && noun.plural === "clientes" && noun.gender === "m" ? null : noun });
    const write = (singular) => set(ui.byHand ? { ...now, singular } : nounOf(singular));
    const small = (text) => text.toLocaleLowerCase("es").replace(/^\s+/, "");
    const good = !nounProblem({ ...now, singular: tidy(now.singular), plural: tidy(now.plural) });
    return html`<fieldset class="ok-part">
        <legend>${T.words.ask}</legend>
        <div class="ok-chips">${T.words.common.map((one) => html`<button type="button" class="ok-chip" aria-pressed=${String(common && one === now.singular)} @click=${() => { Object.assign(ui, { other: false, byHand: false }); set(nounOf(one)); }}>${upper(nounOf(one).plural)}</button>`)}
          <button type="button" class="ok-chip" aria-pressed=${String(!common)} @click=${() => { ui.other = true; draw(); place.querySelector("#ok-one")?.select(); }}>${T.words.other}</button></div>
      </fieldset>
      ${common ? nothing : html`<div class="ok-fill-pair">
          <div class="ok-fill">${field({ id: "ok-one", label: T.words.one, value: now.singular, max: WORD_MAX, input: (text) => write(small(text)) })}</div>
          <div class="ok-fill">${field({ id: "ok-many", label: T.words.many, value: now.plural, max: WORD_MAX, input: (text) => { ui.byHand = true; set({ ...now, plural: small(text) }); } })}</div>
        </div>
        ${problem ? problemLine(T.words[problem]) : nothing}
        <fieldset class="ok-part"><legend>${T.words.gender}</legend><div class="ok-seg-pair" role="group">${["m", "f"].map((gender) => html`<button type="button" class="ok-chip" aria-pressed=${String(now.gender === gender)} @click=${() => { ui.byHand = true; set({ ...now, gender }); }}>${T.words[gender](now.singular || "…")}</button>`)}</div></fieldset>`}
      <section class="ok-reads" aria-label=${T.words.reads}><h3>${T.words.reads}</h3><ul>${T.words.examples.map((text) => html`<li>${good ? word(text, now) : "…"}</li>`)}</ul></section>`;
  }

  // ── Its roles ──
  /** The menu of a role as three places. Only what it may open can be moved; the rest says why it is not there. */
  function menuOf(id) {
    const { server } = company.state(), role = draft().roles[id], may = new Set(peopleOf(id).flatMap((person) => person.may)), entries = new Map(server.entries.map((entry) => [entry.id, entry]));
    const chosen = (role.menu ?? [...may]).filter((entry) => may.has(entry) && entries.has(entry) && !draft().off.includes(entry));
    const rest = server.entries.filter((entry) => may.has(entry.id) && !chosen.includes(entry.id) && !draft().off.includes(entry.id)), closed = server.entries.filter((entry) => !may.has(entry.id));
    const move = (entry, by) => { const next = [...chosen], at = next.indexOf(entry); [next[at], next[at + by]] = [next[at + by], next[at]]; company.changeRole(id, { menu: next }); requestAnimationFrame(() => place.querySelector(`[data-entry="${CSS.escape(entry)}"] button:not(:disabled)`)?.focus()); };
    const row = (entry, at) => html`<li data-entry=${entry.id} class="ok-entry">
      ${icon(entry.icon)}<b>${nameOf(entry)}</b>
      ${at === 0 ? html`<small>${T.roles.first}</small>` : at > 0 ? html`${button({ label: T.roles.up(nameOf(entry)), icon: "up", only: true, variant: "quiet", disabled: at === 1, click: () => move(entry.id, -1) })}${button({ label: T.roles.down(nameOf(entry)), icon: "down", only: true, variant: "quiet", disabled: at === chosen.length - 1, click: () => move(entry.id, 1) })}
        ${button({ label: T.roles.take, variant: "quiet", click: () => company.changeRole(id, { menu: chosen.filter((one) => one !== entry.id) }) })}` : at === -1 ? button({ label: T.roles.put, click: () => company.changeRole(id, { menu: [...chosen, entry.id] }) }) : nothing}</li>`;
    const group = (title, items, from) => (items.length ? html`<section class="ok-places"><h4>${title}</h4><ul>${repeat(items, (entry) => entry.id, (entry, i) => row(entry, from == null ? -1 : from === "closed" ? -2 : from + i))}</ul></section>` : nothing);
    const own = chosen.map((entry) => entries.get(entry));
    return html`<div class="ok-role-menu">${group(T.roles.phone, own.slice(0, IN_TABS), 0)}${group(T.roles.computer, own.slice(IN_TABS, IN_MENU), IN_TABS)}${group(T.roles.all, [...own.slice(IN_MENU), ...rest], null)}
      ${closed.length ? html`${group(T.roles.closed, closed, "closed")}${note(T.roles.permission)}` : nothing}</div>`;
  }
  function roles() {
    const { role: open, server } = company.state(), ids = Object.keys(draft().roles);
    return html`<ul class="ok-roles">${repeat(ids, (id) => id, (id) => {
      const role = draft().roles[id], people = server.people.filter((person) => person.role === id), problem = wrongIn("roles", id), on = open === id;
      return html`<li data-role=${id} ?data-open=${on}>
        <button type="button" class="ok-role" aria-expanded=${String(on)} @click=${() => company.openRole(on ? null : id)}><span><b>${role.label || "…"}</b><small>${T.roles.people(people.map(named).filter(Boolean))}</small></span>${icon(on ? "up" : "down")}</button>
        ${!on ? nothing : html`<div class="ok-fill">${field({ id: "ok-role-name", label: T.roles.name, value: role.label, max: ROLE_MAX, problem: problem && T.roles[problem], input: (label) => company.changeRole(id, { label }) })}${note(T.roles.same)}${menuOf(id)}</div>`}
      </li>`;
    })}</ul>`;
  }

  // ── Its applications ──
  function applications() {
    const { server } = company.state(), off = draft().off, was = server.company.off;
    return html`<ul class="ok-apps">${repeat(server.entries.filter((entry) => entry.application), (entry) => entry.id, (entry) => {
      const on = !off.includes(entry.id), users = server.people.filter((person) => person.may.includes(entry.id)), names = labels(users), moved = on === was.includes(entry.id);
      const brings = entry.brings.filter((source) => users.some((person) => person.sources.includes(source))), page = users.some((person) => person.blocks.includes(entry.id));
      const effects = !moved ? [] : !users.length ? [T.applications.nobody] : on ? [T.applications.gains(names)] : [T.applications.loses(names), ...brings.map((source) => T.applications.home[source]), ...(page ? [word(T.applications.page)] : []), T.applications.keeps];
      return html`<li data-app=${entry.id} ?data-off=${!on}>
        <label>${icon(entry.icon)}<span><b>${nameOf(entry)}</b><small>${effects.length ? nothing : T.applications.used(names)}</small></span><input type="checkbox" role="switch" .checked=${on} aria-label=${nameOf(entry)} aria-describedby="ok-app-${entry.id}" @change=${() => company.change({ off: on ? [...off, entry.id] : off.filter((id) => id !== entry.id) })}></label>
        <div id="ok-app-${entry.id}" role="status">${effects.length ? html`<ul>${effects.map((text) => html`<li>${text}</li>`)}</ul>` : nothing}</div>
      </li>`;
    })}</ul>`;
  }

  // ── Around them ──
  /** How a version is told from the others: by what was changed after it and, when that was the name, by the name it had. */
  const wasSo = ({ changed, name }) => (!changed?.length ? T.back.same : changed.join() === "name" ? T.back.called(name) : T.back.before(changed.map((part) => T.parts[part])));
  /** What was changed last, and the way back: one step or, with more of them, to any. */
  function history() {
    const { server, saving } = company.state();
    if (!server.last) return nothing;
    const { at, by, parts } = server.last, items = server.versions.filter((version) => version.parts.length).map((version, i, all) => ({ id: String(version.id), label: i === all.length - 1 && version.id === 1 ? T.back.first : wasSo(version), hint: moment(version.until), run: () => company.back(version.id) }));
    // Back where it started, there is nothing to go back from: «Deshacer» has just offered the other way. The first version
    // is not always there: only the last ones are kept.
    if (!items.length || server.versions.some((version) => version.id === 1 && !version.parts.length)) return nothing;
    return html`<div class="ok-own-note ok-history"><span>${upper(T.last(moment(at), by || T.someone, parts.map((part) => T.parts[part])))}</span>${items.length === 1 ? button({ label: T.back.one, needs: needsOf(), disabled: saving, click: items[0].run }) : menu({ title: T.back.title, items, trigger: { label: T.back.many, needs: needsOf(), disabled: saving } })}</div>`;
  }
  /** What the two changed: what the other one left, and that this person's goes over it unless they say so. */
  function both() {
    const { server } = company.state(), entries = new Map(server.entries.map((entry) => [entry.id, nameOf(entry)]));
    const said = ({ part, role, field, who }) => {
      const now = role ? server.company.roles[role][field] : server.company[part], by = who || upper(T.someone);
      return role ? T.both[field](by, field === "menu" ? (now ?? []).map((id) => entries.get(id)).filter(Boolean) : now, draft().roles[role].label || server.company.roles[role].label) : T.both[part](by, part === "noun" ? (now ?? PLAIN).singular : now);
    };
    const list = company.both();
    return list.length ? html`<div class="ok-both"><p id="ok-both">${T.both.title}</p><ul aria-labelledby="ok-both">${repeat(list, ({ part, role, field }) => [part, role, field].join(), (one) => html`<li><span>${said(one)}</span>${button({ label: T.both.keep, about: said(one), click: () => { clear(); company.keepTheirs(one); } })}</li>`)}</ul></div>` : nothing;
  }
  function trouble() {
    const { problem } = company.state(), left = both();
    if (!problem) return left === nothing ? nothing : html`<div class="ok-trouble">${left}</div>`;
    const text = problem.kind === "changed" ? T.problems.conflict(problem.who, problem.parts.map((part) => T.parts[part]), { left: company.parts().length, back: problem.action === "back" }) : problem.kind === "lost" ? T.problems.lost : problem.kind === "invalid" ? W.problems.down : problemText(problem);
    return html`<div class="ok-trouble">${problemLine(text, problem.kind === "unknown" ? html`<button type="button" @click=${company.check}>${T.problems.check}</button>` : nothing)}${left}</div>`;
  }
  const looks = () => {
    const { as, device, server, preview, previewDown } = company.state(), person = as === ENTRY ? null : server.people.find((one) => one.role === as) ?? server.people[0];
    if (preview && !(narrow.matches && !company.state().looking)) look.show({ preview, as: person?.role ?? ENTRY, device: narrow.matches ? "phone" : device, title: person ? T.look.frame(named(person) ?? draft().roles[person.role].label) : T.look.entryFrame });
    return html`<aside class="ok-panel is-look" aria-label=${T.look.title}>
      <header class="ok-look-top">
        <label><span>${T.look.as}</span><span class="ok-select"><select @change=${(event) => company.lookAs(event.target.value)}>${server.people.map((one) => html`<option value=${one.role} .selected=${one.role === person?.role}>${T.look.person(named(one), draft().roles[one.role].label || "…")}</option>`)}<option value=${ENTRY} .selected=${!person}>${T.look.entry}</option></select></span></label>
        <div class="ok-seg-pair" role="group" aria-label=${T.look.device}>${["phone", "computer"].map((id) => html`<button type="button" class="ok-chip" aria-pressed=${String(device === id)} @click=${() => company.device(id)}>${T.look[id]}</button>`)}</div>
      </header>
      ${previewDown ? problemLine(T.look.down) : nothing}
      ${look.place}
      <div class="ok-panel-do">${button({ label: T.save, variant: "primary", needs: needsOf(), disabled: !company.parts().length || company.state().saving, click: () => company.save() })}${button({ label: T.discard, disabled: !company.parts().length, click: () => { clear(); company.discard(); company.looking(false); } })}</div>
    </aside>`;
  };
  const clear = () => Object.assign(ui, { byHand: false, other: false, logo: null, hex: null, colours: [] });
  function pending() {
    const parts = company.parts();
    return html`<div class="ok-pending" role="status">${parts.length ? html`<span>${narrow.matches && parts.length > 1 ? T.count(parts.length) : T.pending(parts.map((part) => T.parts[part]))}</span>${button({ label: T.discard, variant: "quiet", click: () => { clear(); company.discard(); } })}` : html`<span></span>`}<span class="ok-pending-see">${button({ label: T.see, click: () => company.looking(true) })}</span></div>`;
  }

  const VIEWS = { brand, words, roles, applications };
  function draw() {
    const state = company.state(), { kind, view, done, looking } = state;
    if (kind !== "ready") return render(html`<section class="ok-list-area" aria-busy=${kind === "loading" ? "true" : nothing}>${kind === "loading" ? loading() : empty(T[kind], kind === "denied" ? nothing : button({ label: W.retry, click: company.start }))}</section>`, place);
    render(html`<div class="ok-split is-company" data-side ?data-looking=${looking}>
      <section class="ok-list-area ok-company" aria-label=${T.form}>
        ${history()}${trouble()}
        <form class="ok-fill" novalidate data-ok-kept data-view=${view} @submit=${send}>${VIEWS[view]()}</form>
        ${pending()}
      </section>
      ${looks()}
      ${doneLine({ done, name: done && (state.server.trial ? T.trial : T.did)[done.action], undo: done?.undo && (() => company.back(done.undo)), dismiss: company.dismiss })}
    </div>`, place);
    // The focus: to what is not right, and to the title when the preview takes the screen or leaves it.
    if (state.shown && state.shown !== seen.shown) place.querySelector("[aria-invalid], .ok-problem")?.focus?.();
    // Somebody saved first: what they left is read before saving again, wherever the person was.
    if (state.problem?.kind === "changed" && state.problem !== seen.problem) requestAnimationFrame(() => place.querySelector(".ok-trouble")?.scrollIntoView({ block: "center" }));
    if (looking !== seen.looking) {
      // On a phone the preview takes the page: it starts at the top, and the form comes back where it was.
      if (looking) seen.top = scrollY;
      scrollTo(0, looking ? 0 : seen.top);
      document.querySelector(".ok-band-title").focus({ preventScroll: true });
    }
    if (state.role && state.role !== seen.role) place.querySelector(`[data-role="${state.role}"]`)?.scrollIntoView({ block: "nearest" });
    Object.assign(seen, { shown: state.shown, problem: state.problem, looking, role: state.role });
  }
  const narrow = matchMedia("(max-width: 44.99rem)");
  company.subscribe(draw);
  onNarrow(draw);
  draw();
}
