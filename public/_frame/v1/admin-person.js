// OikSys frame v1 · one person, in «Personas»: which clients they see and which one they lack, since when, and it is given back or taken
// away here; beside it, what they can open and why, with one switch for each thing, for this person alone. And whoever has come in and
// nobody has said who they are. It asks the server for one change at a time and draws what there is once the server has answered.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { button, facts, icon, linkButton, menu, problemLine } from "./work-controls.js";
import { departureOf } from "./admin-actions.js";
import { LIST, actionsForClient, admits, clientNamed, followsRoleList, levelOf, listOf, permitChange, permissionLines, reasons, received, same, seen, thingOf, union, valueOf } from "./admin-model.js";
import { permitSwitches } from "./admin-permit-switches.js";
import { personAction } from "./admin-record.js";
import { directoryOf } from "./profile-rows.js";
import { logo } from "./faces.js";
import { shortDay } from "./work-dates.js";
import A from "./es-admin.js";
import D from "./es-departures.js";
import T from "./es-work.js";
import P from "./es-admin-people.js";

const S = P.sees, O = P.opens, W = P.which1, some = (value) => value === "*" || value.length > 0;
/** Of a list of a permission, more than three are named by whoever asks for them. */
const NAMED = 3;
/** With more clients taken away than these, each one has its square and not a band of its own. */
const BANDS = 3, CHANGES = 4;

/** Names, the first ones said and the others behind «3 más», which opens and says which ones. */
export const namedList = (all) => (all.length <= NAMED + 1 ? P.list(all) : html`${P.opens.more(all.slice(0, NAMED), all.length - NAMED)[0]} <details class="adp-names"><summary>${P.opens.more([], all.length - NAMED)[1]}</summary><span>${P.list(all.slice(NAMED))}</span></details>`);
/** Which applications show something of a client to somebody, once the client is in their list. */
export const showing = (permits, target, id) => actionsForClient(permits, target, id).map(({ app }) => app);

export function personView({ admin, exits, data, looks, name, roleName, clientName, verb, firstOf, portrait, mark, oiksys, agentMark, when, trouble, history, whoDid, personOf, onlyOwner, admins, permits: agentPermits, settle, redraw }) {
  const state = admin.state, d = exits.people;
  let adjusting = null, deciding = null, chosen = null;
  const quietly = (one) => { const { form } = state(); return form?.quiet && (form.person ?? form.target)?.id === one.id ? form : null; };
  const client = (one, size) => logo(looks.client(one), size);

  // ── Their name, and what is done with them ──
  const hero = (one, { title, about, acts = nothing, more = nothing }) => html`<div class="adp-one">${one.kind === "agent" ? agentMark(one, false) : portrait(one, "xl")}<div><h2 class="ok-panel-title adp-big" id="ok-admin-title" tabindex="-1">${title}</h2>${about ? html`<p class="adp-lin">${about}</p>` : nothing}${more}${acts === nothing ? nothing : html`<div class="adp-do">${acts}</div>`}</div></div>`;
  /** What was left half done in Plane by the service before this one. */
  function older(one) {
    const may = admin.may(one);
    return one.departures.map((entry) => html`<div class="ok-note adm-note"><p>${A.departures[departureOf(entry)]}</p><p>${entry.estado === "reactivada" && data.plane ? linkButton({ label: A.recover, href: data.plane + "/", out: true }) : nothing}${!may.change || ["enviando", "desconocida"].includes(entry.estado) ? nothing : button({ label: A.check, click: () => admin.ask("departure", { person: one, row: entry }) })}</p></div>`);
  }
  function acts(one) {
    const may = admin.may(one), wants = admin.asks(one), go = (action, more = {}) => () => admin.ask(action, { person: one, ...more }), role = () => admin.ask("role", { person: one, role: one.proposed ?? one.role ?? "" });
    const main = [wants === "role" && may.role && ["role", P.acts.giveRole, role, "primary"], may.retry && ["retry", P.acts.retry, go("retry"), "primary"], may.send && ["send", P.acts.send, go("send"), "primary"], may.resend && ["resend", P.acts.again, go("resend")], may.cancel && ["cancelInvite", may.send ? P.acts.unlist : P.acts.cancel, go("cancelInvite")],
      one.waiting && may.adopted && ["adopted", A.menu.adopted, go("adopted"), "primary"], one.guest && !one.waiting && may.type && ["type", P.acts.team, go("type", { type: "team" })], may.role && wants !== "role" && one.status !== "out" && ["role", one.mine ? P.acts.ownRole : P.acts.role, role], may.off && ["off", one.guest ? P.acts.takeGuest : P.acts.leaves, () => { admin.ask("off", { person: one, quiet: true }); settle(); }]].filter(Boolean);
    const item = (id, action, more) => ({ id, label: A.menu[id], run: go(action ?? id, more) }), there = new Set(main.map(([id]) => id));
    const rest = [one.status === "out" && may.role && { id: "role", label: A.menu.role, run: role }, may.factor && item(one.required ? "factorOff" : "factorOn", "factor", { required: !one.required }), may.type && (!one.unknown || one.status === "out") && item("type", "type", { type: one.type }), may.link && item("link", "link", { subject: "" }),
      may.whatsapp && !one.whatsapp && item("whatsapp", "whatsapp", { number: "" }), may.change && one.whatsapp?.state === "unverified" && item("whatsappOk"), may.adopted && item("adopted"), may.change && one.whatsapp && item("whatsappOff"), may.unlink && item("unlink")].filter((entry) => entry && !there.has(entry.id));
    return main.length || rest.length ? html`${main.map(([, label, click, variant]) => button({ label, click, variant }))}${rest.length ? menu({ title: P.acts.more(firstOf(one)), items: rest, trigger: { label: T.more, icon: "dots", only: true } }) : nothing}` : nothing;
  }
  const moment = (at) => (at ? when(Number(at)) : "");
  function access(one) {
    const { invite } = one, s = A.statusAbout;
    if (one.status === "failed") return invite.reason === "rejected" ? s.rejected : s.failed;
    if (one.status === "invited") return invite.state === "sent" ? S.sent(moment(invite.sent_at ?? invite.updated), until(invite.expires_at)) : s[invite.state];
    return one.unsure ? s.unsure : s[one.status];
  }
  /** The end of an invitation is ahead: «mañana a las 10:05». */
  function until(at) {
    if (!at) return "";
    const date = new Date(Number(at)), noon = (one) => new Date(one).setHours(12, 0, 0, 0), says = (parts) => new Intl.DateTimeFormat("es-ES", parts).format(date);
    return P.until(Math.round((noon(date) - noon(new Date())) / 86400_000), says({ day: "numeric", month: "long" }), says({ hour: "numeric", minute: "2-digit" }));
  }
  const dot = (text) => (/[.!?]$/.test(text) ? text : text + ".");

  // ── Their clients ──
  /** What is said about clients, to oneself or of somebody else. */
  const said = (one) => (one.mine ? { ...P.clients, ...P.clients.mine } : P.clients);
  /** What the list «Clientes» gives this person now, and which of the ones there are it leaves out. */
  function clientsOf(one) {
    const { permits, clients, archived, has } = state(), thing = thingOf(permits, LIST);
    if (one.guest || one.waiting || one.unknown || !thing || has.clients !== "ready") return null;
    const { own, value, role } = valueOf(permits, one, thing, "leer"), held = value === "*" ? value : value.map((id) => permits.owners.get(id) ?? id), sees = clients.filter(({ id }) => held === "*" || held.includes(id));
    return { own, value, role, sees, lacks: clients.filter((each) => !sees.includes(each)), old: held === "*" ? 0 : held.filter((id) => archived.has(id)).length };
  }
  /** The change that took this client away, when the record says it: before it they had it and after it they do not. */
  function takenAt(one, { id, since }) {
    const { permits } = state(), role = valueOf(permits, { ...one, id: "" }, thingOf(permits, LIST), "leer").value;
    const has = (value, at) => { const given = value ?? role; return given === "*" ? !since || since <= at : given.some((each) => (permits.owners.get(each) ?? each) === id); };
    for (const entry of history(one) ?? []) if (entry.kind === "permiso" && entry.scope === "persona" && entry.app === LIST) return has(entry.before, entry.at) && !has(entry.after, entry.at) ? entry : has(entry.after, entry.at) ? null : earlier(one, entry, has);
    return null;
  }
  function earlier(one, from, has) {
    const all = history(one).filter((entry) => entry.kind === "permiso" && entry.scope === "persona" && entry.app === LIST);
    return all.slice(all.indexOf(from)).find((entry) => has(entry.before, entry.at) && !has(entry.after, entry.at)) ?? null;
  }
  const shows = (one, id) => showing(state().permits, one, id);
  /** One client more, or one less. `now`: without another question, because it is only going back. */
  function askClient(one, { id, name: label }, taking, now = false) {
    const { permits, clients } = state(), thing = thingOf(permits, LIST), { value } = valueOf(permits, one, thing, "leer"), first = firstOf(one), C = said(one);
    const next = taking ? (value === "*" ? clients.map((each) => each.id) : value).filter((each) => (permits.owners.get(each) ?? each) !== id) : union(value, [id]);
    admin.ask("permit", { target: one, thing: LIST, actions: ["leer"], changes: [permitChange(permits, one, thing, "leer", next)], taking, giving: !taking, title: taking ? C.pick(first, label) : C.offer(first, label), did: taking ? [C.didTake(first, label), ""] : null,
      receipt: taking ? null : read => [read && received(state(), personOf(one.id), [id]) ? C.didGive(first, label) : P.alone.unconfirmed, ""], client: id, quiet: true });
    if (now && !followsRoleList(permits, one)) settle(admin.save(), id); else setTimeout(() => { const place = document.querySelector(".adp-mini"); place?.scrollIntoView({ block: "nearest" }); place?.querySelector("button")?.focus({ preventScroll: true }); });
  }
  const marks = (one, apps) => html`<p class="adp-marks">${oiksys()}${apps.map((app) => mark(app.id, app.label))}${hasAgent(one) ? agentMark(one) : nothing}<span class="ok-sr">${P.list(["OikSys", ...apps.map((app) => app.label), ...(hasAgent(one) ? [O.agent] : [])])}</span></p>`;
  const hasAgent = (one) => { const { permits } = state(), agent = thingOf(permits, "mcp"); return Boolean(admin.agentsDoor && agent && some(valueOf(permits, one, agent, "leer").value)); };
  function mini(one, form, value) {
    const { clients } = state(), id = form.client, label = clients.find((each) => each.id === id)?.name ?? clientName(id), first = firstOf(one), apps = shows(one, id), { rows, reading } = d.preview(), C = said(one);
    const yes = button({ label: form.taking ? C.take : C.give, variant: "primary", disabled: form.saving || form.problem?.kind === "unknown", click: () => settle(admin.save(), id) }), no = button({ label: form.taking ? C.leave : C.notNow, disabled: form.saving, click: () => settle(admin.closeForm(), id) });
    return html`<div class="adp-mini" @keydown=${(event) => { if (event.key === "Escape" && !form.saving) { event.preventDefault(); settle(admin.closeForm(), id); } }}>
      <div class="adp-closes"><h4>${(form.taking ? C.willLose : C.willSee)(first, label)}</h4>${!form.taking && !apps.length ? html`<p>${C.only}</p>` : marks(one, apps)}${!form.taking && followsRoleList(state().permits, one) ? html`<p>${P.clients.separate(first, one.mine)}</p>` : nothing}${form.taking && value === "*" ? html`<p>${C.choose}</p>` : nothing}${trouble(form)}<div class="adp-do">${yes}${no}</div></div>
      ${form.taking && (rows.length || reading) ? html`<div class="adp-stays" role="status"><h4>${rows.some((row) => row.manage) || reading ? C.plane : C.planeMaybe}</h4>${reading ? html`<p>${D.reading}</p>` : rows.map((row) => (row.manage ? html`<p class="adp-whose">${mark("plane-tasks", "Plane")}<span>${C.planeYou}<small>${C.planeLooks}</small></span></p>` : html`<p>${row.who ? D.notYours(row.name, row.who) : row.name ? D.unknown(row.name) : D.failed}</p>`))}</div>` : nothing}</div>`;
  }
  /** One client that is missing: since when, whether the project of Plane goes on open, and the way back. */
  function band(one, each, row, may) {
    const C = said(one), { form } = state(), entry = takenAt(one, each), held = row && d.held(row.id), off = Boolean(row) && (held || d.busy(row.id) || d.writing()), title = C.gone(each.name);
    const plane = !row ? "" : d.busy(row.id) ? D.reading : row.failed ? C.planeUnknown(when(row.failed)) : row.checked ? C.planeIn(when(row.checked)) : C.planeNotYet;
    return html`<li class="adp-lack" data-key=${each.id}>${each.logo === null ? nothing : client(each, "l")}<div><b>${each.name}</b>
        <small role="status">${[entry && (entry.actor?.id === admin.me.id ? C.you(when(entry.at)) : C.who(whoDid(entry), when(entry.at))), hasAgent(one) ? C.effectAgent : C.effect, plane, row?.previous && C.planeOld, held && P.gone.holding, may && !shows(one, each.id).length && C.only].filter(Boolean).join(" ")}</small></div>
      <div class="adp-do">${row ? html`${row.manage ? html`<a class="ok-btn is-primary" href=${row.manage} target="_blank" rel="noopener noreferrer" @click=${() => d.visit(row.id)}>${C.takePlane}${icon("out")}</a>` : nothing}
        ${admin.locked(one) || !row.manage ? nothing : html`${button({ label: P.gone.look, about: title, disabled: off, click: () => d.look({ action: "project", id: row.id }) })}${row.failed ? button({ label: P.gone.seen, about: title, disabled: off, click: () => d.hold({ key: row.id, title, job: { action: "confirm", id: row.id, checked: row.checked } }) }) : nothing}`}` : nothing}
        ${may ? button({ label: C.back, about: each.name, disabled: Boolean(form?.saving), click: () => askClient(one, each, false, true) }) : nothing}</div></li>`;
  }
  /** Without the names it is known how many they are: that comes with the permission. */
  const held = (one) => { const value = listOf(state().permits, one); return value === "*" ? value : value.length; };
  function itsClients(one, list) {
    const C = said(one), { clients, has } = state(), may = admin.may(one).permit, form = quietly(one), first = firstOf(one), open = d.projects(one), closed = d.closed(one), key = d.ownKey();
    if (!list) return has.clients !== "ready" && !one.guest && !one.unknown && !one.waiting ? html`<section class="adp-its">${problemLine(`${C.unread}${one.mine ? "" : ` ${C.still(first, held(one))}`}`, html`<button type="button" @click=${admin.start}>${T.retry}</button>`)}</section>` : nothing;
    const taken = list.lacks.filter((each) => takenAt(one, each)), rows = new Map(open.filter((row) => row.name).map((row) => [row.client, row])), bands = [...(taken.length <= BANDS ? taken : []), ...list.lacks.filter((each) => rows.has(each.id) && !(taken.length <= BANDS && taken.includes(each)))], rest = list.lacks.filter((each) => !bands.includes(each));
    // Of a client that whoever looks does not have, its name is not theirs to know.
    const hidden = open.filter((row) => !row.name || !clients.some(({ id }) => id === row.client)), asked = form?.client ? form : null;
    const note = list.own === undefined ? (list.role === "*" ? (one.mine ? C.byYours : C.byRole) : C.roleSome) : list.own === "*" ? C.everyOne : may ? C.chosen : C.chosenBy;
    const tile = (each, has) => html`<li><button type="button" class="adp-tile" data-key=${each.id} ?data-none=${!has} aria-pressed=${asked?.client === each.id ? "true" : nothing} aria-label=${may ? (has ? C.pick : C.offer)(first, each.name) : each.name} ?disabled=${!may || Boolean(form?.saving)} @click=${() => askClient(one, each, has)}>${client(each, "m")}<b>${each.name}</b></button></li>`;
    return html`<section class="adp-its">
      ${bands.length || hidden.length ? html`<ul class="adp-lacks">${repeat(bands, ({ id }) => id, (each) => band(one, each, rows.get(each.id), may))}${hidden.map((row) => (row.manage ? band(one, { id: row.client, name: row.name ?? D.hidden, logo: null }, row, false) : html`<li class="adp-lack"><div><b>${row.name ?? D.hidden}</b><small>${D.needsTasks(row.who)}</small></div></li>`))}</ul>` : nothing}
      ${key ? problemLine(D.ownKey, html`<a href=${key}>${D.key}</a>`) : nothing}${open.length ? d.problem() : nothing}
      <div class="adp-bar"><h3 class="adp-h2">${list.lacks.length ? C.his : one.mine ? C.yours : C.all}</h3><span>${clients.length ? note : C.empty} ${may ? html`<button type="button" class="adp-text" @click=${() => admin.pick(LIST, { target: one, give: false, actions: ["leer"] })}>${C.change}</button>` : nothing}</span></div>
      ${asked && !(asked.saving && !asked.taking && bands.some(({ id }) => id === asked.client)) ? mini(one, asked, list.value) : nothing}
      <ul class="adp-tiles">${repeat(list.sees, ({ id }) => id, (each) => tile(each, true))}${repeat(rest, ({ id }) => id, (each) => tile(each, false))}</ul>
      ${list.old ? html`<p class="adp-small">${C.archived(list.old)}</p>` : nothing}
      ${closed.length ? html`<details class="ok-more-of"><summary>${D.confirmedProjects}</summary><ul class="ok-todos">${closed.map((row) => html`<li><span><b>${row.name ?? D.hidden}</b><small>${D.confirmed(row.finished.name || row.finished.id, when(row.finished.at ?? row.checked))}</small></span></li>`)}</ul></details>` : nothing}</section>`;
  }

  // ── What they can open, and why ──
  const linesOf = (one, thing) => permissionLines(state().permits, one, thing);
  function whyOf(one, lines) {
    if (!one.role) return lines.every((line) => line.own === undefined) ? A.permits.start : O.why.own;
    const why = one.mine ? O.whyYours : O.why, apart = lines.filter((line) => !line.same);
    return !apart.length ? why.role : apart.every((line) => line.more) ? why.more : apart.every((line) => line.less) ? why.less : why.other;
  }
  /** Without the names of the clients it says how many they are, and never their references. */
  const named = (ids) => (state().has.clients === "ready" || ids.some((id) => clientNamed(state(), id)[0] !== "unread") ? namedList(ids.map(clientName)) : A.permits.count(ids.length).replace(/^de /, ""));
  const actionName = (one, thing, action) => (thing.id === "mcp" ? (one.mine ? O.agentYours[action] : typeof O.agentActs[action] === "function" ? O.agentActs[action](firstOf(one)) : O.agentActs[action]) ?? verb(thing, action) : one.mine ? verb(thing, action) : P.theirs(verb(thing, action)));
  /** When this person was given it or it was taken from them, and by whom, if it is what holds now. */
  function since(one, thing, action, on) {
    const entry = history(one)?.find((each) => each.kind === "permiso" && each.scope === "persona" && each.app === thing.id && each.operation === action);
    return entry ? (on ? O.gave : O.took)(whoDid(entry), when(entry.at)) : "";
  }
  // A person's actions can have independent exceptions. Neither the role nor a neighbouring action
  // tells us which clients an exception used to cover, even when both currently give all clients.
  const needsClients = (thing, line) => thing.byClient && !line.on;
  function flip(one, thing, line, lines) {
    if (state().form?.saving) return;
    if (needsClients(thing, line)) {
      admin.pick(thing.id, { target: one, give: false, actions: [line.action] });
      return admin.change({ scope: "some", clients: [] });
    }
    const { permits } = state(), first = lines[0], change = (each, value) => permitChange(permits, one, thing, each.action, value), back = (each) => change(each, some(each.role) ? null : "*");
    // No action implies another (oiksys.permisos.v1), so each one gives only itself. Taking the first away closes the application: it takes with it the ones they have, and it is said.
    const changed = line === first && line.on ? lines.filter((each) => each.on) : [line];
    admin.ask("permit", { target: one, thing: thing.id, actions: changed.map((each) => each.action), changes: changed.map((each) => (line.on ? change(each, []) : back(each))), taking: line.on, giving: !line.on, title: `${thing.label}, ${name(one)}`, quiet: true });
    settle(admin.save(), thing.id);
  }
  function switches(one, thing, lines) {
    const { form, permits } = state(), first = firstOf(one), busy = Boolean(form?.saving), others = lines[0].on && lines.slice(1).some((line) => line.on), mine = quietly(one)?.thing === thing.id ? form : null, wide = thing.id === "mcp" && permits.apps.some((app) => ["plane", "anuncios", "crm", "tableros"].includes(app.id));
    return permitSwitches({
      lines, busy,
      asks: line => needsClients(thing, line),
      label: line => actionName(one, thing, line.action),
      flip: line => flip(one, thing, line, lines),
      hint: line => html`
        ${wide && line.action === "editar" ? html`<small>${O.alsoChanges}</small>` : nothing}
        ${line.invalid ? html`<small data-late>${A.permits.invalid}</small>` : line.on && thing.byClient ? html`<small>${line.value === "*" ? O.within : html`${O.some} ${named(line.value)}`} <button type="button" class="adp-text" ?disabled=${busy} @click=${() => admin.pick(thing.id, { target: one, give: false, actions: [line.action] })}>${O.choose}</button></small>` : nothing}`,
      footer: html`${mine ? trouble(mine) : nothing}<p>${one.mine ? O.onlyYou : O.only(first)}${others ? ` ${O.takesRest(actionName(one, thing, lines[0].action))}` : ""}</p>`,
    });
  }
  /** Whether their list has nobody, whoever looks sees all of it or not; while it is not known, no. */
  const empty = (one) => clientsOf(one)?.value.length === 0;
  function opens(one, thing) {
    const lines = linesOf(one, thing), open = lines.some((line) => line.on), agent = thing.id === "mcp", first = firstOf(one), may = !admin.locked(one) && (admin.may(one).permit || one.status === "out"), here = adjusting?.id === one.id && adjusting.thing === thing.id;
    const title = agent ? (one.mine ? O.yourAgent : O.agent) : thing.label, usual = lines.filter((line) => line.on && some(line.role)), apart = lines.filter((line) => line.invalid || line.on !== some(line.role)), list = listOf(state().permits, one), part = usual.find((line) => line.value !== "*" && (!line.same || !same(line.value, list)));
    const gone = thing.tool && thing.state !== "published" ? A.permits.gone[thing.state] ?? A.permits.gone.unpublished : "";
    return html`<li data-key=${thing.id} ?data-open=${here}>${agent ? agentMark(one) : mark(thing.id, title)}<span><b>${title}</b>
        ${!open ? html`<small>${agent ? O.noAgent : one.mine ? O.noOwn : O.no}</small>` : agent ? html`<small>${one.mine ? O.readsYou : O.reads(first)}</small>` : usual.length ? html`<small>${sentence(usual.map((line) => actionName(one, thing, line.action)))}</small>` : nothing}
        ${part ? html`<small>${O.some} ${named(part.value)}</small>` : nothing}
        ${(open ? apart : apart.slice(0, 1)).map((line) => { const what = actionName(one, thing, line.action), since1 = since(one, thing, line.action, line.on); return html`${open ? html`<em>${line.on ? (usual.length ? O.also(what) : what) : O.not(what)}</em>` : nothing}${line.on && line.value !== "*" ? html`<small>${O.some} ${named(line.value)}</small>` : nothing}${line.invalid ? html`<small>${unread(one, thing, line.action)}</small>` : since1 ? html`<small>${since1}</small>` : nothing}`; })}
        ${gone ? html`<small>${gone}</small>` : open && thing.byClient && !agent && empty(one) ? html`<small>${O.empty}</small>` : nothing}</span>
      <i><span>${whyOf(one, lines)}</span>${may && !gone ? html`<button type="button" class="adp-text" aria-expanded=${String(here)} aria-label="${here ? O.close : O.change}: ${title}" @click=${() => { adjusting = here ? null : { id: one.id, thing: thing.id }; redraw(); }}>${here ? O.close : O.change}</button>` : nothing}</i>
      ${here ? switches(one, thing, lines) : nothing}</li>`;
  }
  /** What is stored and cannot be read gives nothing: it is said, and taken away, so that they have what their role gives. */
  const unread = (one, thing, action) => html`<span data-late>${A.permits.invalid}</span>${admin.locked(one) ? nothing : html` <button type="button" class="adp-text" aria-label="${A.permits.take}: ${thing.label}, ${verb(thing, action)}" @click=${() => clean(one, thing, action)}>${A.permits.take}</button>`}`;
  function clean(one, thing, action) {
    const { permits } = state(), { role } = valueOf(permits, one, thing, action);
    admin.ask("permit", { target: one, thing: thing.id, actions: [action], taking: true, changes: [permitChange(permits, one, thing, action, null)], title: A.forms.take.title(thing.label, name(one)), text: some(role) ? A.forms.take.role(roleName(one.role), verb(thing, action)) : A.permits.takeIdle });
  }
  const sentence = (verbs) => { const text = P.list(verbs.map(P.small)); return text.charAt(0).toUpperCase() + text.slice(1); };
  function canOpen(one) {
    const { permits, stale } = state(), agent = (thing) => thing.id === "mcp", things = [...permits.apps.filter((app) => app.id !== LIST && admits(app, one)), ...permits.tools.filter((tool) => tool.state === "published" || linesOf(one, tool).some((line) => line.own !== undefined))].sort((a, b) => agent(a) - agent(b));
    const has = (thing) => linesOf(one, thing).some((line) => line.on || line.invalid || (line.own !== undefined && some(line.role))), open = things.filter(has), rest = things.filter((thing) => !has(thing)), { idle, taken } = reasons(permits, one), broken = taken.filter((line) => line.invalid && (line.thing.id === LIST || !things.includes(line.thing))), left = permits.apps.filter((app) => !admits(app, one)).map((app) => app.label);
    return html`${broken.map((line) => html`<p class="adp-small"><b>${line.thing.label}.</b> ${unread(one, line.thing, line.action)}</p>`)}${stale ? nothing : html`<ul class="adp-opens">${repeat(open, ({ id }) => id, (thing) => opens(one, thing))}</ul>`}
      ${rest.length || left.length || idle.length ? html`<details class="adp-rest" ?open=${adjusting?.id === one.id && rest.some(({ id }) => id === adjusting.thing)}><summary>${(one.mine ? O.restYours : O.rest)(rest.length + left.length)}</summary><ul class="adp-opens">${repeat(rest, ({ id }) => id, (thing) => opens(one, thing))}</ul>
        ${idle.map((line) => html`<p class="adp-small">${line.thing.label}: ${O.idle}. ${admin.locked(one) ? nothing : html`<button type="button" class="adp-text" @click=${() => clean(one, line.thing, line.action)}>${O.idleTake}</button>`}</p>`)}
        ${left.length ? html`<p class="adp-small">${(one.role ? A.permits.notFor : A.permits.noRoleYet)(left)}</p>` : nothing}</details>` : nothing}`;
  }

  // ── The last that has changed ──
  /** Several things done at once to the same application are one change, told once. */
  function changesOf(one) {
    const { permits, clients } = state(), all = [], who = (entry) => whoDid(entry), role = valueOf(permits, { ...one, id: "" }, thingOf(permits, LIST) ?? { id: "", actions: [], tool: false }, "leer").value;
    for (const entry of history(one) ?? []) {
      const last = all.at(-1);
      if (entry.kind === "permiso" && last?.entry.kind === "permiso" && last.entry.app === entry.app && last.entry.actor?.id === entry.actor?.id && Math.abs(last.entry.at - entry.at) < 1000) last.also.push(entry); else all.push({ entry, also: [entry] });
      if (all.length > CHANGES) break;
    }
    return all.slice(0, CHANGES).map(({ entry, also }) => ({ entry, text: tell(entry, also) }));
    function tell(entry, also) {
      const by = who(entry);
      if (entry.kind === "rol") return P.did.role(by, roleName(entry.after));
      if (entry.kind === "membresia") return P.did.type[entry.after]?.(by) ?? P.did.other(by);
      if (entry.kind !== "permiso") return personAction(entry, by, firstOf(one), P.did.other);
      if (entry.app === LIST) {
        const at = entry.at, set = (value) => { const given = value ?? role; return clients.filter(({ id, since }) => (given === "*" ? !since || since <= at : given.some((each) => (permits.owners.get(each) ?? each) === id))); }, was = set(entry.before), now = set(entry.after), lost = was.filter((each) => !now.includes(each)), got = now.filter((each) => !was.includes(each));
        return lost.length && !got.length ? P.did.took(by, P.did.clients(lost.map((each) => each.name))) : got.length && !lost.length ? P.did.gave(by, P.did.clients(got.map((each) => each.name))) : P.did.list(by);
      }
      const thing = thingOf(permits, entry.app);
      if (!thing || also.some(({ operation }) => !thing.names[operation] && !A.permits.actions[operation])) return P.did.permissions(by);
      const acts = P.did.acts(also.map((each) => verb(thing, each.operation)).reverse(), thing.label), on = (value) => value === true || value === "*" || (Array.isArray(value) && value.length > 0);
      return also.every((each) => each.after == null) ? P.did.asRole(by, acts) : also.every((each) => on(each.after) && !on(each.before)) ? P.did.gave(by, acts) : also.every((each) => !on(each.after)) ? P.did.took(by, acts) : P.did.changed(by, acts);
    }
  }
  function lately(one) {
    const rows = history(one);
    if (rows === undefined) return nothing;
    const all = rows ? changesOf(one) : [];
    return rows && !all.length ? nothing : html`<section class="adp-lately"><h3>${O.last}</h3>${rows ? html`<ul>${all.map(({ entry, text }) => html`<li><time datetime=${new Date(entry.at).toISOString()}>${shortDay(new Intl.DateTimeFormat("sv-SE").format(new Date(entry.at)))}</time><span>${text}</span>${personOf(entry.actor?.id) ? portrait(personOf(entry.actor.id), "m") : nothing}</li>`)}</ul>` : html`<p class="adp-small">${O.lastDown}</p>`}</section>`;
  }
  // ── Their account ──
  function account(one) {
    const { has, config, access: levels } = state(), apart = one.guest || one.unknown || one.waiting, role = one.role;
    const factor = one.required ? A.factor.on : admins().includes(role) || config?.settings?.find((setting) => setting.key === "mfa.roles")?.value.includes(role) || one.owner ? A.factor.role : A.factor.off;
    const plane = has.plane === "down" ? A.planeDown : one.plane === undefined || has.plane !== "ready" ? null : one.plane === null ? A.planeNone : one.plane.active ? A.planeRole[one.plane.role] ?? A.planeRole.unknown : A.planeOff;
    const labels = new Map((data.catalogue ?? []).flatMap((group) => group.items.map((item) => [item.id, item.label]))), pages = apart || !role ? [] : (levels?.sections ?? []).filter((section) => section.editable).map((section) => [labels.get(section.id) ?? section.label, levelOf(levels, role, section.id)]).filter(([, level]) => level !== "none").map(([label, level]) => (level === "partial" ? `${label} (${A.levels.partial.toLowerCase()})` : label));
    const all = [[A.facts.role, apart ? null : html`${roleName(role)}${one.proposed && one.proposed !== role ? html`<small>${A.proposed(roleName(one.proposed))}</small>` : nothing}`], [A.facts.status, ["invited", "failed"].includes(one.status) ? null : access(one)], [A.facts.mail, one.invite && one.invite.state !== "cancelled" ? one.invite.email : null],
      [A.facts.factor, apart || one.status === "out" ? null : factor], [A.facts.plane, ["invited", "failed"].includes(one.status) ? null : plane], [A.facts.whatsapp, one.whatsapp ? A.whatsapp[one.whatsapp.state](one.whatsapp.last_four) : null], [A.permits.pages, pages.length ? P.list(pages) : null], [null, one.adopted ? A.adopted[one.adopted.state] : null]];
    return html`<section class="adp-account"><h3>${one.mine ? O.yourAccount : O.account}</h3>${facts(all)}</section>`;
  }

  // ── The page of each one ──
  function person(one) {
    const { roles, has } = state(), first = firstOf(one), list = clientsOf(one), wants = admin.asks(one), form = quietly(one), inside = d.projects(one).filter((row) => row.name && row.checked && !row.failed), you = one.mine, invited = ["invited", "failed"].includes(one.status);
    // Keep every grant in the tiles and the editor. Only the summary counts the office separately, as in Mi perfil.
    const { list: visible, offices } = directoryOf({ items: list?.sees }), { list: missing, offices: excluded } = directoryOf({ items: list?.lacks });
    const n = missing.length, count = visible.length, few = count > 0 && count < n;
    const title = one.guest && !invited ? S.guest(first) : one.waiting || invited ? S.waiting(first) : wants === "role" ? S.noRole(first) : inside.length ? S.plane(first, inside[0].name) : !n && !count ? name(one)
      : !n ? (you ? S.youAll(count) : S.all(first, count)) : !count ? (you ? S.youNone : S.none(first)) : few ? (you ? S.youFew(count, visible[0].name) : S.few(first, count, visible[0].name)) : n === 1 ? (you ? S.youLack(missing[0].name) : S.lacks(first, missing[0].name)) : you ? S.youMany(n) : S.many(first, n);
    const apart = has.plane === "ready" && !one.guest && !invited && !one.waiting && !one.unsure ? (one.plane === null ? A.planeApart.none : one.plane?.active === false ? A.planeApart.off : "") : "";
    const rest = !invited && n && count, office = offices[0]?.name;
    const about = [one.guest ? S.guestAbout : one.role && !one.waiting ? dot(roles.find(({ id }) => id === one.role)?.label ?? one.role) : "",
      rest ? (few ? S.missing(n, you) : S.rest(count, you, office)) : dot(access(one) ?? ""),
      !invited && (few || !rest) && office && S.office(office, you), !invited && excluded.length && dot(you ? S.youLack(excluded[0].name) : S.lacks(first, excluded[0].name)),
      apart && dot(apart), one.proposed && one.proposed !== one.role && dot(A.proposed(roleName(one.proposed)))].filter(Boolean).join(" ");
    return html`${hero(one, { title, about, acts: acts(one) })}${onlyOwner(one)}${older(one)}${form && !form.client && form.action !== "permit" ? trouble(form) : nothing}${itsClients(one, list)}`;
  }
  function side(one) {
    if (one.guest || one.waiting) return html`${account(one)}${lately(one)}`;
    const there = one.status === "out" ? [] : (d.data()?.programs ?? []).filter((app) => app.kind === "link").map((app) => ({ id: app.id, label: d.label(app) }));
    return html`<h3 class="adp-h2">${one.mine ? O.yours : O.title}</h3>${canOpen(one)}
      ${there.length ? html`<div class="adp-note"><h3>${one.mine ? O.thereYours : O.there}</h3><p class="adp-there">${there.slice(0, 4).map((app) => mark(app.id, app.label))}<span>${O.decided(there.map((app) => app.label))}</span></p></div>` : nothing}
      ${lately(one)}${account(one)}`;
  }
  /** What somebody without access would have again: it can be changed before letting them in. */
  const later = (one) => html`${one.guest ? nothing : html`<details class="adp-rest"><summary>${O.later}</summary>${canOpen(one)}${admin.may(one).permit && state().has.clients === "ready" ? html`<p class="adp-small"><button type="button" class="adp-text" @click=${() => admin.pick(LIST, { target: one, give: false, actions: ["leer"] })}>${P.clients.change}</button></p>` : nothing}</details>`}
    ${lately(one)}${account(one)}${acts(one) === nothing ? nothing : html`<div class="adp-do">${acts(one)}</div>`}`;
  const agent = (one) => html`${hero(one, { title: one.name, about: one.paused ? A.kinds.paused : A.kinds.agent, acts: button({ label: A.permits.give, variant: "primary", click: () => admin.pick(null, { target: one, give: true }) }) })}${agentPermits(one)}`;

  // ── Whoever has come in and nobody has said who they are ──
  /** What a role would open: the clients of its list, and the applications that let it do something. */
  function gives(id) {
    const { permits, clients } = state(), role = { kind: "role", id }, list = listOf(permits, role), names = new Set(seen(reasons(permits, role)));
    return { clients: clients.filter((each) => list === "*" || list.some((one) => (permits.owners.get(one) ?? one) === each.id)), apps: permits.apps.filter((app) => ![LIST, "mcp"].includes(app.id) && names.has(app.label)) };
  }
  /** Two orders, one after the other: that they are of the team, and their role. The second goes only when the first was done. */
  async function decide(one, type, role) {
    if (deciding || state().form?.saving) return;
    deciding = { id: one.id, type };
    admin.ask("type", { person: one, type, quiet: true });
    await admin.save();
    const { form, done, people } = state(), now = people.find(({ id }) => id === one.id);
    if (type === "team" && role && !form && !done?.failed && now?.type === "team" && now.role !== role) { admin.ask("role", { person: now, role, quiet: true }); await admin.save(); }
    deciding = null;
    redraw();
    settle();
  }
  function which(one) {
    const { roles, form } = state(), may = admin.may(one).type && one.unknown, choices = admin.givable().filter((role) => !admins().includes(role.id)), picked = chosen?.id === one.id ? chosen.role : choices.length === 1 ? choices[0].id : "", what = picked ? gives(picked) : null, going = deciding?.id === one.id, own = quietly(one);
    const signs = ({ clients, apps }) => html`<span class="adp-signs" aria-hidden="true">${clients.map((each) => client(each, "m"))}${apps.map((app) => mark(app.id, app.label))}</span>`, all = what ?? { clients: state().clients, apps: [] };
    return html`${hero(one, { title: W.title(name(one)), about: [one.seenAt && W.came(when(one.seenAt)), may || going ? W.nothing : W.nothingOther].filter(Boolean).join(" ") })}
      ${onlyOwner(one)}${older(one)}${own ? trouble(own, () => decide(one, own.type, picked)) : nothing}
      ${!may && !going ? nothing : html`<div class="adp-two">
        <div class="adp-choice" ?data-on=${going && deciding.type === "team"}>${choices.length > 1 ? html`<label><span>${W.pick}</span><span class="ok-select"><select ?disabled=${going} @change=${(event) => { chosen = { id: one.id, role: event.target.value }; redraw(); }}><option value="" disabled .selected=${!picked}>${A.forms.invite.pick}</option>${choices.map((role) => html`<option value=${role.id} .selected=${role.id === picked}>${role.label}</option>`)}</select></span></label>` : nothing}
          <button type="button" ?disabled=${going || (choices.length > 1 && !picked)} @click=${() => decide(one, "team", picked)}><b>${W.team}</b><span>${going && deciding.type === "team" ? W.saving : what ? W.with(roles.find(({ id }) => id === picked)?.label ?? picked, directoryOf({ items: what.clients }), what.apps.length) : W.noRole}</span>${what ? signs(what) : nothing}</button></div>
        <div class="adp-choice is-out" ?data-on=${going && deciding.type === "client"}><button type="button" ?disabled=${going} @click=${() => decide(one, "client")}><b>${W.out}</b><span>${going && deciding.type === "client" ? W.saving : W.outAbout}</span>${signs(all)}</button></div></div>`}`;
  }
  return { person, side, which, agent, older, later, deciding: (one) => deciding?.id === one.id, quietly };
}
