// OikSys frame v1 · writing the card of a client: its logo, its colour, what it is in a line, and who to talk to there
// (docs/contracts/oiksys-client-card-v1.md). What somebody is writing, and what became of each save. No DOM here
// (tests/client-card-form.test.mjs): client-card-view.js draws it, and what is kept is a block of the page (clients-state.js).
//
// What is written stays in this tab until the server has said that it keeps it, as in «Lo que sabemos» (clients-context.js).
import { colourOf, goodEmail, goodPhone, MOST } from "./client-card-model.js";
import { clean } from "./typed.js";
import { changeProblem } from "./work-actions.js";
import { prepared } from "./decisions.js";

const SCHEMA = "oiksys.client-card.v1", base = (client) => `/api/bff/v1/clients/${encodeURIComponent(client)}`;
const yes = (answer) => answer?.status >= 200 && answer.status < 300;
/** The card as its block has it. An answer of another shape could not be read: it is not an empty card. */
export function cardOf(body, client) {
  if (body?.schema_version !== SCHEMA || body.client?.id !== client || !body.card || !Array.isArray(body.contacts)) throw Object.assign(new Error("card_invalid"), { status: 502, code: "card_invalid" });
  return { kind: "ready", card: body.card, contacts: body.contacts, writes: body.may_write === true, ...(body.blocks ? { blocks: body.blocks } : {}) };
}
export const readCard = async (read, client) => cardOf(await read(`${base(client)}/card`), client);

// The identifier of a logo is the name of its file: nobody else gives it.
const logoId = (logo) => logo?.src.split("/").at(-1).replace(/\.png$/, "") ?? null;
const FIELDS = { card: ["line", "colour"], contact: ["name", "role", "phone", "email"] };
/** What the form has of what there is. */
const written = (kind, now) => (kind === "card" ? { line: now?.line ?? "", colour: now?.colour?.value ?? "" } : Object.fromEntries(FIELDS.contact.map((one) => [one, now?.[one] ?? ""])));
/** What somebody has changed of what there was: only that is theirs, and only that is kept in the tab. */
const changedIn = (fields, was) => Object.fromEntries(Object.entries(fields).filter(([name, text]) => clean(text) !== clean(was[name])));

/**
 * @param {object} o
 * @param {(url: string) => Promise<any>} o.read
 * @param {(url: string, body: object, method: string) => Promise<{ status: number, body: any }>} o.send
 * @param {{ get: (key: string) => string | null, set: (key: string, value: string | null) => void }} o.drafts
 * @param {{ get: (client: string) => any, put: (client: string, answer: object) => void, gone: () => unknown }} o.block  the card of a client: what it says now, what it says from now on, and that this person may no longer see it
 * @param {(action: string, title: string, client: string) => void} o.tell
 * @param {() => unknown} [o.ready]  what a write needs: until it has been read no contact is taken away (`can`)
 * @param {() => unknown} [o.first]  what else waited to be sent: there is one at a time
 * @param {number} [o.wait]  how long a contact that has been removed can be brought back
 */
export function createCard({ read, send, drafts, block, tell, ready, first = () => {}, wait = 6_000, uuid = () => crypto.randomUUID() }) {
  const listeners = new Set(), leaving = new Map();
  let form = null;
  const set = () => { for (const heard of listeners) heard(); }, can = prepared(ready, set);
  const keyOf = ({ client, kind, id }) => `card:${client}:${kind === "card" ? "card" : id}`, NEW = "new";
  /** A new contact is kept under one name, whatever its identifier: there is one at a time. */
  function keep({ client, kind, id, version, fields: all, was, newLogo }) {
    const fields = changedIn(all, was), worth = newLogo !== undefined || Object.keys(fields).length;
    drafts.set(keyOf({ client, kind, id: version ? id : NEW }), worth ? JSON.stringify({ id, version, fields, ...(newLogo === undefined ? {} : { newLogo }) }) : null);
  }
  const drop = (own) => drafts.set(keyOf({ ...own, id: own.version ? own.id : NEW }), null);
  function half(client, kind, id) {
    // `was`: a tab that is still open from before this version kept also what there was.
    try { const { was, ...kept } = JSON.parse(drafts.get(keyOf({ client, kind, id: id ?? NEW })) ?? "{}"); return kept.fields ? { ...kept, fields: was ? changedIn(kept.fields, was) : kept.fields } : null; } catch { return null; }
  }
  /** Opens the form of the card, of a contact or, without `id`, of a new one. What was left half written goes before what there is. */
  function open(client, kind, id = null, inline = false) {
    if (form?.saving) return;
    const answer = block.get(client);
    if (answer?.kind !== "ready") return;
    const now = kind === "card" ? answer.card : answer.contacts.find((one) => one.id === id), was = written(kind, now), kept = half(client, kind, id);
    if (id && !now) return;
    form = { client, kind, ...(inline ? { inline } : {}), id: id ?? kept?.id ?? uuid(), version: now?.version ?? 0, fields: { ...was, ...kept?.fields }, was, logo: kind === "card" ? now.logo ?? null : null, ...(kept?.newLogo === undefined ? {} : { newLogo: kept.newLogo }), problem: null, saving: false };
    // It was begun over another version: before it is saved over, they are told.
    if (kept && now && kept.version !== now.version) form.problem = { kind: "changed", who: now.changed?.by?.display_name ?? "" };
    set();
  }
  function type(change) {
    if (!form || form.saving) return;
    form = { ...form, fields: { ...form.fields, ...change }, problem: ["changed", "unknown"].includes(form.problem?.kind) ? form.problem : null };
    keep(form);
    set();
  }
  /** `logo`: what readLogo() gives, or null for none. */
  function choose(logo) { if (!form || form.saving) return; form = { ...form, newLogo: logo, problem: null }; keep(form); set(); }
  const say = (problem) => { if (form) { form = { ...form, ...(form.inline ? { inline: false } : {}), problem, saving: false }; set(); } };
  function close() { if (!form) return; if (!form.saving) keep(form); form = null; set(); }

  /** What is wrong before it is sent: the same that the server would say, beside its field. */
  function wrong({ kind, fields }) {
    const own = Object.fromEntries(Object.entries(fields).map(([name, text]) => [name, clean(text)]));
    if (kind === "card") return own.line.length > MOST.line ? "line" : own.colour && !colourOf(own.colour) ? "colour" : null;
    return !own.name || own.name.length > MOST.name ? "name" : own.role.length > MOST.role ? "role" : own.phone && !goodPhone(own.phone) ? "phone" : own.email && !goodEmail(own.email) ? "email" : null;
  }
  const empty = (text) => clean(text) || null;
  const bodyOf = ({ kind, version, fields, logo, newLogo }) => (kind === "contact" ? { version, name: clean(fields.name), role: empty(fields.role), phone: empty(fields.phone), email: empty(fields.email) }
    : { version, line: empty(fields.line), colour: colourOf(clean(fields.colour)), logo: newLogo === undefined ? (logo ? { id: logoId(logo) } : null) : newLogo && { png: newLogo.png } });

  async function look(client) {
    try { const answer = await readCard(read, client); block.put(client, answer); return answer; } catch (error) { if ([403, 404].includes(error?.status)) block.gone(); return null; }
  }
  async function save() {
    const own = form;
    if (!own || own.saving) return;
    const field = wrong(own);
    if (field) return say({ kind: "field", field });
    form = { ...own, saving: true, problem: null };
    set();
    const { client, kind, id } = own, body = bodyOf(own), answer = await send(kind === "card" ? `${base(client)}/card` : `${base(client)}/contacts/${id}`, body, "PUT").catch(() => null);
    const mine = () => form?.client === client && form.kind === kind && form.id === id;
    if (yes(answer) && (kind === "card" ? answer.body?.card : answer.body?.contact)) {
      drop(own);
      if (mine()) form = null;
      learn(client, kind, answer.body);
      tell(kind, kind === "card" ? "" : body.name, client);
      return set();
    }
    if (!mine()) return;
    if (answer?.status === 400) return say(answer.body?.error?.code === "picture_invalid" ? { kind: "field", field: "logo" } : FIELDS[kind].includes(answer.body?.error?.field ?? answer.body?.field) ? { kind: "field", field: answer.body?.error?.field ?? answer.body.field } : { kind: "invalid" });
    const problem = changeProblem(answer);
    if (!["changed", "gone", "denied"].includes(problem.kind)) return say(problem);
    // What there is now says who was first, and over which version the next save goes.
    const now = await look(client), last = kind === "card" ? now?.card : now?.contacts.find((one) => one.id === id);
    if (!mine()) return;
    if (problem.kind !== "changed") return say(problem);
    if (!now) return say({ kind: "unread" });
    if (!last) return say({ kind: "gone" });
    form = { ...form, version: last.version, was: written(kind, last), logo: kind === "card" ? last.logo ?? null : null };
    say({ kind: "changed", who: last.changed?.by?.display_name ?? "" });
  }
  function learn(client, kind, body) {
    const now = block.get(client);
    if (now?.kind !== "ready") return look(client);
    if (kind === "card") return block.put(client, { ...now, card: body.card });
    const at = now.contacts.findIndex(({ id }) => id === body.contact.id);
    block.put(client, { ...now, contacts: at < 0 ? [...now.contacts, body.contact] : now.contacts.with(at, body.contact) });
  }

  /** It leaves the page at once and the server after a moment: until then it can come back, and there is nothing to ask before. */
  function remove(client, contact) {
    if (!can() || leaving.has(contact.id)) return;
    first();
    const go = async () => {
      leaving.set(contact.id, { ...leaving.get(contact.id), sent: true });
      set();
      const answer = await send(`${base(client)}/contacts/${contact.id}`, { version: contact.version }, "DELETE", { keepalive: true }).catch(() => null), gone = yes(answer) || answer?.status === 404;
      if (gone) { const now = block.get(client); if (now?.kind === "ready") block.put(client, { ...now, contacts: now.contacts.filter(({ id }) => id !== contact.id) }); } else await look(client);
      leaving.delete(contact.id);
      tell(gone ? "removed" : "kept", contact.name, client);
      set();
    };
    if (form?.id === contact.id) { drop(form); form = null; }
    leaving.set(contact.id, { client, contact, sent: false, timer: setTimeout(go, wait), go });
    set();
  }
  function undo() {
    for (const [id, { sent, timer }] of leaving) if (!sent) { clearTimeout(timer); leaving.delete(id); }
    set();
  }
  return { open, type, choose, close, save, remove, undo, say, can,
    form: () => form, draft: (client, kind) => half(client, kind),
    /** Whoever leaves the page does not change their mind: what was removed goes. It ends when the server has said so. */
    flush: () => Promise.all([...leaving.values()].map(({ sent, timer, go }) => (sent ? null : (clearTimeout(timer), go())))),
    /** Their session has ended: nothing of it is sent any more. */
    drop() { for (const { timer } of leaving.values()) clearTimeout(timer); leaving.clear(); },
    /** The contacts of a client without the ones that are leaving, and the last one that can still come back. */
    contacts: (client) => (block.get(client)?.contacts ?? []).filter(({ id }) => !leaving.has(id)),
    leaving: (client) => [...leaving.values()].filter((one) => one.client === client && !one.sent).at(-1)?.contact ?? null,
    half: (client, kind, id) => Boolean(half(client, kind, id)),
    subscribe(heard) { listeners.add(heard); return () => listeners.delete(heard); },
  };
}
