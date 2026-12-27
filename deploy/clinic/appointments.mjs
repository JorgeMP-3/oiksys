// The example's upstream. Nothing here is loaded by the portal's manifest reader.
import { readFile } from "node:fs/promises";
import { glyph } from "../../src/frame-person.mjs";
import { brandLockup } from "../../src/render-frame.mjs";
import { workDocument } from "../../src/render-layout.mjs";
import { esc } from "../../src/render.mjs";
import { SITE } from "../../src/installation.mjs";
import { CSP } from "../../src/serve.mjs";
import { addDays, book } from "./book.mjs";
import t from "./appointments.es.mjs";

const dateLabel = (day, options) => new Date(day + "T12:00:00Z").toLocaleDateString("es-ES", { timeZone: "Europe/Madrid", ...options });
const capital = text => text[0].toUpperCase() + text.slice(1);
const full = day => capital(dateLabel(day, { weekday: "long", day: "numeric", month: "long" }));
const short = day => dateLabel(day, { day: "numeric", month: "short" });
const validDay = date => /^20\d\d-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && addDays(date, 0) === date;
const summary = item => item ? `${short(item.date)} · ${item.time} · ${item.reason}` : t.absent;
const clock = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
const work = items => ({ schema_version: "oiksys-work.v1", items });

// The proposal «said» of the sample (public/_frame/v1/better.js): what is pressed and what has happened are not the same
// words. The door of the sample says in a header that it is on.
const says = req => (req.headers["x-better"] ?? "").split(" ").includes("said");

// With «said», an arrival is said and not only taken away: whoever attends them still reads in Inicio what they come for,
// what the family was told and that there is a note, if it is theirs to read. Nothing is left to press but to take it back.
function home({ today, items }, own) {
  return work(items.filter(item => item.date === today && (own || !item.arrived)).map(item => {
    const vet = item.vet.split(" ")[0], about = [item.species, item.age, item.reason, item.vet].join(" · ");
    return {
      id: item.id, due: today, client: item.client,
      title: item.arrived ? t.waiting(item.name, item.arrivedAt, item.preparation) : t.arrival(item.name, item.time, item.preparation),
      ...(item.arrived && { done: true }),
      ...(item.canRecord && { completion: item.arrived ? { label: t.undo, past: t.takenBack(item.name) } : { label: own ? t.mark : t.arrived, past: t.registered(item.name) }, revision: item.revision }),
      context: [item.reason, own && item.note && t.hasNote, vet].filter(Boolean).join(" · "),
      text: own ? [item.arrived && t.at(item.time), about, item.note && `${t.note}: ${item.note}`].filter(Boolean).join("\n") : about,
    };
  }));
}

// A visit of today is still to come until somebody says that the patient has arrived, as Inicio says it.
const came = (item, today) => item.date < today || Boolean(item.arrived);

function record({ items, today }, id) {
  const visits = items.filter(item => item.client.id === id);
  if (!visits.length) return { ...work([]), client_id: id };
  const last = visits.findLast(item => came(item, today));
  const next = visits.find(item => !came(item, today));
  return { ...work([
    { label: t.patient, text: visits[0].species + " · " + visits[0].age },
    { label: t.last, text: summary(last) },
    { label: t.nextVisit, text: summary(next) },
  ]), client_id: id };
}

function visit(item, selected) {
  const { client, id, date, time, reason, vet, preparation, species, age, note } = item;
  return `<li class="visit"${selected === id ? ' aria-current="true"' : ""}>
    <time datetime="${date}T${time}">${time}</time>
    <a class="visit-name" href="/next/clientes/?cliente=${encodeURIComponent(client.id)}">${esc(client.name)}</a>
    <span class="visit-why"><span>${esc(reason)}</span>${preparation ? ` <span class="ok-badge is-accent">${esc(preparation)}</span>` : ""}</span>
    <small>${esc(species)}, ${esc(age)} · ${esc(vet)}</small>
    ${note ? `<p><span>${t.note}</span> ${esc(note)}</p>` : ""}
    ${visitActions(item)}
  </li>`;
}

/** A client this person cannot see, or that does not exist: the page says the same for both, and shows nothing else. */
const unknownPatient = app => `<div class="ok-app-root consultation"><p class="patient-filter">${t.unknown} <a class="ok-link" href="${app.manifest.ruta}">${t.all}</a></p><div data-arrival-status></div></div>`;

function document(app, lockup, schedule, query, patient) {
  const { today, items } = schedule, selected = items.find(item => item.id === query.get("item"));
  const visits = patient ? items.filter(item => item.client.id === patient.id) : items;
  const next = visits.find(item => !came(item, today));
  const date = selected?.date ?? (validDay(query.get("fecha")) ? query.get("fecha") : patient && next ? next.date : today);
  const weekly = query.get("vista") === "semana", step = weekly ? 7 : 1;
  const monday = addDays(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7));
  const week = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  const on = day => visits.filter(item => item.date === day);
  const link = (day, all = weekly) => "?" + new URLSearchParams({ fecha: day, ...(all && { vista: "semana" }), ...(patient && { client: patient.id }) });
  const move = (offset, label, mark) => `<a class="ok-btn is-icon is-quiet" href="${esc(link(addDays(date, offset)))}" aria-label="${label}">${glyph(mark)}</a>`;
  const days = weekly ? week : [date];
  const heading = weekly ? `${short(monday)} – ${short(week.at(-1))}` : full(date);
  const main = !patient && query.has("client") ? unknownPatient(app) : `<div class="ok-app-root consultation">
    ${patient ? `<p class="patient-filter"><b>${esc(patient.name)}</b> <a class="ok-link" href="${app.manifest.ruta}">${t.all}</a></p>` : ""}
    <nav class="date-bar" aria-label="${t.dates}">
      ${move(-step, t.previous(weekly), "back")}<h2>${heading}</h2>${move(step, t.next(weekly), "forward")}
      ${days.includes(today) ? "" : `<a class="ok-btn" href="${esc(link(today))}">${t.today}</a>`}
    </nav>
    <nav class="date-strip" aria-label="${t.week}">${week.map(day => `<a href="${esc(link(day, false))}" aria-label="${full(day)}, ${t.count(on(day).length)}"${day === date && !weekly ? ' aria-current="date"' : ""}>
      <span>${dateLabel(day, { weekday: "short" })}</span><b>${Number(day.slice(-2))}</b><small>${on(day).length || "·"}</small></a>`).join("")}</nav>
    ${days.map(day => {
      const rows = on(day);
      return `<section class="schedule"><h3 class="ok-group">${day === today ? t.today : full(day)}${rows.length ? ` <span>${t.count(rows.length)}</span>` : ""}</h3>
        ${rows.length ? `<ol>${rows.map(item => visit(item, selected?.id)).join("")}</ol>` : `<p class="ok-quiet">${t.none}</p>`}</section>`;
    }).join("")}
    <div data-arrival-status></div>
  </div>`;
  return workDocument({ site: SITE, lockup, current: app.id, title: app.label, main,
    views: [{ id: "day", label: t.day, href: link(date, false) }, { id: "week", label: t.week, href: link(date, true) }],
    script: "/consultation.js", styles: ["/consultation.css"] });
}

function visitActions(item) {
  const own = item.says;
  if (!item.canRecord) return item.arrived ? `<div class="visit-actions"><span class="ok-badge is-good">${t.arrived}</span></div>` : "";
  const mark = own ? t.mark : t.arrived, label = item.arrived ? t.undo : mark;
  return `<div class="visit-actions">
    ${own ? `<span class="ok-badge is-good" data-arrived${item.arrived ? "" : " hidden"}>${t.arrived}</span>` : ""}
    <button class="ok-btn is-sm" type="button" aria-live="polite" data-arrival="${esc(item.id)}" data-revision="${item.revision}"
      data-recorded="${item.arrived}" data-name="${esc(item.name)}" aria-label="${label}: ${esc(item.name)}"
      data-confirmation="${esc(t.registered(item.name))}" data-label="${mark}" data-undo="${t.undo}"
      data-refresh="${t.refresh}" data-failed="${t.saveFailed}" data-changed="${t.changed}">${label}</button>
  </div>`;
}

export async function appointments(app, permissions, clients, present) {
  const mark = file => readFile(new URL("../../public/_frame/v1/brand/" + file, import.meta.url), "utf8");
  const lockup = brandLockup({ site: SITE, mark: await mark("oiksys-mark-small.svg"), wordmark: await mark("oiksys-wordmark.svg") });
  const { ruta, interfaz } = app.manifest;
  const paths = [ruta, interfaz.inicio, interfaz.cliente, app.protected];
  // The same version applies to the agenda and Inicio. Both use the demo's authenticated write adapter.
  const arrivals = new Map();
  return {
    handles: path => paths.includes(path),
    restart: () => arrivals.clear(),
    async answer({ path, url, req, res, body, json, error, visible, entries, page, user }) {
      const writing = req.method === "POST" && path === interfaz.inicio;
      if (!writing && req.method !== "GET") return error(405, "method_not_allowed");
      // Whoever is opening the page gets a page, as docs/contracts/oiksys-shell-v1.md says of «Sin acceso». Any other request, the code.
      const opening = path === ruta && (req.headers["sec-fetch-mode"] === "navigate" || /(?:^|,)\s*text\/html\s*(?:;|,|$)/i.test(req.headers.accept ?? ""));
      const refuse = () => opening ? res.writeHead(302, { location: `/_shell/sin-acceso/${app.id}/`, "cache-control": "private, no-store" }).end() : error(403, "forbidden");
      if (!entries.has(app.id)) return refuse();
      // The registry supplies the current names. The application's own grants decide which visits and notes are disclosed.
      const [scope, notes, recordable] = await permissions.snapshot(async tx => [
        await permissions.clients(user.id, app.id, "leer", tx),
        await permissions.clients(user.id, app.id, "historia", tx),
        await permissions.clients(user.id, app.id, "llegada", tx),
      ]);
      if (!scope.todos && !scope.clientes.length) return refuse();
      const patients = visible.filter(person => scope.clientes.includes(person.id));
      const id = url.searchParams.get("client"), patient = patients.find(person => person.id === id);
      const missing = (id !== null || path === interfaz.cliente) && !patient;
      if (missing && !opening) return error(404, "not_found");
      const schedule = book(clients, patients, new Set(notes.clientes));
      for (const item of schedule.items) {
        item.says = says(req);
        if (item.date !== schedule.today) continue;
        const state = arrivals.get(item.id);
        item.arrived = Boolean(state?.by);
        item.arrivedAt = state?.at;
        item.revision = state?.revision ?? 0;
        item.canRecord = recordable.clientes.includes(item.client.id) && (!item.arrived || state.by === user.id);
      }
      if (writing) {
        if (typeof body?.id !== "string" || typeof body.done !== "boolean" || !Number.isSafeInteger(body.revision))
          return error(422, "invalid_request");
        const item = schedule.items.find(one => one.id === body.id && one.date === schedule.today);
        if (!item) return error(404, "not_found");
        if (!recordable.clientes.includes(item.client.id)) return error(403, "forbidden");
        if (item.revision !== body.revision || item.arrived === body.done) return error(409, "version_conflict");
        if (!item.canRecord) return error(403, "forbidden");
        const revision = item.revision + 1;
        arrivals.set(item.id, { revision, by: body.done ? user.id : null, at: clock.format(new Date()) });
        return json(200, { revision, done: body.done });
      }
      if (path === interfaz.inicio) return json(200, home(schedule, says(req)));
      if (path === interfaz.cliente) return json(200, record(schedule, id));
      if (path === app.protected) return json(200, schedule);
      const html = document(app, lockup, schedule, url.searchParams, patient);
      return res.writeHead(missing ? 404 : 200, { "content-type": "text/html; charset=utf-8", "cache-control": "private, no-store",
        "content-security-policy": CSP }).end(present(html, page));
    },
  };
}
