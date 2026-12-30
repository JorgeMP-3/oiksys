// OikSys frame v1 · the tools that have been handed in, in Inicio (oiksys-handed-in.v1): in «Te toca» of whoever administers, the
// ones that wait to be published or returned; in that of whoever made one, why it was returned. No DOM here
// (tests/handed-in-home.test.mjs): handed-in-home-view.js draws it.
import { row } from "./home-model.js";
import { TRIAL, forWhom } from "./handed-in.js";
import T from "./es-handed-in.js";

const API = "/api/admin/handed-in", t = T.turn;
export const handedKey = (digest) => "handed:" + digest;
const iso = (at) => (Number.isFinite(at) ? new Date(at).toISOString() : null);

export function handedRows(body) {
  if (body?.schema_version !== "oiksys-handed-in.v1" || !Array.isArray(body.arrived) || !Array.isArray(body.returned)) throw Object.assign(new Error("handed_invalid"), { status: 502 });
  const base = { waits: true, icon: "tool" };
  return [
    ...body.arrived.filter((tool) => ["new", "update"].includes(tool.state) && TRIAL.test(tool.open ?? "")).map((tool) => row("handed", tool.digest, "decision", { ...base, title: tool.title, at: iso(tool.arrived), label: t.kinds[tool.state],
      context: t.context(tool.owner, forWhom(tool)), actions: ["review"], tool })),
    ...body.returned.map((one) => row("handed", one.id, "decision", { ...base, title: one.title, at: iso(one.at), label: t.back.label, context: t.back.context(one.by ?? t.back.somebody), actions: ["see"], returned: one })),
  ];
}

/**
 * What whoever administers does with the one in front: publishing what the panel shows, and returning it with a reason.
 * @param {object} o
 * @param {(url: string, body: object, method?: string, options?: object) => Promise<{ status: number, body: any }>} o.send
 * @param {(digest: string, what: string) => unknown} o.finished  it leaves the list, and this is what became of it
 * @param {() => Promise<unknown>} o.again  the list is read again
 */
export function createHanded({ send, finished, again }) {
  const listeners = new Set(), ONE = { busy: null, problem: null };
  let now = { id: null, ...ONE };
  const set = (id, change) => { now = { ...(now.id === id ? now : { id, ...ONE }), ...change }; for (const tell of listeners) tell(); };
  /** One thing at a time. Without an answer nobody knows whether it was done: it says so, and nothing is sent again by itself. */
  async function act(tool, doing, path, body, done) {
    const { digest: id } = tool;
    if (now.busy) return false;
    set(id, { busy: doing, problem: null });
    const answer = await send(API + path, { repository: tool.repository, digest: id, ...body }, "POST", { timeout: 90_000 }).catch(() => ({ status: 0 }));
    if (answer.status === 200) { set(id, ONE); await finished(id, done(answer.body)); return true; }
    const code = answer.body?.error?.code ?? answer.body?.error;
    set(id, { busy: null, problem: T.failed[code] ?? T.reasons[code] ?? (answer.status && answer.status < 500 ? (doing === "publishing" ? T.failed.other : T.failed.notReturned) : T.failed.unknown) });
    await again();
    return false;
  }
  return {
    state: (id) => (now.id === id ? now : { id, ...ONE }),
    publish: (tool) => act(tool, "publishing", "/publish", tool.who ? { who: tool.who } : {}, (body) => (body.again ? "toolAlready" : "toolPublished")),
    giveBack: (tool, reason) => act(tool, "returning", "/return", { reason, reader: tool.reader?.id ?? null }, () => "toolReturned"),
    /** What was said wrong of the reason, or of nothing, before anything is sent. */
    amend: (tool, problem) => set(tool.digest, { problem }),
    subscribe(tell) { listeners.add(tell); return () => listeners.delete(tell); },
  };
}
