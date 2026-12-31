// A letter that is not an answer (docs/contracts/oiksys-mail-v1.md, «Writing first»). The agent says who it is for, as its person says it, and never an
// address: OikSys has it in the card of a client that this person sees, or in a letter that they received. Its person reads the whole address and who that is.
import { clientCalled, exact } from "./app-read-schema.mjs";
import { version } from "./app-reads.mjs";
import { legible } from "./characters.mjs";
import { fail, written } from "./context.mjs";
import { apart, canLeave, mailAddress, replyText } from "./mail-reply.mjs";
import { UUID } from "./roles.mjs";
import { sameLook } from "./same-look.mjs";

export const WRITE = "mail.write@1", SUBJECT = 200;
const wrong = field => fail(400, "invalid_request", { field });
const good = (field, read) => { try { return read(); } catch { return wrong(field); } };
/** It travels in a header: one line, and nothing that a screen does not draw. */
export const subjectText = given => good("subject", () => written(typeof given === "string" ? given.replaceAll("\t", " ") : given, SUBJECT, ""));

/** Who it is for is one of two: a contact by their name, with the client if it helps, or whoever wrote one letter. */
export function letterInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) wrong("input");
  const given = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== null));
  for (const name of Object.keys(given)) if (!["to", "client", "ref", "subject", "text"].includes(name)) wrong(name);
  const { to, client, ref } = given, line = name => good(name, () => written(given[name], 200, ""));
  if ((to === undefined) === (ref === undefined)) wrong("to");
  // An address is written by the person, in their mailbox.
  if (to !== undefined && (typeof to !== "string" || to.normalize("NFKC").includes("@"))) wrong("to");
  if (ref !== undefined && (typeof ref !== "string" || !/^[a-zA-Z0-9_-]{1,1000}$/.test(ref))) wrong("ref");
  if (client !== undefined && to === undefined) wrong("client");
  return { ...(to === undefined ? { ref } : { to: line("to"), ...(client === undefined ? {} : { client: line("client") }) }),
    subject: subjectText(given.subject), text: good("text", () => replyText(given.text)) };
}

/** The clients that this person sees now, as everywhere where an agent asks. */
async function clientsOf(tx, permissions, person) {
  const [seen] = await permissions.reaches(person, [["clientes", "leer"]], tx);
  return tx.query("SELECT id, name FROM oiksys_clients WHERE state='active' AND id = ANY($1) ORDER BY id", [[...seen]]);
}
// The words of a name. A sign beside one is no part of it: «Inés» is in «Inés, la del obrador», in «Inés/Marta» and in «Lumbre (Inés)».
const said = name => name.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
/** The clients that could be the one that was said: the one that is called like that or, if none is, each one with those whole words in its name. */
function clientsCalled(clients, given) {
  const one = clientCalled(clients, given), asked = said(given), whole = one ? [one] : clients.filter(({ name }) => said(name) === asked);
  return whole.length || asked.length < 3 ? whole : clients.filter(({ name }) => ` ${said(name)} `.includes(` ${asked} `));
}
/** The contacts of these clients, each with the name of its own. */
async function contactsOf(tx, clients) {
  const names = new Map(clients.map(({ id, name }) => [id, name]));
  return (await tx.query("SELECT id, version, client_id, name, role, email FROM oiksys_client_contacts WHERE client_id = ANY($1) ORDER BY lower(name), id", [[...names.keys()]])).map(row => ({ ...row, client: names.get(row.client_id) }));
}
/** With those whole words in the name. */
const called = (rows, asked) => rows.filter(row => ` ${said(row.name)} `.includes(` ${asked} `));
/** With words that begin like the ones that were said. One or two letters say nothing. */
function almost(rows, asked) {
  const words = asked.split(" ").filter(word => word.length > 2);
  return words.length ? rows.filter(row => { const own = said(row.name).split(" "); return words.every(word => own.some(one => one.startsWith(word))); }) : [];
}
/** Who could be meant by a name that is of nobody in the company: a contact who can be written to, of a client that this person sees, called like that or almost. */
export async function contactsLike(tx, permissions, person, name) {
  const rows = (await contactsOf(tx, await clientsOf(tx, permissions, person))).filter(({ email }) => mailAddress(email)), asked = said(name), whole = asked.length < 3 ? [] : called(rows, asked);
  return whole.length ? whole : almost(rows, asked);
}
/**
 * The contact that is called like that, `{ contact }`, or `{ why }`. Whole words of the name are enough, without accents or capitals. Two that could be are
 * `several`, also when one of them has exactly that name: only with their client said is that one meant. Half of the name of two clients is said of both. Nobody, one of a client that this person does not
 * see, a client that is not there and one without an address that can be written to are the same `no_contact`. When nobody is called like that and somebody is almost, as with «Juli» for «Julia», it is
 * `perhaps`. With both goes `found`: whoever it could be, each with its client, so that they can be asked which.
 */
export async function contactCalled(tx, permissions, person, { to, client }) {
  const clients = await clientsOf(tx, permissions, person), of = client === undefined ? clients : clientsCalled(clients, client), rows = await contactsOf(tx, of);
  const asked = said(to), whole = rows.filter(row => said(row.name) === asked), some = asked.length < 3 ? whole : called(rows, asked);
  const [one, ...more] = !asked ? [] : client !== undefined && of.length === 1 && whole.length ? whole : some;
  if (!one) { const found = almost(rows, asked).filter(({ email }) => mailAddress(email)); return found.length ? { why: "perhaps", found } : { why: "no_contact" }; }
  // Another one whose name nobody can tell from this one on a screen counts as called the same.
  const alike = rows.filter(row => row !== one && !more.includes(row) && sameLook(row.name) === sameLook(one.name));
  if (more.length || alike.length) return { why: "several", found: [one, ...more, ...alike] };
  if (!mailAddress(one.email)) return { why: "no_contact" };
  const { id, name } = clients.find(row => row.id === one.client_id);
  return { contact: { id: one.id, name: one.name, role: one.role, email: one.email, client: { id, name } } };
}

/** What the way out says that it would send, and from which mailbox. The address of a contact is the one that it was given. */
export function letterOf(body, input, op, { contact }) {
  const { rest, own } = apart(body);
  const day = value => typeof value === "string" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
  if (!exact(rest, ["from", "to", "name", "check", "received_at", "stamp", "send"]) || !mailAddress(body.from) || !mailAddress(body.to)
    || !(contact ? body.to === contact.email && [body.name, body.check, body.received_at].every(one => one === null)
      : (body.name === null || typeof body.name === "string" && body.name.length <= 200) && ["passed", "failed", "unknown"].includes(body.check) && day(body.received_at))
    || typeof body.stamp !== "string" || !/^[a-f0-9]{64}$/.test(body.stamp)
    || body.send !== null && (typeof body.send !== "string" || !UUID.test(body.send))) fail(503, "unavailable");
  canLeave(body);
  const { from, to, check, received_at } = body, { subject, text, ref = null } = input;
  const letter = { from, to, contact: contact ? { id: contact.id, name: contact.name, role: contact.role, client: contact.client } : null,
    // A name that cannot be read as it is, is none. The address is what counts.
    wrote: contact ? null : { name: body.name && legible(body.name) ? body.name : null, check, received_at }, ...own, ready: body.send !== null };
  return { subject, parts: [{ client: { id: null }, do: {}, text, without: [], letter, items: [{ title: to, who: [], due: null, labels: [], seal: { ...body, ref } }] }] };
}

/**
 * The same letter as it is now, with `why` it cannot go any more: the `contact` is not there or has another name or address, or this person does not see
 * that `client`. Of one who wrote, `known` is the contact of a client that they see who has that address, with the others who have the same one in `also`.
 */
export async function letterNow(tx, permissions, person, { contact, wrote, ...letter }) {
  const clients = await clientsOf(tx, permissions, person), of = id => clients.find(client => client.id === id);
  if (contact) {
    const client = of(contact.client.id);
    if (!client) return { from: letter.from, to: null, contact: null, wrote: null, ready: false, why: "client" };
    const [row] = await tx.query("SELECT name, role, email FROM oiksys_client_contacts WHERE id=$1 AND client_id=$2", [contact.id, client.id]);
    const same = row?.name === contact.name && row.email === letter.to;
    return { ...letter, contact: { name: contact.name, role: same ? row.role : contact.role, client }, wrote: null, why: same ? null : "contact" };
  }
  const rows = await tx.query("SELECT name, client_id FROM oiksys_client_contacts WHERE lower(email)=lower($1) AND client_id = ANY($2) ORDER BY name, id LIMIT 20", [letter.to, clients.map(({ id }) => id)]);
  const [known, ...also] = rows.map(row => ({ name: row.name, client: of(row.client_id) }));
  return { ...letter, contact: null, wrote: { ...wrote, known: known ? { ...known, also } : null }, why: null };
}

/** When a letter with these same words went to that address, `{ state, at }`: `sent`, or `maybe` if nobody knows whether it left. Of one that was read only its `digest` is left, and that is enough. */
export async function repeatOf(tx, { person_id: person, digest }) {
  const [last] = await tx.query(`SELECT l.ended, p.outcome FROM oiksys_proposals l JOIN oiksys_proposal_parts p ON p.proposal_id=l.id WHERE l.person_id=$1 AND l.operation=$2 AND l.digest=$3 AND l.result='ended'
    AND p.outcome IN ('["done"]','["unknown"]') ORDER BY p.outcome, l.ended DESC LIMIT 1`, [person, WRITE, digest]);
  return last ? { state: last.outcome === '["done"]' ? "sent" : "maybe", at: new Date(Number(last.ended)).toISOString() } : null;
}

/** As a kind of personal change (personal-change.mjs). `finds`: who it is for is looked for in the portal before the program hears of it. */
export const firstLetter = {
  input: letterInput,
  finds: contactCalled,
  asks: ({ ref }, { contact }) => (contact ? { to: contact.email } : { ref }),
  prepared: letterOf,
  // Two letters to the same person are two. The same one is not prepared twice, whether they were called by their name or by a letter of theirs.
  digest: (op, { letter: { to } }, { subject, text }) => version([op.id, to.toLowerCase(), subject, text]),
  approve(op, { letter }) {
    if (letter?.why) fail(409, "changed");
    if (op?.smtp !== 465 || !letter?.ready) fail(409, "send_not_connected");
  },
  subject: subjectText,
};
