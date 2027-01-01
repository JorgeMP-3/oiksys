// The office and the first request for clients, shared by Inicio and Clientes.
import { html, nothing } from "./lib/lit-html.js";
import { face, logo, agentFace } from "./faces.js";
import { button, icon, linkButton, problemLine } from "./work-controls.js";
import { clientPageOf } from "./client-id.js";
import { API as PROBLEMS, LIMITS } from "./problems-model.js";
import PAGES from "./pages.js";
import T from "./es-work.js";
import L from "./es-clients-list.js";
import F from "./es-first-day.js";
import E from "./es.js";

const t = T.clients, first = (name) => name?.trim().split(/\s+/)[0] || L.someone;
const requestKey = "clients:access";

export async function sendClientRequest(send, drafts, body) {
  const answer = await send(PROBLEMS, body);
  // A second tab may have edited the same request. The first message already reached its destination.
  const ok = [200, 201].includes(answer.status) || (answer.status === 409 && answer.body?.error?.code === "already_sent");
  if (ok) drafts.set(requestKey, null);
  return { ok };
}

export function officeStrip(one, texts, { people, me, day, mark = text => text, answer, retry }) {
  const [main, ...more] = texts, link = (text) => clientPageOf(one.id, PAGES.clients, text);
  return html`<section class="ok-directory-office" aria-label=${L.office}>
    <a href=${link()} class="ok-directory-office-title">${logo(one)}<span><b>${one.name}</b><small>${one.line || L.officeLine}</small></span></a>
    ${main ? html`<a href=${link(main)} class="ok-directory-latest">${face(people.of(main.written_by), "l")}<span>
      <b>${mark(main.title)}</b><span>${mark(main.text)}</span><small>${L.written(main.written_by?.id === me.id ? "" : first(main.written_by?.display_name), day(main.written_at))}</small></span></a>
      <ul>${more.slice(0, 3).map((item) => html`<li><a href=${link(item)}>${mark(item.title)}</a></li>`)}</ul>`
      : answer?.kind === "down" ? problemLine(t.blockDown(L.office), button({ label: T.retry, click: retry })) : answer?.kind === "ready" ? html`<a href=${link()}>${L.officeEmpty}</a>` : nothing}
    ${linkButton({ label: L.officeOpen, href: link() })}</section>`;
}

export function beforeClients({ place, data, people, pending, drafts, draw }) {
  const me = data.person;
  let request, copied = false;
  function message(name) {
    if (!request) {
      try { request = JSON.parse(drafts.get(requestKey)); } catch { /* No draft in this tab. */ }
      request ??= { id: crypto.randomUUID(), text: L.message(name) };
    }
    return request;
  }
  return function empty({ office, notices, arrival, names, home = false, agent = false, notes = nothing, repairs = [] }) {
    const name = names.length === 1 ? first(names[0]) : "", own = message(name), channel = data.can?.includes("problems");
    const company = document.querySelector(".ok-brand-company")?.textContent?.trim();
    if (!own.changed && !drafts.get(requestKey)) own.text = L.message(name);
    const sent = arrival?.before?.sent || pending.of("request")?.kind === "done", locked = sent || ["held", "sending"].includes(pending.last()?.kind);
    const inviter = arrival?.invited?.by, giver = arrival?.ask;
    const picture = (name) => giver?.id && name === giver.name && names.indexOf(name) === names.lastIndexOf(name) ? people.of(giver) : { name };
    const listed = (group) => data.catalogue?.find(({ id }) => id === group)?.items ?? [];
    // What somebody made for the team needs no client, so it goes before what every company has.
    const apps = [...listed("tools").slice(0, 2), ...listed("applications")].slice(0, 3);
    const save = (text) => { copied = false; own.changed = true; own.text = text; drafts.set(requestKey, JSON.stringify(own)); };
    return html`<div class="ok-directory-empty">
      <section><div>
        ${home && inviter ? html`<p class="ok-directory-inviter">${F.invited(inviter.name)}</p>` : nothing}
        <h2 class="ok-directory-title">${sent ? L.sent : L.empty}</h2><p>${sent ? L.sentTo(names) : L.givenBy(names)}</p>${sent || !names.length ? nothing : html`<small>${L.administers(names.length > 1, company)}</small>`}${notices}</div>
        <div class="ok-directory-paper">${names.slice(0, 2).map((name) => face(picture(name), "l"))}
          <div>${sent ? html`<b role="status">${L.sentDetail}</b>` : html`<b>${L.ask(name)}</b> <span>${channel ? L.reaches(names.length === 1) : L.manually}</span>
          <textarea aria-label=${L.text} rows="4" maxlength=${LIMITS.text} ?readOnly=${locked} .value=${own.text} @input=${(e) => save(e.target.value)}></textarea>
          <div class="ok-directory-buttons">
            ${!channel ? button({ label: copied ? L.copied : L.copy, variant: "primary", click: async () => {
              try { await navigator.clipboard.writeText(own.text); copied = true; draw(); } catch { place.querySelector(".ok-directory-paper textarea").select(); }
            } }) : button({ label: L.send(name), disabled: locked || !pending.can(), variant: "primary", click: () => {
              if (!own.text.trim()) return place.querySelector(".ok-directory-paper textarea").focus();
              save(own.text);
              pending.hold({ key: "request", title: L.requested, body: { request_id: arrival?.before ? me.id : own.id, kind: "problem", title: L.requested, text: own.text.trim(), page: home ? T.titles.home : T.titles.clients, device: null, picture: null } });
            } })}${button({ label: L.change, disabled: locked, click: () => place.querySelector(".ok-directory-paper textarea").focus() })}</div>`}
          ${pending.of("request")?.kind === "refused" ? problemLine(L.failed) : nothing}</div>
        </div></section>
      <aside><h2>${L.meanwhile}</h2>${office}
        ${home ? html`<a href=${data.guides ? PAGES.guias + "primer-dia/" : PAGES.guias + "?abrir=primer-dia"}>${icon("help")}<b>${E.firstDay.title}</b></a>` : nothing}
        ${apps.map((app) => html`<a href=${app.href}>${icon(app.icon)}<b>${app.label}</b></a>`)}
        <a href=${PAGES.perfil}>${face(me, "l")}<span><b>${me.photo ? L.profile : L.photo}</b>${me.photo ? nothing : html`<small>${L.initial}</small>`}</span></a>
        ${(home ? agent : data.guides) ? html`<a href=${PAGES.perfil + "?ver=agente"}>${agentFace(me, "l")}<span><b>${agent === "connected" ? L.connected : L.agent}</b><small>${L.agentAbout}</small></span></a>` : nothing}
        ${notes}${repairs.length ? html`<ul class="ok-rows">${repairs}</ul>` : nothing}
      </aside></div>`;
  };
}
