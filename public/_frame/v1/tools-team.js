// The team on Aplicaciones. Only a person offered the gallery for administration reads deliveries.
// The gallery stays the place for the full history, updates, returns and recovering a version.
import { html, nothing } from "./lib/lit-html.js";
import { repeat } from "./lib/directives/repeat.js";
import { data, leaving, PAGES, read, send, session } from "./work-frame.js";
import { button, linkButton } from "./work-controls.js";
import { createDecisions, sentOnLeaving } from "./decisions.js";
import { agentFace } from "./faces.js";
import { rowOf } from "./handed-in.js";
import H from "./es-handed-in.js";
import T from "./es-work.js";

const t = T.all, API = "/api/admin/handed-in";
export function teamTools({ tools, gallery, draw }) {
  let records = [], down = false, waiting = Boolean(gallery), warning, turn = 0;
  async function refresh() {
    if (!gallery) return;
    const mine = ++turn;
    const answer = await read(API, { timeout: 10000 }).catch(() => null);
    if (mine !== turn) return;
    waiting = false;
    down = answer?.schema_version !== "oiksys-handed-in.v1" || !Array.isArray(answer.tools);
    records = down ? [] : answer.tools;
    warning = !down && (H.silence[answer.state] || (answer.more && H.more));
    draw();
  }
  // The exact delivery and readers seen before the press are checked again by the server.
  const queue = createDecisions({ ready: session, run: async ({ action, body }) => {
    const result = await send(API + "/" + action, body, "POST", { timeout: 90_000, keepalive: true }).catch(() => null);
    if (result?.status === 200) return { ok: true };
    const code = result?.body?.error?.code ?? result?.body?.error;
    const text = !result || result.status >= 500 ? H.failed.unknown : action === "publish" ? H.failed[code] ?? H.reasons[code] ?? H.failed.other
      : ["who_changed", "another_version"].includes(code) ? H.failed.holds_changed : H.failed.notWithdrawn;
    return { ok: false, problem: { text } };
  } });
  if (gallery) {
    sentOnLeaving(queue, { out: leaving });
    queue.subscribe(() => {
      const last = queue.last();
      // The list of usable tools is part of the frame. Let an open piece keep its draft and its focus.
      if (last?.kind === "done") {
        const dialog = document.querySelector("dialog[open]");
        if (dialog) dialog.addEventListener("close", () => location.reload(), { once: true });
        else location.reload();
      }
      if (last?.kind === "refused") refresh();
      draw();
    });
  }
  function change(tool, row, publish) {
    const key = String(tool.repository), state = queue.of(key), action = publish ? "publish" : "withdraw";
    const body = publish ? { repository: tool.repository, digest: tool.digest, ...(tool.who ? { who: tool.who } : {}) }
      : { repository: tool.repository, version: row.withdraw.version, ...(row.withdraw.holds ? { holds: row.withdraw.holds } : {}) };
    const label = publish ? tool.everybody ? t.publish : row.publish : t.withdraw;
    return button({ label, about: row.title, variant: publish ? "primary" : "quiet", disabled: !queue.can() || Boolean(queue.held()) || queue.last()?.kind === "sending" || state?.kind === "done",
      click: (event) => { if (event.detail < 2) queue.hold({ key, title: row.title, action, body }); } });
  }
  function arrival(tool, mark) {
    const row = rowOf(tool);
    const lines = row.lines.map((line) => !tool.owner && line === H.by(tool.owner, tool.version) ? H.version(tool.version) : line);
    return html`<article class="ok-team-new">${mark({ icon: "tool" })}<div>
      <h3>${t.waiting(row.title)}</h3>
      ${lines.map((line) => html`<p>${line}</p>`)}${row.alert.map((line) => html`<p><b>${line}</b></p>`)}
      <div class="ok-team-actions">${change(tool, row, true)}${linkButton({ label: t.try, href: row.open })}</div>
    </div></article>`;
  }
  function published(tool, mark) {
    // If the catalogue and the collector saw different versions, leave withdrawal to the gallery.
    const active = records.find((one) => one.state === "published" && tool.id === "tool:" + one.name &&
      tool.label === one.title && tool.about === one.text && (tool.responsible ?? null) === one.owner);
    const row = active && rowOf(active);
    return html`<article>${mark(tool)}<div><div class="ok-app-name"><a href=${tool.href}><b>${tool.label}</b></a></div><h3>${tool.about}</h3>
      ${tool.responsible ? html`<p>${H.responsible(tool.responsible)}</p>` : nothing}
      ${row?.withdraw ? html`<p>${H.repository(active.name)} ${H.version(row.withdraw.version)}</p><p>${t.ifWithdrawn(H.withdrawal.text(row.withdraw.who))}</p>${change(active, row, false)}` : nothing}
    </div></article>`;
  }
  function view(mark) {
    const make = data.can.includes("tools"), failed = data.partial?.includes("tools"), last = queue.held() ?? queue.last();
    if (!make && !failed && !tools.length && !gallery) return nothing;
    return html`<section class="ok-team">
      <h2 class="ok-sr">${t.groups.tools}</h2>
      ${last && last.kind !== "undone" ? html`<p role="status">${last.title} · ${last.problem?.text ?? (last.action === "publish" ? H.publishing : H.withdrawing)}
        ${queue.held() ? button({ label: T.undo, click: queue.undo }) : nothing}</p>` : nothing}
      ${failed ? html`<p>${t.toolsDown} <a href="">${T.retry}</a></p>` : nothing}
      ${waiting ? html`<p role="status">${T.loading}</p>` : nothing}
      ${down ? html`<p>${H.down} ${button({ label: T.retry, click: refresh })}</p>` : nothing}
      ${warning ? html`<p>${warning} ${button({ label: T.retry, click: refresh })}</p>` : nothing}
      ${repeat(records.filter((one) => one.state === "new" && !one.returned && rowOf(one).open), (one) => one.repository, (one) => arrival(one, mark))}
      ${tools.map((tool) => published(tool, mark))}
      ${gallery ? html`<a class="ok-team-gallery" href=${gallery.href}>${gallery.label} · ${gallery.about}</a>` : nothing}
      ${make ? html`<article class="ok-team-make">${agentFace(data.person, "l")}<div><h3>${t.need}</h3>
        <p>${t.ask} <a href=${PAGES.guias + "?abrir=crear"} aria-label=${t.tool}>${t.how}</a></p></div></article>` : nothing}
    </section>`;
  }
  return { view, refresh };
}
