// A card knows whether there is somewhere to look. Only the open page has the answer.
import { html, nothing } from "./lib/lit-html.js";
import { callsOf, dayOf, onDay } from "./client-model.js";
import { ask, button, icon } from "./work-controls.js";
import { face } from "./faces.js";
import T from "./es-client-messages.js";

const MAIL = "/api/buzon/v1/mensajes";
const link = opens => opens && typeof opens.exact === "boolean" && typeof opens.href === "string" &&
  (opens.exact ? /^https:\/\/(?:mail\.google\.com\/mail|outlook\.office(?:365)?\.com\/(?:mail|owa))\//.test(opens.href)
    : ["https://mail.ionos.es/", "https://mail.google.com/mail/"].includes(opens.href));
const valid = row => typeof row?.at === "string" && Number.isFinite(Date.parse(row.at)) && typeof row.mine === "boolean"
  && Array.isArray(row.people) && row.people.length && row.people.every(name => typeof name === "string" && name)
  && typeof row.about === "string" && typeof row.text === "string";

export function clientMessages({ read, data, draw }) {
  const zone = data.time_zone, clock = new Intl.DateTimeFormat("es", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  let page = null, dialog = null;
  async function load(current) {
    current.loading = true;
    current.failed = false;
    try {
      const body = await read(`${MAIL}?client=${encodeURIComponent(current.id)}`, { timeout: 12_000 });
      if (body?.schema_version !== "oiksys-work.v1" || body.client_id !== current.id || !Array.isArray(body.messages) || !body.messages.every(valid)) throw new Error("messages_invalid");
      current.rows = body.messages.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
      current.failed = body.incomplete === true;
    } catch (error) {
      current.hidden = [403, 404].includes(error.status);
      current.failed = !current.hidden;
      current.rows = [];
    }
    if (page !== current) return;
    current.loading = false;
    if (current.hidden) dialog?.close();
    else dialog?.draw();
    draw();
  }
  function see(id, card) {
    if (page?.id === id && page?.card === card) return;
    dialog?.close();
    page = null;
    const sources = card?.blocks?.find(block => block.id === "messages")?.sources;
    if (!id || !sources?.some(source => source.id === "mail" && source.kind === "mail" && source.endpoint === MAIL)) return;
    const names = card.contacts.filter(one => one.email).map(one => one.name);
    page = { id, card, names, call: callsOf(names), rows: [] };
    load(page);
  }

  function line({ at, mine, people, about, text, opens }, compact = false) {
    const names = T.list(people.map(page.call)), who = mine ? T.sent(names) : T.received(names);
    const when = T.date(onDay(dayOf(at, zone), dayOf(Date.now(), zone)), clock.format(new Date(at)));
    const time = html`<time datetime=${at}>${when}</time>`;
    const go = link(opens) ? opens.exact ? T.open : T.mailbox : null;
    const body = html`${face(mine ? data.person : { name: people[0] })}
      <span class="ok-message-words"><span><b>${who}</b> ${time}</span>
        <span class="ok-message-text"><bdi><b>${about}</b></bdi> ${about && text ? "·" : ""} <bdi>${text}</bdi></span></span>
      ${compact ? nothing : html`<span class="ok-message-when">${time}${go ? html`<u>${go}</u>` : nothing}${icon("mail")}</span>`}`;
    return !go || compact ? html`<span class="ok-message" ?data-mine=${mine}>${body}</span>`
      : html`<a class="ok-message" ?data-mine=${mine} href=${opens.href} title=${go} target="_blank" rel="noopener noreferrer">${body}<span class="ok-sr">${go}</span></a>`;
  }
  const retry = () => { load(page); draw(); dialog?.draw(); };
  const status = () => page.loading ? html`<span class="ok-message-status">${T.waiting}</span>`
    : page.failed ? html`<span class="ok-message-status">${T.failed} <button type="button" @click=${retry}>${T.again}</button></span>`
    : !page.rows.length ? html`<span class="ok-message-status">${T.empty(T.none(page.names.map(page.call)))}</span>` : nothing;
  const list = () => html`<div class="ok-message-list" aria-live="polite">
    ${page?.loading ? html`<span class="ok-sr">${T.waiting}</span>${Array.from({ length: 5 }, () => html`<div class="ok-message-wait" aria-hidden="true"><i></i><i></i></div>`)}`
      : page ? html`<ol>${page.rows.map(row => html`<li>${line(row)}</li>`)}</ol>${status()}` : nothing}
    </div>`;
  function show() {
    const box = ask({ title: T.title, text: T.source, body: list, closed: () => { if (dialog === box) dialog = null; } });
    dialog = box;
  }
  function view(one, phone = false) {
    if (page?.id !== one.id || page.hidden) return nothing;
    const first = page.rows[0], preview = first && !page.loading ? line(first, true) : nothing;
    if (phone) return html`<section class="ok-messages-phone" aria-label=${T.title} aria-live="polite">
      ${first && !page.loading ? html`<button type="button" aria-haspopup="dialog" @click=${show}>${preview}<span class="ok-sr">${T.more}</span></button>` : nothing}${status()}</section>`;
    return html`<section class="ok-messages" aria-label=${T.title}>
      <div class="ok-message-strip" aria-live="polite"><div>${preview}${status()}</div>
        ${first && !page.loading ? button({ label: T.more, click: show, popup: "dialog" }) : nothing}</div>
      <div class="ok-message-all"><header><h3 class="ok-cl-h">${T.title}</h3><span>${T.source}</span></header>${list()}</div>
    </section>`;
  }
  return { see, view };
}
