// What Peticiones contributes to the rest of the portal (docs/contracts/oiksys-work-v1.md, «Installed applications»):
// the rows of Inicio and the block on the page of a client. Both come out of the same list the page reads, so whoever
// loses a client loses them too, on the next read. They are only to be drawn, so a number goes with its sign.
import T from "./public/texts.js";
import { together } from "./public/words.js";

const t = T.home, schema_version = "oiksys-work.v1";
const drawn = row => ({ ...row, ...Object.fromEntries(["title", "label", "context", "text"].filter(key => row[key]).map(key => [key, together(row[key])])) });

/** @param {object} board  what this person may see now (createBoard, `board`) */
export function homeRows({ actor, clients, areas, items, changes }) {
  const named = id => clients.find(client => client.id === id) ?? null, area = id => areas.find(one => one.id === id);
  const about = row => ({ id: row.id, client: named(row.client_id) });
  const place = row => named(row.client_id)?.name;
  const mine = items.filter(row => row.next_action).map(row => ({ ...about(row), kind: "task", title: t[row.next_action](row.subject), due: row.due,
    context: [row.next_action === "close" ? area(row.to)?.name : t.of(row.requester.name, area(row.requester.area)?.name), place(row)].filter(Boolean).join(" · "),
    text: row.next_action === "close" ? row.answer.text : row.text }));
  const busy = new Set(mine.map(row => row.id));
  // The title is the one of the answer they had: whoever asked again may have called it something else.
  // Whoever asked and has just been answered has the row of the answer: the same thread is not also a notice.
  const notices = changes.filter(row => !busy.has(row.id)).map(row => ({ ...about(row), kind: "notice", at: row.answer.created_at, title: t.changed(row.replaces?.subject ?? row.subject),
    context: place(row), text: row.replaces ? t.wasNow(row.replaces.answer.text, row.answer.text) : row.answer.text,
    revision: row.answer.revision, completion: { label: T.changed.seen, past: T.changed.past } }));
  const waiting = items.filter(row => !row.next_action && row.requester.person_id === actor.person_id && ["open", "waiting"].includes(row.state))
    .map(row => ({ ...about(row), kind: "waiting", title: row.subject, due: row.due, text: row.text, context: [t.of(area(row.to)?.lead, area(row.to)?.name), place(row)].filter(Boolean).join(" · ") }));
  return { schema_version, items: [...mine, ...notices, ...waiting].map(drawn) };
}

const day = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "long" });
/** The last answers about a client, and how many requests are open. */
export function clientRows({ items }, client_id) {
  const own = items.filter(row => row.client_id === client_id), open = own.filter(row => ["open", "waiting"].includes(row.state)).length;
  const saved = own.filter(row => row.answer && !row.reference && row.answer.holds_today !== false).slice(0, 4);
  return { schema_version, client_id, items: [...(open ? [{ label: T.title, text: T.client.open(open) }] : []), ...saved.map(({ subject, answer }) => ({ label: subject,
    text: `${answer.text} ${answer.author.name}, ${day.format(new Date(answer.last_confirmed_at))}, ${T.client.holds[answer.holds_today]}.` }))].map(drawn) };
}
