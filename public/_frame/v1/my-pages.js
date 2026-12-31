// The cover uses the title and request. Never run the page inside the applications list.
import { html, nothing } from "./lib/lit-html.js";
import { data, read, send, T } from "./work-frame.js";
import { button, linkButton } from "./work-controls.js";
import { face, agentFace } from "./faces.js";
import words from "./es-my-pages.js";

const API = "/api/bff/v1/private-pages", WEEK = 7 * 86400000;
export function myPages(draw) {
  const date = new Intl.DateTimeFormat("es-ES", { timeZone: data.time_zone, day: "numeric", month: "long" });
  let rows = [], pending, sending = false, down = false, message, turn = 0;
  async function refresh() {
    if (!data.private_pages) return;
    const asked = ++turn;
    const answer = await read(API).catch(() => null);
    if (asked !== turn) return;
    down = !Array.isArray(answer?.pages);
    rows = down ? [] : answer.pages;
    if (pending && !rows.some(row => row.revision === pending)) pending = null;
    draw();
  }
  function choose(revision) {
    if (sending) return;
    pending = revision;
    message = null;
    draw();
  }
  async function erase(event, row) {
    if (!event.isTrusted || sending || pending !== row.revision) return;
    sending = true;
    draw();
    const result = await send(API + "/" + row.id + "/" + row.revision, {}, "DELETE").catch(() => null);
    message = result?.body?.deleted ? words.done : result?.status === 404 ? words.changed : words.failed;
    sending = false;
    pending = null;
    await refresh();
  }
  function page(row) {
    const expires = new Date(row.expires), day = date.format(expires);
    return html`<article class="ok-my-page">
      <div class="ok-my-cover"><h3><bdi>${row.title}</bdi></h3>
        <div>${agentFace(data.person)}<p><bdi>${row.purpose}</bdi><small>${words.by}</small></p></div>
      </div>
      <div class="ok-my-person">
        <div>${face(data.person, "l")}<p><b>${words.title}</b><small>${words.private}</small></p></div>
        ${row.expires - Date.now() <= WEEK ? html`<p>${words.until}<time datetime=${expires.toISOString()} title=${day}>${day}</time>.</p>` : nothing}
        ${row.state === "ready" ? nothing : html`<p>${row.href ? words.prior : words.waiting}</p>`}
        ${pending === row.revision ? html`<p role="alert">${words.question(row.title)}</p>
          <div>${button({ label: words.cancel, disabled: sending, click: () => choose(null) })}
            ${button({ label: words.confirm, disabled: sending, click: event => erase(event, row) })}</div>`
          : html`<div>${row.href ? linkButton({ label: words.open, variant: "primary", href: row.href }) : nothing}
            ${button({ label: words.erase, about: row.title, variant: "quiet", disabled: sending, click: () => choose(row.revision) })}</div>`}
      </div>
    </article>`;
  }
  function view() {
    if (!rows.length && !message && !down) return nothing;
    return html`<section class="ok-my-pages" aria-label=${words.title}>
      ${message ? html`<p role="status">${message}</p>` : nothing}
      ${down ? html`<p role="status">${words.down} ${button({ label: T.retry, click: refresh })}</p>` : nothing}
      ${rows.map(page)}
    </section>`;
  }
  return { refresh, view };
}
