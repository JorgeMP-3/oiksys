// OikSys frame v1 · what nobody has confirmed of «Lo que sabemos» as it is now, for whoever may confirm it: a row in «Te toca» for
// each text, which opens it to be confirmed or corrected (docs/contracts/oiksys-context-v1.md). No DOM here
// (tests/context-unconfirmed.test.mjs): context-changes-view.js draws it.
import { about, row } from "./home-model.js";
import { clientPageOf } from "./client-id.js";
import { createChanged } from "./context-changes.js";
import { changeProblem } from "./work-actions.js";
import K from "./es-context.js";

const ALL = "/api/bff/v1/context-unconfirmed";

/** @param {{ me: string, page?: string }} o  `page`: that of Clientes, where each text can be opened too */
export function unconfirmedRows(body, { me, page }) {
  if (body?.schema_version !== "oiksys.context.v1" || !Array.isArray(body.unconfirmed) || !Number.isSafeInteger(body.total)) throw Object.assign(new Error("context_invalid"), { status: 502, code: "context_invalid" });
  const rows = body.unconfirmed.map(({ id, version, title, client, by, at }) => row("unconfirmed", id, "decision", { label: K.unconfirmed.label, icon: "waits", title, version, client: { id: client.id, name: client.name }, at, actions: ["see"],
    inClient: clientPageOf(client.id, page, { id, version }), context: `${client.name} · ${by?.id === me ? K.unconfirmed.you : K.unconfirmed.by(by?.display_name || K.someone)}` }));
  return Object.assign(rows, about({ total: body.total, more: body.total > rows.length ? [{ id: "unconfirmed" }] : [] }));
}
export const readUnconfirmed = async (read, o) => unconfirmedRows(await read(ALL), o);

/**
 * The text that is open in Inicio, and its confirmation. What is confirmed is the version in front, and no other.
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(url: string, body: object, method?: string) => Promise<{ status: number, body: any }>} o.send
 * @param {string} o.me  who this person is
 * @param {(id: string) => unknown} o.finished  it is confirmed: the row leaves
 * @param {() => unknown} o.left  nobody has to confirm it any more, or not this person: the list is read again
 */
export function createUnconfirmed({ read, send, me, finished, left }) {
  let front = null;
  const text = createChanged({ read, left, seen(now) {
    const { text: { confirmed, may } } = text.state(), other = front?.id === now.id && front.version !== now.version;
    front = now;
    // They were reading other words: it is said before they confirm these.
    if (other) text.amend({ problem: "changed" });
    if ((confirmed && !text.state().busy) || !may?.confirm) left();
  } });
  async function confirm() {
    const { id, client, text: one, busy } = text.state() ?? {};
    if (!one || busy) return;
    text.amend({ busy: true, problem: null });
    const answer = await send(`/api/bff/v1/clients/${encodeURIComponent(client)}/context/${encodeURIComponent(id)}/confirm`, { version: one.version }).catch(() => null), here = () => text.state()?.id === id;
    if (answer?.status >= 200 && answer.status < 300) return finished(id);
    const { kind } = changeProblem(answer);
    if (here()) await text.look();
    if (!here()) return left();
    // The answer may have been lost, or somebody else was first: what it says now is what counts.
    const { text: now } = text.state(), done = now?.version === one.version && now.confirmed;
    text.amend({ busy: false, ...(done || !now ? {} : { problem: now.version !== one.version ? "changed" : kind }) });
    return done?.by?.id === me ? finished(id) : done || !now?.may?.confirm ? left() : undefined;
  }
  return { ...text, confirm, leave() { front = null; text.leave(); } };
}
