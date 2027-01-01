// OikSys frame v1 · «Personas»: everybody, with first whoever waits for something, and beside the list the one that is open. A person is
// drawn in admin-person.js and somebody who does not come in any more in admin-gone.js; what both share is made here, once.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { unsafeHTML } from "./lib/directives/unsafe-html.js";
import T from "./es-work.js";
import A from "./es-admin.js";
import P from "./es-admin-people.js";
import { GROUPS, LIST, groupOf, isUuid, reasons, thingOf, valueOf } from "./admin-model.js";
import { agentFace, face } from "./faces.js";
import { goneView } from "./admin-gone.js";
import { personView } from "./admin-person.js";
import { actorOf } from "./admin-record.js";
import { directoryOf } from "./profile-rows.js";
import { problemWords } from "./admin-more.js";
import { wayOut } from "./work-actions.js";
import { button, empty, icon, isNarrow, problemLine, programIcon } from "./work-controls.js";
import { agoMoment } from "./work-dates.js";

const SIGNS = { plane: "plane", "plane-tasks": "plane", correo: "mail", mail: "mail", vault: "vault", context: "guides" };
const plainText = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function peopleView({ admin, data, name, roleName, clientName, listLabel, leads, onlyOwner, exits, lacks, planeSilent, admins, permits, verb, looks, read, redraw }) {
  const state = admin.state, d = exits.people, items = (data.catalogue ?? []).flatMap((group) => group.items), records = new Map();
  let only = "all", mail = "", chosen = null, invited = null;

  // ── What the parts share ──
  const personOf = (id) => state().people.find((one) => one.id === id) ?? null, firstWord = (text) => text.split(/\s+/)[0];
  /** How somebody is called in a sentence: by their first name, or by all of it when there are two. */
  const firstOf = (one) => { const first = firstWord(name(one)); return state().people.some((other) => other.id !== one.id && firstWord(name(other)) === first) ? name(one) : first; };
  const portrait = (one, size = "m") => face(looks.person({ id: one.id, name: one.name }), size);
  const agentMark = (one, withFace = true) => html`<span class="adp-agent" ?data-bare=${!withFace}>${agentFace(withFace ? looks.person({ id: one.id, name: one.name }) : null, "l")}</span>`;
  /** The drawing of an application, or the initial of one that has none. */
  function mark(id, label) {
    const sign = state().sections?.find((one) => one.id === id)?.icon ?? items.find((one) => one.id === id)?.icon ?? SIGNS[id] ?? (state().permits?.tools.some((tool) => tool.id === id) ? "tool" : null);
    return html`<span class="adp-mark" aria-hidden="true">${programIcon(sign, label)}</span>`;
  }
  const brand = document.querySelector(".ok-brand-mark")?.outerHTML ?? "", oiksys = () => html`<span class="adp-oiksys" aria-hidden="true">${unsafeHTML(brand)}</span>`;
  const when = (ms) => agoMoment(new Date(ms).toISOString()), day = (ms) => when(ms).replace(/ a las .*$/, "");
  /** What went wrong and what to do next: again, or look. Nothing is sent twice by itself. */
  function trouble(form, again = admin.save) {
    if (!form?.problem) return nothing;
    const { problem } = form, text = problem.kind === "missing" ? A.need[problem.field] : problemWords(problem), way = problem.kind === "login" ? "retry" : wayOut(problem);
    return problemLine(text, way ? html`<button type="button" @click=${() => (way === "retry" ? again() : admin.check())}>${way === "retry" ? T.retry : A.check}</button>` : problem.kind === "secondFactor" ? html`<a href="/auth/oidc/login?reauth=1">${A.enterAgain}</a>` : nothing);
  }
  /** What the record says of one person: `undefined`, still being read; `null`, it could not be. It is asked again when something of them changes. */
  function history(one) {
    if (!isUuid(one.id)) return [];
    const key = [state().permits.version, one.role, one.status, one.type, one.required].join(), had = records.get(one.id);
    if (had?.key !== key) {
      const now = { key, rows: had?.rows };
      records.set(one.id, now);
      read("/api/admin/audit?limit=200&about=" + encodeURIComponent(one.id)).then((body) => (Array.isArray(body?.entries) ? body.entries.filter((entry) => Number.isInteger(entry?.at)) : null), () => null)
        .then((rows) => { if (records.get(one.id) === now) { now.rows = rows; redraw(); } });
    }
    return records.get(one.id).rows;
  }
  const whoDid = entry => actorOf(entry, (actor, fallback) => actor ? firstWord(personOf(actor.id)?.name || actor.display_name || A.record.someone) : fallback);
  /** Whoever loses the button they had pressed finds the focus on the same thing, or on the title of what there is now. */
  async function settle(doing, key) {
    await doing;
    await new Promise((done) => requestAnimationFrame(done));
    // The frame leaves in its main part whoever loses what they were on: that is lost too.
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.id !== "ok-main") return;
    const same = key && document.querySelector(`.adp-open [data-key="${CSS.escape(key)}"]`);
    ((same?.matches("button") ? same : same?.querySelector("button:not(:disabled), a[href]")) ?? document.querySelector("#ok-admin-title"))?.focus();
  }
  const open = (one) => admin.go({ view: "people", open: one.id });
  const parts = {}, kit = { admin, data, exits, looks, name, roleName, clientName, verb, firstOf, portrait, mark, oiksys, agentMark, when, day, personOf, trouble, history, whoDid, onlyOwner, admins, permits, settle, redraw, open, waiting, parts };
  const person = personView(kit), gone = goneView({ ...kit, older: person.older });
  parts.later = person.later;

  // ── The list ──
  /** What this person waits for from whoever looks, in a few words, or nothing. */
  function waits(one) {
    if (one.kind !== "person" || admin.locked(one)) return "";
    if (one.status === "out") { const left = d.left(one); if (left.length) return P.waits.out(left.map(d.label)); }
    const asked = admin.asks(one);
    if (asked) return P.waits[asked];
    const [row] = d.projects(one);
    return !row ? "" : !row.name ? P.waits.hidden : row.failed || !row.checked ? P.waits.maybe(row.name) : P.waits.plane(row.name);
  }
  const all = () => [...state().people, ...admin.agents()], groupIn = (one) => (waits(one) ? "asks" : groupOf(one, state().permits, false));
  /** Whoever waits: first who has left and may still come in somewhere, and then in the order of the list. */
  const inOrder = (rows) => [...rows].sort((a, b) => (b.status === "out") - (a.status === "out"));
  function waiting() { return inOrder(state().people.filter(waits)); }
  /** What Plane says that is not as it should be. While it has not answered there is nothing to say. */
  const planeApart = (one) => (one.plane === undefined || one.unsure || state().has.plane !== "ready" ? "" : one.plane === null ? A.planeApart.none : one.plane.active ? "" : A.planeApart.off);
  function apart(one) {
    const { permits: now, clients, has } = state(), thing = thingOf(now, LIST), why = reasons(now, one), out = [];
    const more = why.given.filter((line) => line.thing.id !== LIST && !(line.role === "*" || line.role.length)), fewer = why.taken.filter((line) => line.thing.id !== LIST);
    if (more.length) out.push(more.length === 1 ? P.line.can(P.line.in(verb(more[0].thing, more[0].action), more[0].thing.label)) : P.line.canMany(more.length));
    if (fewer.length) { const names = [...new Set(fewer.map((line) => line.thing.label))]; out.push(names.length === 1 ? P.line.without(P.line.in(verb(fewer[0].thing, fewer[0].action), names[0])) : P.line.less(names.length)); }
    if (thing && has.clients === "ready") {
      const { value } = valueOf(now, one, thing, "leer"), own = value === "*" ? value : value.map((id) => now.owners.get(id) ?? id);
      const { list: lost, offices } = directoryOf({ items: own === "*" ? [] : clients.filter(({ id }) => !own.includes(id)) });
      if (lost.length) out.push(lost.length === 1 ? P.line.without(lost[0].name) : P.line.withoutMany(lost.length));
      for (const office of offices) out.push(P.line.without(office.name));
    }
    return out;
  }
  function lineOf(one) {
    if (one.kind === "agent") return one.paused ? A.kinds.paused : A.kinds.agent;
    if (one.status === "out") return P.line.out;
    if (["invited", "failed"].includes(one.status)) { const sent = one.invite?.state === "sent" && (one.invite.sent_at ?? one.invite.updated); return sent ? P.line.sent(when(Number(sent))) : A.status[one.invite?.state === "prepared" ? "prepared" : one.status]; }
    if (one.guest) return P.line.guest;
    if (one.unknown) return A.kinds.unknown;
    if (one.waiting) return A.status[one.status];
    return [roleName(one.role), ...apart(one), P.small(planeApart(one)), one.unsure && P.line.unsure].filter(Boolean).join(", ").replace(/, y /, " y ");
  }
  const isOpen = (one) => one.id === (state().open ?? chosen);
  function row(one) {
    const wants = waits(one), size = wants ? "wait" : "row";
    return html`<li class="ok-client adm-row adp-row" data-key=${one.id} ?data-waits=${Boolean(wants)} ?data-open=${isOpen(one)}>
      <a class="ok-row-main" href=${admin.href(one.id)} aria-current=${isOpen(one) ? "true" : nothing} @click=${(event) => { if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.button)) { event.preventDefault(); open(one); } }}>${one.kind === "agent" ? agentMark(one, false) : portrait(one, size)}<span><b>${name(one)}${one.mine ? html` <span class="adp-you">${P.you}</span>` : nothing}</b><small>${wants || lineOf(one)}</small></span></a>
      ${one.kind === "person" && one.status === "invited" && admin.may(one).cancel ? button({ label: P.cancel, about: P.ofInvite(name(one)), click: () => admin.ask("cancelInvite", { person: one }) }) : nothing}</li>`;
  }
  /** Under the list, so that nothing moves when Plane answers: who is there and not here. With more that does not answer, all of it is said above, once. */
  function inPlane() {
    const { inPlane: rows, filter } = state();
    if (planeSilent()) return admin.lacks().down.length ? nothing : html`<p class="ok-problem is-list" role="status"><span>${A.planeUnread}</span> <button type="button" @click=${admin.start}>${T.retry}</button></p>`;
    return rows.length && !filter && only !== "team" ? html`<p class="ok-list-note">${A.inPlane(rows.map(name))}</p>` : nothing;
  }
  /** Who has a client in an application that is not in their list. It may be on purpose, so it waits folded. */
  function outside() {
    const rows = state().filter || only !== "all" ? [] : admin.outside(), roles = rows.filter(({ one }) => one.kind === "role").length;
    return !rows.length ? nothing : html`<details class="ok-more-of adm-outside"><summary>${P.outside(roles, rows.length - roles)}</summary><p>${A.limit.given(listLabel())}</p>
      <ul class="ok-todos">${rows.map(({ one, clients, apps }) => html`<li><span><b>${one.kind === "role" ? leads(one, "roles", `${A.kinds.role} ${one.label}`) : leads(one, "people")}</b><small><span>${A.limit.where(clients.map((id) => (id === "*" ? A.limit.every : clientName(id))), apps)}</span></small></span></li>`)}</ul></details>`;
  }
  /** By the mail starts whoever invites: the name and the role are asked next, with what each role opens. */
  function invite() {
    const { has, done } = state();
    // Once it has gone, its place is ready for another one.
    if (done?.action === "invite" && !done.failed && done.form !== invited) { invited = done.form; mail = ""; }
    if (!["ready", "secondFactor"].includes(has.invites)) return nothing;
    return html`<form class="adp-put" novalidate @submit=${(event) => { event.preventDefault(); admin.ask("invite", { name: "", email: mail.trim(), role: "" }); }}><label><span class="ok-sr">${P.mail}</span><input type="email" inputmode="email" autocapitalize="none" autocomplete="off" spellcheck="false" maxlength="254" placeholder=${P.mail} .value=${mail} @input=${(event) => { mail = event.target.value; }}></label>${button({ label: P.invite, type: "submit", variant: "primary" })}</form>`;
  }
  const TEAM = new Set(["team", "invited", "agents"]);
  /** Of the team is whoever has a place in it, also while they have not come in; the rest is out of it. */
  const inPart = (one) => { if (only === "all") return true; const team = one.kind === "agent" || (!one.guest && !one.unknown && TEAM.has(groupOf(one, state().permits, false))); return (only === "team") === team; };
  /** Whoever is opened from another page may be far down in the list: it goes to them once, and then it stays where whoever reads puts it. */
  let placed = null;
  function inSight(id) {
    // Among whom they are is part of it: what they wait for arrives after the list, and takes them to its beginning.
    const one = id && admin.one(id), now = one && `${id} ${groupIn(one)}`;
    if (!one || now === placed) return;
    requestAnimationFrame(() => {
      const row = document.querySelector(`.adp-all [data-key="${CSS.escape(id)}"]`), box = row?.closest(".adp-all");
      if (!row) return;
      placed = now;
      // With the first of a group, also the title of the group.
      const top = (row.previousElementSibling ? row : row.parentElement.previousElementSibling ?? row).getBoundingClientRect().top, at = row.getBoundingClientRect(), within = box.getBoundingClientRect();
      if (box.scrollHeight > box.clientHeight) box.scrollTop += Math.min(0, top - within.top) || Math.max(0, at.bottom - within.bottom);
    });
  }
  function people() {
    const { filter, people: rows } = state(), words = plainText(filter).split(/\s+/).filter(Boolean), groups = new Map();
    for (const one of all()) if (inPart(one)) { const text = plainText(`${name(one)} ${lineOf(one)} ${waits(one)}`); if (words.every((word) => text.includes(word))) { const id = groupIn(one); groups.set(id, [...(groups.get(id) ?? []), one]); } }
    inSight(state().open ?? chosen);
    const now = admin.one(state().open ?? chosen), said = now?.kind === "person" && (now.status === "out" || d.projects(now).length > 0), example = [rows[0] && firstWord(name(rows[0])), P.only.team.toLowerCase(), ...(d.data()?.programs ?? []).filter((app) => app.kind !== "integrated").slice(0, 1).map(d.label)].filter(Boolean);
    return html`<div class="adp-head"><h1 class="adp-h2">${P.title}</h1><div class="adp-only" role="group" aria-label=${P.which}>${Object.entries(P.only).map(([id, label]) => html`<button type="button" data-only=${id} aria-pressed=${String(only === id)} @click=${() => { only = only === id ? "all" : id; redraw(); }}>${label}</button>`)}</div></div>
      <label class="adp-find">${icon("search")}<span class="ok-sr">${P.find}</span><input type="search" .value=${filter} maxlength="80" placeholder=${P.example(example)} autocomplete="off" spellcheck="false" @input=${(event) => admin.filter(event.target.value)}></label>
      <div class="adp-all">${lacks()}${said ? nothing : d.problem()}
        ${groups.size ? nothing : filter || only !== "all" ? html`<p class="ok-list-note" role="status">${P.none}</p>` : empty(A.nobody)}
        ${repeat(GROUPS.filter((id) => groups.has(id)), (id) => id, (id) => html`<h2 class="adp-group">${typeof P.groups[id] === "function" ? P.groups[id](groups.get(id).length) : P.groups[id]}</h2><ul class="ok-rows">${repeat(id === "asks" ? inOrder(groups.get(id)) : groups.get(id), (one) => one.id, row)}</ul>`)}
        ${inPlane()}${outside()}</div>${invite()}`;
  }

  // ── The open one ──
  const page = (main, side = nothing) => html`<article class="ok-panel is-admin adp-open" aria-labelledby="ok-admin-title" ?data-alone=${side === nothing}>${main}</article>${side === nothing ? nothing : html`<aside class="adp-side">${side}</aside>`}`;
  function detail(one) {
    if (one.kind === "agent") return page(person.agent(one));
    if (person.quietly(one)?.action === "off") return page(gone.leaves(one));
    if (one.status === "out") return page(gone.gone(one), gone.side(one));
    if (one.unknown || person.deciding(one)) return page(person.which(one));
    // Of somebody from outside there is nothing to open or to close: what is known of them goes under it.
    return one.guest || one.waiting ? page(html`${person.person(one)}<div class="adp-below">${person.side(one)}</div>`) : page(person.person(one), person.side(one));
  }
  /** Only a computer opens somebody by default. A phone starts with the list, including whoever waits. */
  function defaultOpen() {
    const { open: opened, people: rows } = state();
    if (opened || isNarrow()) { chosen = null; return null; }
    if (chosen && rows.some((one) => one.id === chosen)) return chosen;
    // Who waits is not known until the departures have been read, and nobody is changed for another before the eyes of whoever reads.
    if (d.data() === undefined) return null;
    const [first] = waiting();
    return (chosen = (first ?? rows.find((one) => groupOf(one, state().permits, false) === "team"))?.id ?? null);
  }
  return { list: people, detail, defaultOpen };
}
