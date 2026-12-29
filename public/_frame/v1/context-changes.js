// OikSys frame v1 · what somebody else has changed of what this person wrote in «Lo que sabemos»: one line in «Avisos» for each
// text, which opens what it says now (docs/contracts/oiksys-context-v1.md). No DOM here (tests/context-changes.test.mjs):
// context-changes-view.js draws it.
import { row } from "./home-model.js";
import { readContext } from "./clients-context.js";
import { readHere } from "./requests.js";
import K from "./es-context.js";

const ALL = "/api/bff/v1/context-changes";
const nameOf = ({ id, version }) => `${id}:${version}`;
/** Which changes this person has seen, in this browser: each one by its text and its version, so that a later one is new again. */
export const changesSeen = (me, store) => { const kept = readHere(`ok:changes-seen:${me}`, store); return { has: (one) => kept.has(nameOf(one)), add: (one) => kept.add(nameOf(one)) }; };

/** @param {{ seen: (one: { id: string, version: number }) => boolean }} o  `seen`: whether they have already seen that change */
export function changeRows(body, { seen }) {
  if (body?.schema_version !== "oiksys.context.v1" || !Array.isArray(body.changes)) throw Object.assign(new Error("context_invalid"), { status: 502, code: "context_invalid" });
  // The line has the title that they wrote, which is the one they know. The one it has now is said when it opens.
  return body.changes.map(({ id, version, title, was, client, by, at }) => row("context", id, "notice", { label: K.changed.label, icon: "guides", title: was ?? title, version, was, client: { id: client.id, name: client.name }, at, unread: !seen({ id, version }), actions: ["see"],
    context: `${client.name} · ${K.changed.by(by?.display_name || K.someone)}` }));
}
export const readChanges = async (read, o) => changeRows(await read(ALL), o);

/**
 * The text that is open in Inicio, as it is now.
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with `status`
 * @param {(one: { id: string, version: number }) => unknown} o.seen  they have that version in front
 * @param {() => unknown} o.left  it is not there any more, or not for them: the list is read again
 */
export function createChanged({ read, seen, left }) {
  const listeners = new Set();
  let now = null, turn = 0;
  const amend = (change) => { now = { ...now, ...change }; for (const heard of listeners) heard(); };
  /** Reads it again. With `sure`, what could not be read again does not stay. */
  async function look(sure = false) {
    const { id, client, version } = now, own = ++turn, late = () => own !== turn;
    try {
      const text = (await readContext(read, client)).texts.find((one) => one.id === id);
      if (late()) return;
      amend({ kind: text ? "ready" : "gone", text: text ?? null, version: text?.version ?? version });
      return text ? seen({ id, version: text.version }) : left();
    } catch (error) {
      if (late()) return;
      if ([403, 404].includes(error?.status)) { amend({ kind: "gone", text: null }); return left(); }
      if (!now.text || sure) amend({ kind: "down", text: null });
    }
  }
  /** The one of a row. It is read when it opens, and again when the list brings a later version. */
  function open({ id, client, version }) {
    if (now?.id !== id) now = { id, client: client.id, version, kind: "loading", text: null };
    else if (version > now.version) now = { ...now, version };
    else return now;
    look();
    return now;
  }
  return { open, look, amend, state: () => now, leave: () => { now = null; turn++; }, subscribe: (heard) => { listeners.add(heard); return () => listeners.delete(heard); } };
}
