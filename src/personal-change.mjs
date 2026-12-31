// A change of a person and of no client (docs/contracts/oiksys-proposals-v1.md#a-personal-change). That a card says `por_cliente: false` is enough for three
// things: it has no client, its words are the ones of its person, who can correct them with the yes, and it is never asked for twice.
// Here is what each one takes from the agent and shows to its person: the reply to a letter, a new letter (first-letter.mjs), a message in a program with an MCP
// of its own, and a message to somebody of the company by its bot.
import { exact } from "./app-read-schema.mjs";
import { version } from "./app-reads.mjs";
import { legible } from "./characters.mjs";
import { fail, invalid } from "./context.mjs";
import { firstLetter, WRITE } from "./first-letter.mjs";
import { REPLY, replyInput, replyOf, replyText } from "./mail-reply.mjs";

const line = (value, most) => typeof value === "string" && value.length <= most && legible(value) && !/\p{Cf}/u.test(value);

const reply = {
  input: replyInput,
  // What the program hears of it from the portal, and never from the agent.
  asks: ({ ref }) => ({ ref }),
  prepared: replyOf,
  digest: (op, part, { text }) => version([op.id, part.items[0].seal.stamp, text]),
  approve(op, { reply: shown }, seal) {
    if (op?.smtp !== 465 || !shown?.ready) fail(409, "send_not_connected");
    if (seal.received_at !== shown.received_at) fail(409, "changed");
  },
};

const message = {
  input(input) {
    if (!exact(input, ["where", "text"]) || !line(input.where, 200)) invalid();
    return { where: input.where, text: replyText(input.text) };
  },
  asks: ({ where }) => ({ where }),
  /** `target` is the place, that only the way out can read. */
  prepared(body, { text }, op) {
    if (!exact(body, ["account", "where", "target"]) || body.account !== null && !line(body.account, 200) || !line(body.where, 200)
      || typeof body.target !== "string" || !/^[A-Za-z0-9_-]{1,2000}$/.test(body.target)) fail(503, "unavailable");
    const { account, where } = body, { place, everybody, somebody, adds } = op.outsideMcp;
    return { subject: where, parts: [{ client: { id: null }, do: {}, text, without: [], message: { program: op.app, account, place, where, everybody, ...(somebody ? { somebody } : {}), ...(adds ? { adds } : {}) },
      items: [{ title: where, who: [], due: null, labels: [], seal: body }] }] };
  },
  digest: (op, part, { text }) => version([op.id, part.message.where, text]),
  approve() {},
};

const toPerson = {
  input(input) {
    if (!exact(input, ["to", "text"]) || !line(input.to, 200)) invalid();
    return { to: input.to, text: replyText(input.text) };
  },
  /** Whoever is named is looked for in the portal (proposals.mjs), and the way out only hears who they are, or that they are nobody. */
  names: ({ to }) => to,
  asks: (input, { to }) => ({ to: to?.id ?? null }),
  prepared(body, { text }, op, { to, from }) {
    if (!exact(body, ["linked"]) || body.linked !== true) fail(503, "unavailable");
    return { subject: to.name, parts: [{ client: { id: null }, do: {}, text, without: [], people: [to.id], message: { program: op.app, from, account: null, place: "Para", where: to.name, everybody: [] },
      items: [{ title: to.name, who: [{ name: to.name, person: to.id }], due: null, labels: [], seal: { to: to.id, name: to.name, from } }] }] };
  },
  digest: (op, part, { text }) => version([op.id, part.items[0].seal.to, text]),
  approve() {},
};

/** The words with the yes, as they will leave. `everybody`: their person has read that they call everybody in that place, or somebody. A page that did not say it cannot send them. */
export function wordsOf(op, { message: shown }, given, everybody) {
  const text = replyText(given), folded = one => one.normalize("NFKC").toLowerCase();
  if (text.length > op.input.text.maxLength) invalid();
  if (!everybody && [...shown?.everybody ?? [], ...shown?.somebody ?? []].some(word => folded(text).includes(folded(word)))) fail(409, "calls_everybody");
  return text;
}
/** How this change is personal, or null: it is of one or more clients. */
export const personalOf = op => (op?.por_cliente !== false ? null : op.id === REPLY ? reply : op.id === WRITE ? firstLetter : op.bot ? toPerson : message);
