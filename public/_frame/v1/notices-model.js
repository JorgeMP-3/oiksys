// OikSys frame v1 · the notices of Inicio, decided from GET /api/sections/notices (nexo-avisos.v1).
// Same rules as today's Inicio (homeNotices in /shell.js): one notice per thing waiting in a department the
// person sees, nothing estimated and nothing shown at zero. The BFF already leaves out what the role does not
// see; the frame checks again with the same role matrix as the menu. No DOM here.

// key of the answer, the section that must be visible and where that work is (the menu entry of its page), and
// whether it is urgent. Reception is classified in Inicio itself: its notice goes down the page. **The order of this
// list is the order of importance**, and so the order of the strip: what is spending money wrongly first (Jev's
// alerts, offers that ended with ads still running), then what waits for a person, then what has come in.
const NOTICES = [
  { key: "alerts", section: "paid", page: "paid", hot: true },
  { key: "offer_alerts", section: "paid", page: "paid", hot: true },
  { key: "to_review", section: "studio", page: "studio", hot: false },
  { key: "ready_to_publish", section: "paid", page: "paid", hot: false },
  { key: "inbox", section: "home", page: null, hot: false },
];
export const INBOX_ANCHOR = "por-clasificar";

/**
 * @param {object} value                  the answer of /api/sections/notices
 * @param {(section: string) => boolean} sees  whether the person sees that section (menu-model's sectionVisible)
 * @param {Record<string, string>} [pages]  the pages already in the new frame (pages.js); the others open today's page
 * @returns {{ kind: "down" } | { kind: "ready", tiles: { key: string, section: string, count: number, more: boolean, href: string, hot: boolean }[] }}
 *   `tiles` is the strip of Inicio: one notice per thing waiting, each with its link, the most important first.
 */
export function noticesBlock(value, sees, pages = {}) {
  if (value?.schema_version !== "nexo-avisos.v1") return { kind: "down" };
  const tiles = [];
  for (const { key, section, page, hot } of NOTICES) {
    const href = page ? pages[page] ?? `/#${page}` : "#" + INBOX_ANCHOR;
    const counter = value[key];
    if (!sees(section) || !Number.isInteger(counter?.count) || counter.count < 1) continue;
    tiles.push({ key, section, count: counter.count, more: counter.more === true, href, hot });
  }
  return { kind: "ready", tiles };
}
