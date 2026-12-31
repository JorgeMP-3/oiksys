// The portal names the contacts. Slack, independently, identifies its members and the authors.
import { beginning } from "../mail-out/recent.mjs";
import { start } from "../mail-out/letter.mjs";
import { Failure } from "./failure.mjs";

const user = id => typeof id === "string" && /^[UW][A-Z0-9]{2,30}$/.test(id);
const email = value => typeof value === "string" && /^[!-~]+@[!-~]+$/.test(value) ? value.toLowerCase() : "";
const unknown = () => { throw new Failure("unreachable"); };

/** No inference from display names, quoted headers, authorship of an old message or a list of IDs without profiles. */
export function withMembers(account, contacts, roster) {
  if (!user(account) || !Array.isArray(roster?.members) || roster.has_more || roster.next_cursor || roster.response_metadata?.next_cursor) unknown();
  const seen = new Set(), people = new Map();
  for (const member of roster.members) {
    if (member?.deleted === true || member?.is_bot === true) continue;
    const id = member?.id;
    if (!user(id) || seen.has(id)) unknown();
    seen.add(id);
    if (id === account) continue;
    const address = email(member.profile?.email ?? member.email);
    if (!address) unknown();
    const names = contacts.filter(one => email(one.email) === address).map(one => one.name);
    if (names.length) people.set(id, names);
  }
  if (!seen.has(account)) unknown();
  const all = [...new Set([...people.values()].flat())];
  return who => who === account ? all : people.get(who);
}

export function fromChannel({ place, account, names, rows, more, since, now, momentOf }) {
  const messages = [], opens = { href: "https://slack.com/app_redirect?channel=" + place.id, exact: false, program: "Slack" };
  for (const row of rows) {
    const at = momentOf(row.at);
    if (at === null) unknown();
    const people = names(row.who);
    if (!people?.length || at < since || at > now) continue;
    messages.push({ at: new Date(at).toISOString(), mine: row.who === account, people, about: "#" + place.name, text: beginning(row.text) ?? "", opens });
  }
  messages.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return { messages: messages.slice(0, 5), status: more && messages.length < 5 ? "incomplete" : "complete" };
}

export function forAgent(client, { messages, status }, when) {
  return { operation: "slack.recent@1", status, items: messages.map(({ at, mine, people, about, text, opens }) => ({
    client: { id: client }, ...when(Date.parse(at)), direction: mine ? "sent" : "received", contact: start(people.join(", "), 200),
    where: about, text: text || null, open: opens.href,
  })) };
}
