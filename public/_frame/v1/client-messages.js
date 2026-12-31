// A card knows whether there is somewhere to look. Only the open page has the answer.
import { html, nothing } from "./lib/lit-html.js";
import { callsOf, dayOf, onDay } from "./client-model.js";
import { ask, button, icon } from "./work-controls.js";
import { face } from "./faces.js";
import T from "./es-client-messages.js";

const known = source => source?.id === "mail" && source.kind === "mail" && source.endpoint === "/api/buzon/v1/mensajes"
  || source?.id === "slack" && source.kind === "channel" && source.endpoint === "/api/slack/v1/mensajes";
const channelLink = opens => opens?.exact === false && typeof opens.href === "string" && /^https:\/\/slack\.com\/app_redirect\?channel=[CG][A-Z0-9]{2,30}$/.test(opens.href);
const link = opens => opens && typeof opens.exact === "boolean" && typeof opens.href === "string" &&
  (opens.exact ? /^https:\/\/(?:mail\.google\.com\/mail|outlook\.office(?:365)?\.com\/(?:mail|owa))\//.test(opens.href)
    : ["https://mail.ionos.es/", "https://mail.google.com/mail/"].includes(opens.href));
const valid = row => typeof row?.at === "string" && Number.isFinite(Date.parse(row.at)) && typeof row.mine === "boolean"
  && Array.isArray(row.people) && row.people.length && row.people.every(name => typeof name === "string" && name)
  && typeof row.about === "string" && typeof row.text === "string";

export function clientMessages({ read, data, draw }) {
  const zone = data.time_zone, clock = new Intl.DateTimeFormat("es", { timeZone: zone, hour: "numeric", minute: "2-digit" });
  let page = null, dialog = null;
  async function load(current, source) {
    source.loading = true;
    source.failed = false;
    try {
      const body = await read(`${source.endpoint}?client=${encodeURIComponent(current.id)}`, { timeout: 12_000 });
      if (body?.schema_version !== "oiksys-work.v1" || body.client_id !== current.id || !Array.isArray(body.messages) || !body.messages.every(valid)) throw new Error("messages_invalid");
      source.rows = body.messages.map(row => ({ ...row, kind: source.kind }));
      source.failed = body.incomplete === true;
    } catch (error) {
      source.hidden = [403, 404].includes(error.status);
      source.failed = !source.hidden;
      source.rows = [];
    }
    if (page !== current) return;
    source.loading = false;
    current.sources = current.sources.filter(one => !one.hidden);
    current.rows = current.sources.flatMap(one => one.rows).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 5);
    if (!current.sources.length) dialog?.close();
    else dialog?.draw();
    draw();
  }
  function see(id, card) {
    if (page?.id === id && page?.card === card) return;
    dialog?.close();
    page = null;
    const sources = card?.blocks?.find(block => block.id === "messages")?.sources?.filter(known).map(({ kind, endpoint }) => ({ kind, endpoint, rows: [] }));
    if (!id || !sources?.length) return;
    const names = card.contacts.filter(one => one.email).map(one => one.name);
    page = { id, card, names, call: callsOf(names), sources, rows: [] };
    for (const source of sources) load(page, source);
  }

  function line({ at, mine, people, about, text, opens, kind, signature, sender_check }, compact = false) {
    const names = T.list(people.map(page.call)), channel = kind === "channel";
    const who = channel ? mine ? T.wrote : T.said(names) : mine ? T.sent(names) : names;
    // An address match is not proof of authorship. Older versions of Buzón gave no verdict.
    const check = !mine && !channel ? sender_check || T.unchecked : null;
    const when = T.date(onDay(dayOf(at, zone), dayOf(Date.now(), zone)), clock.format(new Date(at)));
    const time = html`<time datetime=${at}>${when}</time>`;
    const go = channel ? channelLink(opens) && T.slack : link(opens) ? opens.exact ? T.open : T.mailbox : null;
    const body = html`${face(mine ? data.person : { name: people[0] })}
      <span class="ok-message-words"><span class="ok-message-author"><b>${who}</b>
        ${check ? html`<span class="ok-message-check" data-signature=${signature ?? "unknown"}>${check}</span>` : nothing}${time}</span>
        <span class="ok-message-text"><bdi><b>${about}</b></bdi> ${about && text ? "·" : ""} <bdi>${text}</bdi></span></span>
      ${compact ? nothing : html`<span class="ok-message-when">${time}${go ? html`<u>${go}</u>` : nothing}${icon(channel ? "chat" : "mail")}</span>`}`;
    return !go || compact ? html`<span class="ok-message" ?data-mine=${mine}>${body}</span>`
      : html`<a class="ok-message" ?data-mine=${mine} href=${opens.href} title=${go} target="_blank" rel="noopener noreferrer">${body}<span class="ok-sr">${go}</span></a>`;
  }
  const retry = () => { for (const source of page.sources) if (source.failed) load(page, source); draw(); dialog?.draw(); };
  const words = (options, sources = page.sources) => options[sources.length > 1 ? "both" : sources[0]?.kind];
  const pending = () => page.sources.filter(one => one.loading);
  function status() {
    const failed = page.sources.filter(one => one.failed), waiting = pending();
    if (failed.length) return html`<span class="ok-message-status">${words(T.failed, failed)} <button type="button" @click=${retry}>${T.again}</button></span>`;
    if (waiting.length) return html`<span class="ok-message-status">${words(T.waiting, waiting)}</span>`;
    return !page.rows.length ? html`<span class="ok-message-status">${T.empty(T.none(page.names.map(page.call)))}</span>` : nothing;
  }
  const list = () => html`<div class="ok-message-list" aria-live="polite">
    ${page && pending().length === page.sources.length && !page.rows.length ? html`<span class="ok-sr">${words(T.waiting)}</span>${Array.from({ length: 5 }, () => html`<div class="ok-message-wait" aria-hidden="true"><i></i><i></i></div>`)}`
      : page ? html`<ol>${page.rows.map(row => html`<li>${line(row)}</li>`)}</ol>${status()}` : nothing}
    </div>`;
  function show() {
    const box = ask({ title: T.title, body: () => page ? html`<p class="ok-ask-text">${words(T.source)}</p>${list()}` : nothing, closed: () => { if (dialog === box) dialog = null; } });
    dialog = box;
  }
  function view(one, phone = false) {
    if (page?.id !== one.id || !page.sources.length) return nothing;
    const first = page.rows[0], preview = first ? line(first, true) : nothing;
    if (phone) return html`<section class="ok-messages-phone" aria-label=${T.title} aria-live="polite">
      ${first ? html`<button type="button" aria-haspopup="dialog" @click=${show}>${preview}<span class="ok-sr">${T.more}</span></button>` : nothing}${status()}</section>`;
    return html`<section class="ok-messages" aria-label=${T.title}>
      <div class="ok-message-strip" aria-live="polite"><div>${preview}${status()}</div>
        ${first ? button({ label: T.more, click: show, popup: "dialog" }) : nothing}</div>
      <div class="ok-message-all"><header><h3 class="ok-cl-h">${T.title}</h3><span>${words(T.source)}</span></header>${list()}</div>
    </section>`;
  }
  return { see, view };
}
