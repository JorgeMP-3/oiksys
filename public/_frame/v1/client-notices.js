// OikSys frame v1 · «Avisos de tus clientes» in Inicio: what the applications said lately about the clients of this
// person (GET /api/inicio/avisos, oiksys.bff.avisos.v1). frame.js asks for this file only when the session offers them
// (`capabilities.eventos_avisos`). The BFF chooses the clients by what the person may read now. With none, or without
// an answer, the block is not there: it is a help, not something the person waits for.
import T from "./es.js";
import { el, read } from "./dom.js";
import { displayDate, displayRelativeDate } from "../../display-dates.js";

const t = T.inicio.clientNotices;

/** The rows to draw, or an empty list when the answer is not the contract's. Only links inside this site. */
export function clientNotices(body, now = new Date()) {
  if (body?.schema_version !== "oiksys.bff.avisos.v1" || !Array.isArray(body.avisos)) return [];
  return body.avisos.filter((notice) => Object.hasOwn(t.apps, notice?.app ?? "") && /^\/[a-z]/.test(notice.enlace ?? "") && typeof notice.titulo === "string")
    .map((notice) => ({ app: notice.app, href: notice.enlace, client: String(notice.cliente?.nombre ?? ""),
      text: notice.titulo + (Number.isInteger(notice.cuantos) && notice.cuantos > 1 ? ` (${notice.cuantos})` : "")
        + (notice.app === "anuncios" && notice.detalle?.con_encargo === false ? t.unlinked : ""),
      when: displayDate(notice.ultimo_en) ? { iso: notice.ultimo_en, text: displayRelativeDate(notice.ultimo_en, { now }), full: displayDate(notice.ultimo_en) } : null }));
}

export async function mountClientNotices({ section, list }) {
  const rows = clientNotices(await read("/api/inicio/avisos").catch(() => null));
  list.replaceChildren(...rows.map((row) => el("li", { class: "ok-item is-link" }, el("div", {},
    el("a", { class: "ok-item-title", href: row.href }, el("b", { text: row.client }), ` · ${row.text}`),
    el("p", { class: "ok-meta" }, t.apps[row.app], row.when && " · ", row.when && el("time", { datetime: row.when.iso, title: row.when.full, text: row.when.text }))))));
  section.hidden = !rows.length;
}
