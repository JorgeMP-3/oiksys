// What an agent found in the mail of its person or in a channel, that waits for their answer, stays in their Inicio until they say «Hecho» (oiksys.left-waiting.v1).
// Who wrote it, where and when is what the portal read, and never what the agent says: each letter that a read gives carries a mark, and the agent gives back that mark
// with what it is about and until when. Nobody else reads it, nothing goes out and nothing changes in any program.
import { createHmac, randomUUID } from "node:crypto";
import { AgentLook } from "./agent-look.mjs";
import { HOME, programs, programState, requireProgram } from "./agent-programs.mjs";
import { realDay } from "./app-read-schema.mjs";
import { permitted } from "./app-reads.mjs";
import { bare, claimed } from "./characters.mjs";
import { sameLook } from "./same-look.mjs";
import { exactly, fail, invalid, iso, written } from "./context.mjs";
import T from "./es.mjs";
import { INSTALLED } from "./modules.mjs";
import { UUID } from "./roles.mjs";
import { searchRateLimit } from "./search-rate-limit.mjs";

const HOUR = 3_600_000, DAY = 24 * HOUR;
export const LEFT_SCHEMA = "oiksys.left-waiting.v1", LEAVE = HOME + ".leave@1", LEFT = "/api/bff/v1/left-waiting";
// How many wait at most for one person, for how long, and for how long it is known that one was done: a letter can be read again for 90 days.
export const MOST = 5, WAITS_FOR = 7 * DAY, KNOWN_FOR = 100 * DAY, MAX_ABOUT = 80, MAX_WORDS = 240;
// For how long an agent may give back the mark of what it read, and how many of them each connection has. They are only in memory.
const GIVEN_FOR = HOUR, GIVEN_MOST = 200;

/** Whether a read gives what somebody wrote at a moment: a letter, or a message in a channel. */
export const isWritten = ({ output }) => { const { name, date, time } = output?.fields ?? {}; return name?.outside === true && date?.type === "date" && time?.type === "time"; };
/** The moment of an hour of the company. */
export function momentOf(date, time, timeZone) {
  const said = Date.parse(`${date}T${time}:00Z`), shown = new Intl.DateTimeFormat("sv-SE", { timeZone, dateStyle: "short", timeStyle: "medium" }), there = at => Date.parse(shown.format(at).replace(" ", "T") + "Z");
  let at = said;
  for (let n = 0; n < 2; n++) at += said - there(at);
  return at;
}
const cut = (text, most) => { const all = typeof text === "string" ? bare(text).replace(/\s+/g, " ").trim() : ""; return !all ? null : all.length <= most ? all : all.slice(0, most - 1).replace(/[\uD800-\uDBFF]$/, "") + "…"; };
/** How what somebody wrote begins, without the line of its greeting: whole words, that are read between quotes. */
function wordsIn(text) {
  const all = bare((text ?? "").replace(/^\s*[^\n]{1,40}[:,]\s*\n\s*(?=\S)/u, "")).replace(/\s+/g, " ").trim();
  return !all ? null : all.length <= MAX_WORDS ? all : all.slice(0, MAX_WORDS - 1).replace(/[\uD800-\uDBFF]$/, "").replace(/[\s,;:]+\S*$/, "") + "…";
}
// In OikSys a sign can stand for a letter or separate two. Compare the agent's name separately to keep the l of «El agente».
const BRAND = new RegExp(["[o0]", "[i1l|!]", "k", "[s5$]", "y", "[s5$]"].join("[^\\p{L}\\p{N}]*"), "u");
function passesForOurs(text) {
  const name = sameLook(text);
  return BRAND.test(name) || /^(?:tu|mi)agente$|^elagentede/.test(name.replace(/[^\p{L}\p{N}]/gu, ""));
}
/** A name that somebody gave of themselves: one that could pass for something of ours, or that holds an address of mail, is no name. */
const nameIn = name => { const text = cut(name, 80); return text && !passesForOurs(text) ? claimed(text) : null; };

export class LeftWaiting extends AgentLook {
  #given = new Map(); // What each connection has read and may leave, by its mark.
  #ended = new Map(); // The mailboxes that ended a moment ago: what was being read from them is not kept.
  /** `key`: the one of the portal. The marks of what was read say nothing without it. */
  constructor(reads, { key, timeZone, now }) {
    super(reads, { id: LEAVE, dueno: HOME, purpose: T.agentHome.leaves });
    Object.assign(this, { timeZone, now, db: reads.context.db, may: searchRateLimit(now, 0.2) });
    this.key = createHmac("sha256", key).update(LEFT_SCHEMA).digest();
  }
  #mark(...what) { return createHmac("sha256", this.key).update(JSON.stringify(what)).digest("hex"); }
  #accountOf(person, app, box) { return this.#mark("account", person, app, box ?? null); }

  // ── While something is read ──
  /**
   * What a read gives, with the mark (`item`) of each thing that somebody wrote, if this person lets this agent leave it in Inicio. `in_home`: it is there already, or it was
   * done, and then it has no mark. In the transaction that ends the read. `began`: when it began, because a mailbox may have ended since.
   */
  async marked(tx, given, op, items, began) {
    if (!isWritten(op) || !items.length) return items;
    const [line] = await tx.query("SELECT 1 FROM oiksys_app_read_grants WHERE person_id=$1 AND connection_id=$2 AND generation=$3 AND operation=$4 AND stamp=$5", [given.person_id, given.connection_id, given.agents_generation, this.op.id, this.op.stamp]);
    if (!line || !(await programState(tx, HOME)).enabled) return items;
    const now = this.now(), app = INSTALLED.get(op.dueno);
    const all = items.map(({ written_outside: outside, ...row }) => {
      const { name = null, address = null, subject = null, text = null, where = null } = outside, box = row.mailbox ?? null;
      if (!name && !address) return null;
      const account = this.#accountOf(given.person_id, op.dueno, box), mark = this.#mark("item", given.person_id, op.dueno, box ?? where, row.date, row.time, address ?? name, op.output.fields.subject ? subject : text);
      return { mark, account, operation: op.id, who: nameIn(name), address: cut(address, 254), checked: cut(row.sender_check, 300), subject: cut(subject, 300), place: cut(app?.mcp ? where : box, 200), words: wordsIn(text), written_at: momentOf(row.date, row.time, this.timeZone) };
    });
    const known = new Map((await tx.query("SELECT mark, done_at, answered_at FROM oiksys_left_waiting WHERE person=$1 AND mark=ANY($2)", [given.person_id, all.filter(Boolean).map(({ mark }) => mark)])).map(row => [row.mark, row]));
    for (const [id, at] of this.#ended) if (now - at > HOUR) this.#ended.delete(id);
    for (const [id, one] of this.#given) if (one.until <= now) this.#given.delete(id);
    const seen = items.map((row, n) => {
      const one = all[n], there = one && known.get(one.mark);
      if (!one || this.#ended.get(one.account) >= began) return row;
      if (there && (there.done_at !== null || there.answered_at !== null)) return { ...row, in_home: "done" };
      const item = one.mark.slice(0, 12), id = given.connection_id + " " + item;
      // In a list the letters come without their text: what was read of it a moment before is as good.
      const words = one.words ?? this.#given.get(id)?.words ?? null;
      this.#given.delete(id);
      this.#given.set(id, { ...one, words, person: given.person_id, connection: given.connection_id, generation: given.agents_generation, until: now + GIVEN_FOR });
      return { ...row, item, ...(there ? { in_home: "waiting" } : {}) };
    });
    const own = [...this.#given].filter(([, one]) => one.connection === given.connection_id);
    for (const [id] of own.slice(0, Math.max(0, own.length - GIVEN_MOST))) this.#given.delete(id);
    return seen;
  }

  // ── The agent ──
  /** `waiting`: what waits for an answer of its person, `{ item, about, due }`. `answered`: what the agent has seen that they answered already. Each one has its own answer. */
  async leave(given) {
    const { waiting, answered } = leftIn(given);
    if (!this.may(given.person_id)) fail(429, "try_later");
    const now = this.now(), { permissions } = this.reads.context, person = given.person_id;
    await this.reads.active({ given });
    return this.db.tx(async tx => {
      await permissions.lock(tx);
      const { who, has } = await this.allowed(tx, given);
      await requireProgram(tx, HOME);
      await this.forget(tx, person);
      // Whether this connection may do that read now.
      const reads = async operation => { const op = this.reads.reads.get(operation); return Boolean(op && permitted(who, op) && has(op) && (await programState(tx, op.dueno)).enabled); };
      const rows = await tx.query("SELECT id, mark, operation, about, done_at, answered_at FROM oiksys_left_waiting WHERE person=$1 ORDER BY at, id", [person]), found = async item => {
        const one = this.#given.get(given.connection_id + " " + item);
        // What it may not read now, it may not leave either.
        return one && one.until > now && one.person === person && one.generation === given.agents_generation && await reads(one.operation) ? one : null;
      };
      const said = [];
      for (const item of answered) {
        const one = await found(item), row = one && rows.find(({ mark }) => mark === one.mark);
        if (row && row.done_at === null && row.answered_at === null) { await tx.run("UPDATE oiksys_left_waiting SET answered_at=$2 WHERE id=$1", [row.id, now]); row.answered_at = now; }
        said.push({ item, state: !one ? "unknown" : row ? "answered" : "not_there" });
      }
      for (const { item, about, due } of waiting) {
        const one = await found(item), row = one && rows.find(({ mark }) => mark === one.mark);
        const state = !one ? "unknown" : !row ? rows.filter(({ done_at: done, answered_at: over }) => done === null && over === null).length < MOST ? "left" : "full" : row.done_at === null && row.answered_at === null ? "waiting" : "done";
        // Nobody asks for an answer by a day before the one when they wrote.
        if (state === "left" && due && Date.parse(due + "T23:59:59Z") < Number(one.written_at)) fail(400, "invalid_request", { place: waiting.findIndex(({ item: which }) => which === item), reason: "day" });
        if (state === "left") {
          const id = randomUUID();
          await tx.run(`INSERT INTO oiksys_left_waiting (id, person, connection, generation, program, operation, account, mark, at, who, address, checked, subject, place, words, written_at, about, due)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)`, [id, person, given.connection_id, given.agents_generation, given.program, one.operation, one.account, one.mark, now, one.who, one.address, one.checked, one.subject, one.place, one.words, one.written_at, about, due]);
          rows.push({ id, mark: one.mark, operation: one.operation, about, done_at: null, answered_at: null });
        }
        said.push({ item, state });
      }
      this.reads.check({ given });
      await this.record(tx, given, [], []);
      // Which ones there are, so that it chooses when there is no room for one more. What another agent found where this one may not read is only a number: `about` is what somebody wrote there.
      const there = [];
      let others = 0;
      for (const { mark, operation, about, done_at: done, answered_at: over } of rows) if (done === null && over === null) { if (await reads(operation)) there.push({ item: mark.slice(0, 12), about }); else others++; }
      return { schema_version: LEFT_SCHEMA, items: said, waiting: there, others, limit: MOST };
    });
  }

  // ── Its person ──
  /** What is in the Inicio of this person: neither what is of an agent or of a line that they took away, nor of a program that they do not have any more, also before it is erased. */
  async list(person) {
    return this.reads.context.permissions.snapshot(async tx => {
      const who = await this.reads.context.permissions.person(person, tx), rows = await tx.query(`SELECT * FROM oiksys_left_waiting w WHERE person=$1 AND done_at IS NULL AND at>$2 AND ${LIVES} ORDER BY written_at, id`, [person, this.now() - WAITS_FOR]);
      return { schema_version: LEFT_SCHEMA, waiting: rows.filter(row => { const op = this.reads.reads.get(row.operation); return op && permitted(who, op) && !this.reads.context.cuts.has(row.connection, person); }).map(row => {
        const { dueno } = this.reads.reads.get(row.operation), { path, label, mcp, manifest } = INSTALLED.get(dueno);
        // Its way out knows where that mailbox or that program opens. Here there is no address of outside.
        const own = Boolean(mcp || manifest.servidor?.correo);
        return { id: row.id, app: { id: dueno, name: programs.get(dueno).label, opens: label, href: `/${path}/${own ? "_key/open" : ""}` }, who: row.who, address: row.address, checked: row.checked, subject: row.subject, place: row.place, words: row.words, written_at: iso(row.written_at),
          about: row.about, due: row.due, program: row.program, left_at: iso(row.at), answered: row.answered_at !== null };
      }) };
    });
  }
  /** «Hecho». Its words go, and only that it was done stays. Said twice, it is once. To anybody else it does not exist. */
  async done(person, id) {
    const [row] = await this.db.query(`UPDATE oiksys_left_waiting SET ${WIPED}, done_at=COALESCE(done_at, $3) WHERE id=$1 AND person=$2 RETURNING id`, [id, person, this.now()]);
    return row ? { done: true } : fail(404, "not_found");
  }

  // ── What goes by itself ──
  /** What nobody said anything of in seven days, what is of an agent or a line that its person took away, and in the end also that something was done. */
  async forget(tx, person = null) {
    const now = this.now(), mine = "($1::text IS NULL OR w.person=$1)";
    await tx.run(`DELETE FROM oiksys_left_waiting w WHERE ${mine} AND (done_at IS NULL AND NOT ${LIVES} OR done_at IS NULL AND answered_at IS NULL AND at<=$2 OR done_at<=$3)`, [person, now - WAITS_FOR, now - KNOWN_FOR]);
    await tx.run(`UPDATE oiksys_left_waiting w SET ${WIPED}, done_at=$2 WHERE ${mine} AND done_at IS NULL AND at<=$3`, [person, now, now - WAITS_FOR]);
  }
  prune() { return this.db.tx(tx => this.forget(tx)); }
  /** Somebody may have lost a program: in the transaction of a permission or a role. What was left from it goes in that step, so that giving it back brings no words back. */
  async lost(tx) {
    const people = new Map(), left = await tx.query("SELECT DISTINCT person, operation FROM oiksys_left_waiting WHERE done_at IS NULL ORDER BY person, operation");
    // Also what their agents have read and could still leave. Each person and read, once.
    for (const { person, operation } of new Map([...left, ...this.#given.values()].map(one => [one.person + " " + one.operation, one])).values()) {
      const op = this.reads.reads.get(operation);
      if (!people.has(person)) people.set(person, await this.reads.context.permissions.person(person, tx));
      if (!op || permitted(people.get(person), op)) continue;
      this.#drop(one => one.person === person && one.operation === operation);
      await tx.run("DELETE FROM oiksys_left_waiting WHERE person=$1 AND operation=$2 AND done_at IS NULL", [person, operation]);
    }
  }
  #drop(which) { for (const [id, one] of this.#given) if (which(one)) this.#given.delete(id); }
  /** In the transaction that takes a line away from a connection: what it left with it goes, and also what it has read and could still leave. */
  async taken(tx, person, connection) {
    this.#drop(one => one.connection === connection);
    await this.forget(tx, person);
  }
  /** That connection is over: what waits of it goes at once. */
  async over(connection) {
    this.#drop(one => one.connection === connection);
    await this.db.run("DELETE FROM oiksys_left_waiting WHERE connection=$1 AND done_at IS NULL", [connection]);
  }
  /** The mailbox `address` is not connected any more for this person: nothing of it stays, not even that something of it was done. `by`: the application that keeps it. */
  async mailGone({ person_id: person, address, at }, by) {
    const account = this.#accountOf(person, by, address);
    this.#ended.set(account, this.now());
    this.#drop(one => one.account === account);
    await this.db.run("DELETE FROM oiksys_left_waiting WHERE person=$1 AND account=$2 AND at<=$3", [person, account, at]);
  }
}
const WIPED = "who=NULL, address=NULL, checked=NULL, subject=NULL, place=NULL, words=NULL, written_at=NULL, about=NULL, due=NULL";
// Its agent still has the line to leave it and the one of what it read, whatever version of its program it was.
const LIVES = `(EXISTS (SELECT 1 FROM oiksys_users u WHERE u.id=w.person AND u.status='active' AND u.agents_generation=w.generation)
  AND (SELECT count(*) FROM oiksys_app_read_grants g WHERE g.person_id=w.person AND g.connection_id=w.connection AND g.generation=w.generation AND g.operation IN ('${LEAVE}', w.operation))=2)`;

// An address in the line of an agent may come from whoever wrote the letter, also without its beginning: any word with a dot and letters after it, as the name of a file.
const ADDRESS = /https?:|www\.|:\/\/|@|[\p{L}\p{N}_-][.\u3002]\p{L}{2}/iu;
const itemOf = item => typeof item === "string" && /^[0-9a-f]{12}$/.test(item) ? item : invalid();
/** What the agent sends. The refusal says which one is wrong, so that it corrects that one. */
function leftIn({ waiting, answered }) {
  const lists = [waiting, answered];
  if (!lists.every(Array.isArray) || !(waiting.length + answered.length) || lists.some(({ length }) => length > 20)) invalid();
  return { answered: answered.map(itemOf), waiting: waiting.map((one, place) => {
    let about;
    try { exactly(one, ["item", "about", "due"]); about = written(one.about, MAX_ABOUT, ""); } catch { return fail(400, "invalid_request", { place }); }
    if (ADDRESS.test(about.normalize("NFKC"))) fail(400, "invalid_request", { place, reason: "address" });
    if (one.due !== null && !realDay(one.due)) fail(400, "invalid_request", { place, reason: "day" });
    return { item: itemOf(one.item), about, due: one.due };
  }) };
}
export const leftRoute = path => path === LEFT;
/** As `handleContext`. */
export async function handleLeft(store, { search, method, body, identity, personId }) {
  if (!store) fail(404, "not_found");
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  if (!["GET", "POST"].includes(method)) fail(405, "method_not_allowed");
  const person = await personId() ?? fail(403, "forbidden");
  if (method === "GET") return store.list(person);
  const sent = await body() ?? {};
  exactly(sent, ["id", "done"]);
  return typeof sent.id === "string" && UUID.test(sent.id) && sent.done === true ? store.done(person, sent.id.toLowerCase()) : invalid();
}
