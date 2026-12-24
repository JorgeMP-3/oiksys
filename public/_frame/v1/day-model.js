// OikSys frame v1 · the two feeds of Inicio: the person's notifications in Plane (GET /api/sections/notifications,
// nexo-notificaciones.v1) and what waits to be classified: the Reception module (GET /api/reception/v1/summary,
// oiksys.reception.summary.v1) or, where it is not deployed yet, Plane's intake (GET /api/sections/inbox,
// nexo-recepcion.v1). Same rules as today's Inicio (notifications() and loadInbox() in /shell.js). No DOM here.
import { dayGroup, displayDate, displayRelativeDate } from "../../display-dates.js";

/**
 * @param {object} value  the answer of /api/sections/notifications
 * @param {{ link: (href: unknown) => string | null, labels: object, now?: Date }} o
 * @returns {{ kind: "down" } | { kind: "ready", unread: number, href: string | null, groups: { title: string, items: object[] }[] }}
 */
export function notificationsBlock(value, { link, labels, now = new Date() }) {
  if (value?.schema_version !== "nexo-notificaciones.v1" || !Array.isArray(value.items)) return { kind: "down" };
  const groups = [];
  for (const item of value.items) {
    const title = dayGroup(item.created_at, { now });
    let group = groups.find((entry) => entry.title === title);
    if (!group) groups.push(group = { title, items: [] });
    const who = item.actor?.display_name?.trim() || "", absolute = displayDate(item.created_at), verb = labels.changes[item.kind] ?? labels.changes.other;
    group.items.push({
      who, initial: [...(who || "Plane")][0].toUpperCase(),
      // Without an author the sentence has no subject and starts with its verb, in upper case.
      verb: who ? verb : verb.charAt(0).toUpperCase() + verb.slice(1),
      piece: `${item.work_item?.key ?? ""} ${item.work_item?.name ?? ""}`.trim(),
      // What it changed to, when the notification says it.
      to: item.kind === "state" && item.value ? labels.toState(item.value) : item.kind === "priority" && labels.priority[item.value] ? labels.toPriority(labels.priority[item.value]) : "",
      where: item.project?.name ?? item.project?.identifier ?? "Plane",
      type: labels.types[item.kind] ?? labels.activity,
      when: absolute ? { iso: item.created_at, text: displayRelativeDate(item.created_at, { now }), full: absolute } : null,
      href: link(item.work_item?.href), unread: !item.read,
    });
  }
  return { kind: "ready", unread: (value.unread?.total ?? 0) + (value.unread?.mentions ?? 0), href: link(value.href), groups };
}

/**
 * @param {object} value  the answer of /api/sections/inbox
 * @returns {{ kind: "down" } | { kind: "ready", total: number | null, next: string | null, items: object[] }}
 */
export function inboxBlock(value, { link, labels, now = new Date() }) {
  if (value?.schema_version !== "nexo-recepcion.v1" || !Array.isArray(value.items)) return { kind: "down" };
  return { kind: "ready", total: Number.isInteger(value.total) ? value.total : null, next: value.next_cursor?.items || null,
    items: value.items.map((item) => {
      const at = item.last_message_at ?? item.received_at;
      return { channel: Object.hasOwn(labels.channels, item.channel) ? labels.channels[item.channel] : labels.reception, when: at && displayDate(at) ? { iso: at, text: displayRelativeDate(at, { now }), full: displayDate(at) } : null,
        title: item.title || labels.noSubject, summary: item.summary || "",
        from: [item.sender, item.forwarded ? labels.forwarded : null].filter(Boolean).join(" · "),
        place: item.unassigned ? labels.noClient : labels.inTray(item.project?.name || item.project?.identifier || labels.itsProject), unassigned: Boolean(item.unassigned),
        href: link(item.href) };
    }) };
}

// An item of the module opens on its own page, in this tab: only /reception/#rcp_… is a link.
const RECEPTION_HREF = /^\/reception\/#rcp_[0-9a-hjkmnp-tv-z]{26}$/;

/**
 * @param {object} value  the answer of /api/reception/v1/summary (oiksys.reception.summary.v1)
 * @returns {{ kind: "down" } | { kind: "ready", total: number | null, next: string | null, items: object[] }}
 */
export function receptionBlock(value, { labels, now = new Date() }) {
  if (value?.schema_version !== "oiksys.reception.summary.v1" || !Array.isArray(value.items)) return { kind: "down" };
  return { kind: "ready", total: Number.isInteger(value.pending_total) ? value.pending_total : null,
    next: typeof value.next_cursor === "string" && value.next_cursor ? value.next_cursor : null,
    items: value.items.map((item) => {
      const at = item.last_message_at;
      return { channel: Object.hasOwn(labels.channels, item.channel) ? labels.channels[item.channel] : labels.reception, when: at && displayDate(at) ? { iso: at, text: displayRelativeDate(at, { now }), full: displayDate(at) } : null,
        title: item.title || labels.noSubject, summary: "",
        from: [item.sender_display, item.forwarded ? labels.forwarded : null].filter(Boolean).join(" · "),
        place: item.unassigned || !item.client_name ? labels.noClient : labels.proposed(item.client_name), unassigned: item.unassigned !== false,
        href: typeof item.href === "string" && RECEPTION_HREF.test(item.href) ? item.href : null, local: true };
    }) };
}

// How long the Reception module gets: the proxy holds a stopped module's request up to 30 s for a slot switch; the
// frame gives it 3 s and then says «no disponible».
export const RECEPTION_WAIT_MS = 3_000;

/**
 * Inicio and Bandeja read Reception first. On a first-page 403 or 404, Plane authorizes its own intake
 * under the viewer's session. Cursors stay with their source, and an outage is retried there.
 */
export function incomingReader({ read, link, labels }) {
  let source = "reception";
  return async (cursor) => {
    if (source === "reception") {
      try {
        return receptionBlock(await read("/api/reception/v1/summary" + (cursor ? "?" + new URLSearchParams({ cursor }) : ""), { timeout: RECEPTION_WAIT_MS }), { labels });
      } catch (error) {
        if (cursor || (error.status !== 403 && error.status !== 404)) throw error;
        source = "plane";
      }
    }
    return inboxBlock(await read("/api/sections/inbox" + (cursor ? "?" + new URLSearchParams({ cursor_items: cursor }) : "")), { link, labels });
  };
}
