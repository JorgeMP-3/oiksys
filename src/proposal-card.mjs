// A proposal as it was left by its person (oiksys.proposal-card.v1). The record, including the one for administrators,
// has no words. Read these from the proposal itself, never from a second copy, and only while all of it is still in sight.
import { WITHDRAWN } from "./change-of-agent.mjs";
import { fail } from "./context.mjs";
import { letterNow } from "./first-letter.mjs";

const schema_version = "oiksys.proposal-card.v1";
const hidden = () => fail(404, "not_found");

// Only the words on the card. In particular a corrected letter can have the earlier subject in items and earlier words in before.
function partOf(part, client) {
  const { reply, letter, message, items, text, without } = JSON.parse(part.shown);
  const outcome = part.outcome ? JSON.parse(part.outcome) : [];
  const result = n => outcome[n] === "none" && !["done", "stopped"].includes(part.state) ? null : outcome[n] ?? null;
  if (letter || reply) return { to: (letter ?? reply).to, name: letter?.contact?.name, text, result: result(0) };
  if (message) {
    const { place, where, account, from, adds } = message;
    return { message: { place, where, account, from, adds }, text, result: result(0) };
  }
  if (!client || items?.length !== part.things) hidden();
  return { client: { id: client.id, name: client.name }, text, without,
    items: items.map(({ title, who, labels, due, was, notes }, n) => ({ title, who, labels, due, was, notes, result: result(n) })) };
}

/** Without id, just the identifiers for the arrows. The same checks run again when opening one, in one snapshot with its words.
 * Check every client named, including a source that is not itself changed. Each operation has one set of clients for the whole read. */
export async function proposalCards(store, tx, { person, looking, id, waiting, day, week }) {
  const rows = await tx.query(`SELECT * FROM oiksys_proposals WHERE person_id=$1 AND ($2::uuid IS NULL OR id=$2) AND subject IS NOT NULL
    AND (result='approved' OR result='prepared' AND made>$3 OR result='ended' AND ended>$4)`, [person, id, day, week]);
  const parts = Map.groupBy(await tx.query(`SELECT proposal_id, client_id, things, state, outcome, reason, shown IS NOT NULL AS kept,
      CASE WHEN $2 THEN shown END AS shown, CASE WHEN client_id IS NULL THEN shown::jsonb->'letter' END AS letter
    FROM oiksys_proposal_parts WHERE proposal_id=ANY($1) ORDER BY proposal_id, n`, [rows.map(row => row.id), id !== null]), part => part.proposal_id);
  const available = [], clients = new Map(), people = [...new Set([person, looking])];
  for (const row of rows) {
    const op = store.reads.actions.get(row.operation), all = parts.get(row.id);
    if (!op || !all?.length || all.some(part => !part.kept || ["has_key", "mailbox_gone", WITHDRAWN].includes(part.reason))) continue;
    if (row.result === "prepared" && !await waiting(row)) continue;
    const named = JSON.parse(row.named);
    let visible = null;
    for (const who of people) {
      const sees = await store.still(tx, who, op, named, true, clients);
      if (sees.size !== named.length || all.some(part => part.client_id !== null && !sees.has(part.client_id))) { visible = null; break; }
      const letter = all[0].letter;
      if (letter?.contact && (await letterNow(tx, store.permissions, who, letter)).why === "client") { visible = null; break; }
      visible = sees;
    }
    if (!visible) continue;
    if (!id) { available.push(row.id); continue; }
    // A withdrawn yes or a new question clears that answer. An end date by itself does not mean that anybody answered.
    const [last] = await tx.query(`SELECT event FROM oiksys_proposal_log WHERE proposal_id=$1 AND part_id IS NULL
      AND event IN ('approved','undone','asked','discarded') ORDER BY id DESC LIMIT 1`, [id]);
    const decision = last?.event === "approved" ? "yes" : last?.event === "discarded" ? "no" : "unanswered";
    return { schema_version, id: row.id, operation: row.operation, subject: row.subject, decision,
      parts: all.map(part => partOf(part, visible.get(part.client_id))) };
  }
  return id ? hidden() : { schema_version, available };
}
