// OikSys frame v1 · Administración, «Programas para agentes»: the actions of a program of outside that agents may use, and the ones that have changed
// (docs/contracts/oiksys-outside-mcp-v1.md, section 8). No DOM here (tests/admin-programs.test.mjs): admin-programs-view.js draws it.
import { apartIn } from "./proposals-model.js";

const ADDRESS = /^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*\/_key\/actions$/, STATES = ["off", "on", "changed", "missing", "unseen"];
const words = (value) => typeof value === "string" && value.trim() !== "", text = (value) => (typeof value === "string" ? value : ""), moment = (value) => (typeof value === "string" && !Number.isNaN(Date.parse(value)) ? value : null);

/** The programs of these settings that say their own actions, by the address where each one is asked. */
export const addressesOf = (settings) => settings.map(({ actions }) => actions).filter((address) => ADDRESS.test(address ?? ""));
/** Where whoever looks at it connects their own account of that program. */
export const accountAt = (address) => address.replace(/^\/api/, "").replace(/actions$/, "");

/** What the program says of an action. All of it is text of others. */
function saidOf(one) {
  if (!one || typeof one !== "object" || !Array.isArray(one.asks)) throw new Error("schema");
  return { description: text(one.description), schema: text(one.schema), asks: one.asks.map((ask) => { if (!words(ask?.name)) throw new Error("schema"); return { name: ask.name, type: text(ask.type), required: ask.required === true, description: text(ask.description) }; }) };
}
/** An answer that is not understood is an error, and never that an action is on. */
export function programOf(body) {
  if (!words(body?.program) || !Array.isArray(body.actions) || !body.actions.length) throw new Error("schema");
  return { program: body.program, seen: moment(body.seen_at), others: Number.isSafeInteger(body.others) && body.others >= 0 ? body.others : null, actions: body.actions.map((one) => {
    const { name, words: says, writes, state } = one ?? {}, there = ["off", "on", "changed"].includes(state);
    if (!words(name) || !words(says) || typeof writes !== "boolean" || !STATES.includes(state) || there && !words(one.print)) throw new Error("schema");
    return { name, words: says, writes, state, print: there ? one.print : null, since: moment(one.accepted_at), now: there ? saidOf(one.now) : null, before: state === "changed" ? saidOf(one.before) : null, back: state === "changed" && one.back === true };
  }) };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Of two long texts, what is not the same and a little around it: nobody finds one word in sixteen thousand letters. */
const AROUND = 90;
function near(pieces) {
  return pieces.map((one, n) => {
    if (one.apart || one.text.length <= 2 * AROUND) return one;
    const head = n ? one.text.slice(0, AROUND) : "", tail = n < pieces.length - 1 ? one.text.slice(-AROUND) : "";
    return { ...one, text: `${head} … ${tail}` };
  });
}
/**
 * What there was and what there is of an action that changed, `[before, now]`, each one with its description in pieces (`apart`: what the other has not)
 * and what it asks for, saying which are not the same. `schema`: only when the difference is in nothing of that, and it is the whole of what it asks for.
 * `hidden`: nothing of what is shown is different. It was a character that is not seen, or something beyond what fits.
 */
export function changeOf({ before, now }) {
  const deep = same(before.description, now.description) && same(before.asks, now.asks);
  const side = (own, other) => ({ description: apartIn(own.description, [other.description]), asks: own.asks.map((ask) => ({ ...ask, apart: !other.asks.some((one) => same(one, ask)) })), schema: deep ? near(apartIn(own.schema, [other.schema])) : null });
  return { sides: [side(before, now), side(now, before)], deep, hidden: deep && before.schema === now.schema };
}

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read  rejects with the status
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send
 * @param {() => object} o.get  what there is of each program, by its address
 * @param {(all: object) => void} o.set
 */
export function createPrograms({ read, send, get, set }) {
  const put = (address, change) => set({ ...get(), [address]: { ...get()[address], ...change } }), turns = new Map();
  /** Whoever administers and has no permission in that program cannot read its actions either: it is said, and it is not that it does not answer. */
  async function load(address) {
    const turn = (turns.get(address) ?? 0) + 1;
    turns.set(address, turn);
    if (!get()[address]) put(address, { kind: "loading" });
    let next;
    try { next = { kind: "ready", ...programOf(await read(address)) }; } catch (error) { next = { kind: error?.status === 403 ? "denied" : "down" }; }
    if (turns.get(address) === turn) put(address, next);
    return next.kind === "ready";
  }
  /** Turns one on or off, or accepts the one that changed: always the one that is on the screen, by its print. */
  async function turn(address, { name, print }, on) {
    if (get()[address]?.busy) return;
    put(address, { busy: name, problem: null });
    const answer = await send(`${address}/${encodeURIComponent(name)}`, { on, print: on ? print : null }, "PUT").catch(() => null);
    let kind = answer?.status === 200 ? null : answer?.status === 409 ? "changed" : answer?.status === 403 ? "denied" : "unsaved";
    turns.set(address, (turns.get(address) ?? 0) + 1);
    try { if (kind) throw new Error(kind); put(address, { kind: "ready", ...programOf(answer.body) }); }
    catch {
      // Whatever was answered, or nothing, what there is now is read and shown. If it is as they wanted, it was done.
      const there = await load(address), now = get()[address].actions?.find((one) => one.name === name);
      if (there && kind !== "changed" && now && (on ? now.state === "on" && now.print === print : now.state === "off")) kind = null;
      else if (!there) kind = "unknown"; else kind ??= "unsaved";
    }
    put(address, { busy: null, problem: kind && { name, kind } });
  }
  return { load, turn };
}
