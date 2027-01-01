// The requests, for the agent of a person (oiksys.requests.v1, «For the agent of a person»). It asks, reads, says something and drafts by the
// rules of requests.mjs, with less than its person has: what it asks or says waits until they send it, and nothing here sends, approves,
// throws a draft away or deletes, nor is there a way to say it. So two agents that answer each other for ever send nothing.
import { randomUUID } from "node:crypto";
import { LINES, agentDoor, connected, fail, invalid, iso, written } from "./context.mjs";
import { ASKED_BACK, KIND, LAST, MAX_MESSAGE, MESSAGES, PREPARED, READS, REQUESTS_SCHEMA, byName, orNull, sameWords, uuid } from "./requests.mjs";

const SHOWN_WAITING = 20;
const LINE = ["id", "kind", "state", "client", "area", "asked_by", "asked_at", "drafted_by", "drafted_at", "turn", "prepared_message"];
/** Without the words of the question nor of what was said: they are read one at a time. */
const line = request => ({ ...Object.fromEntries(LINE.map(key => [key, request[key]])), last: request.last && { by: request.last.by, at: request.last.at } });

export class AgentRequests {
  /** requests: the RequestStore, which decides. */
  constructor(requests) { this.requests = requests; this.db = requests.db; this.permissions = requests.permissions; this.context = requests.context; }

  /** Whoever the agent acts for. Never as an owner: that only lets them delete. */
  async me(tx, given, writes = false) {
    const id = await this.context.holder(tx, given);
    if (writes && !await this.mayWrite(tx, id)) fail(403, "agent_only_reads");
    return { id, owner: false, agent: given };
  }
  async mayWrite(tx, id) { return (await this.permissions.check(id, "mcp", "editar", null, tx)).permitido === true; }
  /** One at a time for each person, as in the portal, and in a queue apart: an agent asks many times without anybody deciding it, and its
   * person does not wait for it. */
  turn(given, work) { return this.requests.turns.own("agent " + given.person_id.toLowerCase(), work); }
  few(work) { return this.requests.turns.few(work); }
  /** Who else sees a client, for whoever already reads it here (context.mjs), or null. */
  seenBy = async (tx, person, clientId) => { const others = await this.requests.colleagues(tx, person, clientId); return others && byName(others); };
  /** A write, under the lock. `ahead`: who is in the area, read before it. `work` gives what it answers, or the refusal that it recorded. */
  write(given, ahead, work) {
    return this.turn(given, async () => {
      // Who may not write is refused without reading the area first, which would also say in the time whether the client is theirs.
      const before = await ahead({ id: given.person_id.toLowerCase(), first: tx => this.me(tx, given, true) });
      const { refused, ...done } = await this.db.tx(async tx => {
        await this.permissions.lock(tx);
        return work(tx, { ...await this.me(tx, given, true), ahead: before });
      });
      if (refused) fail(409, refused, done);
      return { schema_version: REQUESTS_SCHEMA, ...done };
    });
  }
  /** A request as its agent gets it, with the text it is about. `one` says what the person may do in the portal, and it is not what their agent may.
   * What it gives is written down here: the texts of the client and, unless it was asked, said or drafted just now, that it was read. */
  async given(tx, me, { may, review, to_send, ...request }, { writes = true, wrote = false } = {}) {
    const [about] = request.about ? await this.context.texts(tx, request.client.id, request.about) : [];
    const texts = [about?.view, request.draft?.source?.text, request.answer?.text].filter(Boolean);
    if (!wrote) await this.requests.log(tx, me, request.id, "read");
    if (texts.length) await this.context.record(tx, me.id, me.agent, request.client.id, texts);
    return { ...request, about_text: about?.view ?? null, may_message: writes && may.write, may_draft: writes && may.draft && (request.drafted_by === null || request.drafted_by.id === me.id) };
  }

  async areas(given) {
    return this.turn(given, () => this.few(async () => {
      const { id } = await this.permissions.snapshot(tx => this.me(tx, given)), { areas } = await this.requests.areasFor({ id }, given.client_id);
      return { schema_version: REQUESTS_SCHEMA, areas: areas.map(({ id, name }) => ({ id, name })) };
    }));
  }

  /** What this person asked that area about that client and has no answer yet, also by hand, and what their agents prepared and they have not sent. */
  async waitingThere(tx, me, { client_id: clientId, area }) {
    return tx.query(`SELECT id, kind, question, about, asked_at, draft_id FROM oiksys_requests WHERE asked_by=$1 AND client_id=$2 AND area=$3 AND kind = ANY($4)
      AND deleted_at IS NULL AND answered_by IS NULL ORDER BY asked_at DESC, id`, [me.id, clientId, area, [KIND, PREPARED]]);
  }
  async ask(given, { another, ...change }) {
    /** What there is already: the same question or, unless this is another matter, the others that wait there. The same words go first: a call that is
     * repeated never makes a second one, whatever else it says. */
    const there = async (tx, me) => {
      await this.context.access(tx, me.id, change.client_id);
      const waiting = await this.waitingThere(tx, me, change), same = waiting.find(one => one.question === change.question && one.about === change.about);
      return { same, others: same || another ? [] : waiting };
    };
    const ahead = me => this.requests.ahead(me, async tx => { if ((await there(tx, me)).others.length) fail(409, "already_waiting"); return { clientId: change.client_id, area: change.area }; });
    return this.write(given, ahead, async (tx, me) => {
      const { same, others } = await there(tx, me);
      if (others.length) {
        const shown = others.slice(0, SHOWN_WAITING);
        for (const one of shown) await this.requests.log(tx, me, one.id, "read");
        return { refused: "already_waiting", more_requests: others.length - shown.length, requests: shown.map(one =>
          ({ id: one.id, question: one.question, asked_at: iso(one.asked_at), state: one.kind === PREPARED ? "prepared" : one.draft_id ? "drafted" : "waiting" })) };
      }
      const request = same ? await this.requests.one(tx, me, same.id) : await this.requests.ask(tx, me, randomUUID(), change);
      return { request: await this.given(tx, me, request, { wrote: !same }) };
    });
  }
  async draft(given, id, change) {
    return this.write(given, me => this.requests.aheadOfDraft(me, id), async (tx, me) => {
      const { row, may } = await this.requests.open(tx, me, id), own = row.drafted_by === me.id;
      if (may.drafts && row.draft_id !== null && !own) fail(409, "drafted_by_another");
      const saved = await this.requests.draft(tx, me, id, change);
      const request = await this.given(tx, me, saved, { wrote: saved.draft.id !== row.draft_id });
      return { request, replaced: own && !sameWords(row, change) ? { title: row.draft_title, text: row.draft_text } : null };
    });
  }

  /** Prepares what this person will say, if they send it. `replaces`: the one that their agents had prepared there, whose place it takes. */
  async message(given, id, { message_id: replaces, text }) {
    return this.write(given, me => this.requests.aheadOfDraft(me, id), async (tx, me) => {
      const { row } = await this.requests.open(tx, me, id), { last, prepared } = await this.requests.said(tx, me, id), position = (last?.position ?? 0) + 1;
      const gives = async (wrote, replaced = null) => ({ request: await this.given(tx, me, await this.requests.one(tx, me, id), { wrote }), replaced });
      if (row.kind === PREPARED) fail(409, "not_sent");
      if (row.answered_by) fail(409, "already_answered");
      if (prepared?.body === text) return gives(false);
      if (prepared && prepared.id !== replaces) {
        await this.requests.log(tx, me, id, "read");
        return { refused: "message_waiting", message: { id: prepared.id, text: prepared.body, at: iso(prepared.at) } };
      }
      if (position > MESSAGES) fail(409, "conversation_full");
      await this.requests.withinDay(tx, me);
      // The one before stays without its words: a page that still has it in front does not send it.
      if (prepared) await tx.run("UPDATE oiksys_request_messages SET body=NULL WHERE id=$1", [prepared.id]);
      await tx.run("INSERT INTO oiksys_request_messages (id, request_id, person, body, position, sent, connection, program, at) VALUES ($1, $2, $3, $4, $5, false, $6, $7, $8)",
        [randomUUID(), id, me.id, text, position, me.agent.connection_id, me.agent.program, this.requests.now()]);
      await this.requests.log(tx, me, id, "prepared_message");
      return gives(true, prepared && { text: prepared.body });
    });
  }

  /** One request. What is given is written down in the same transaction. */
  async read(given, id) {
    return this.turn(given, () => this.few(() => this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const me = await this.me(tx, given), request = await this.requests.one(tx, me, id);
      return { schema_version: REQUESTS_SCHEMA, request: await this.given(tx, me, request, { writes: await this.mayWrite(tx, me.id) }) };
    })));
  }
  async list(given) {
    return this.turn(given, async () => {
      const { mine, more_mine, to_answer, more_to_answer, to_send, more_to_send, to_reply, more_to_reply } = await this.requests.list({ id: given.person_id.toLowerCase() });
      await this.db.tx(async tx => this.requests.log(tx, await this.me(tx, given), null, "listed"));
      return { schema_version: REQUESTS_SCHEMA, mine: mine.map(line), more_mine, to_answer: to_answer.map(line), more_to_answer, to_send: to_send.map(line), more_to_send, to_reply: to_reply.map(line), more_to_reply };
    });
  }
  /** How many questions wait for this person and their agent can help with: a draft that they may write, or what they were asked back. Only the number. */
  async waiting(given) {
    return this.permissions.snapshot(async tx => {
      const me = await this.me(tx, given), role = await this.requests.role(tx, me.id), answer = waiting => ({ schema_version: REQUESTS_SCHEMA, waiting });
      if (!await this.mayWrite(tx, me.id)) return answer(0);
      const [listed, reads, edits] = await this.permissions.reaches(me.id, [["clientes", "leer"], ["context", "leer"], ["context", "editar"]], tx), theirs = [...listed].filter(id => reads.has(id));
      const [{ n }] = await tx.query(`SELECT count(*)::int AS n FROM oiksys_requests r ${LAST} WHERE r.kind=$3 AND r.deleted_at IS NULL AND r.answered_by IS NULL
        AND (r.area=$1 AND r.asked_by<>$2 AND r.client_id = ANY($4) AND r.draft_id IS NULL AND (${ASKED_BACK}) IS NOT TRUE OR r.asked_by=$2 AND r.client_id = ANY($5) AND ${ASKED_BACK})`,
        [role, me.id, KIND, theirs.filter(id => edits.has(id)), theirs]);
      return answer(n);
    });
  }
}

/** What each action takes besides the connection, and what it does. */
const ACTIONS = {
  areas: [["client_id"], (store, given) => typeof given.client_id === "string" ? store.areas(given) : invalid()],
  ask: [["client_id", "area", "question", "about", "another"], (store, given, { client_id, area, question, about, another }) =>
    typeof another === "boolean" ? store.ask(given, { ...READS.ask({ client_id, area, question, about }), another }) : invalid()],
  list: [[], (store, given) => store.list(given)],
  read: [["id"], (store, given) => store.read(given, uuid(given.id))],
  draft: [["id", "draft_id", "title", "text"], (store, given, { id, draft_id, title, text, source = null }) => store.draft(given, uuid(id), READS.draft({ draft_id, title, text, source }))],
  message: [["id", "message_id", "text"], (store, given, { id, message_id, text }) => store.message(given, uuid(id), { message_id: orNull(message_id), text: written(text, MAX_MESSAGE, LINES) })],
  waiting: [[], (store, given) => store.waiting(given)],
};
const ROUTE = /^\/internal\/requests\/v1\/([a-z]+)$/;
/** As createContextService, with a scope of its own. store: the AgentRequests. */
export const createRequestsService = ({ store, ...door }) => agentDoor({ ...door, scope: "requests:agent", most: 16_384, routes: path => {
  const name = ROUTE.exec(path)?.[1];
  if (!name || !Object.hasOwn(ACTIONS, name)) return null;
  const [fields, does] = ACTIONS[name];
  return body => {
    const optional = name === "draft" && body?.source !== undefined ? ["source"] : [];
    const given = connected(body, ...fields, ...optional);
    return does(store, given, given);
  };
} });
