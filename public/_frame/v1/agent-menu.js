// The same personal record as Mi perfil. A read or request is the last of its daily group. A proposal is dated
// when the agent made it, never by somebody else's later decision. No contents or names of messages are available.
import { AGENT_READS, readsOf } from "./agent-reads.js";
import { whatOf } from "./agent-record.js";
import { shortMoment, longMoment } from "./work-dates.js";
import T from "./es-work.js";
import D from "./es-agent-record.js";

const t = T.frame;

export function latestOf({ lines, asked, changes }) {
  return [
    ...lines.map(one => ({ at: one.at, text: t.agentRead(one.client.name, one.known, one.questions) })),
    ...asked.lines.map(one => ({ at: one.at, text: t.agentAsked(one.app.name, one.read ? [] : one.clients.map(client => client.name)) })),
    ...changes.lines.map(one => ({ at: one.prepared, text: t.agentProposed(whatOf(one)) })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 3);
}

export async function showLatest(list, read) {
  const record = readsOf(await read(AGENT_READS, { timeout: 5000 }).then(body => ({ status: 200, body }), error => ({ status: error.status })));
  if (!list.isConnected || record.kind === "hidden") return;
  if (record.kind === "down") {
    const row = document.createElement("li");
    row.textContent = D.own.down;
    list.append(row);
    return;
  }
  for (const { at, text } of latestOf(record)) {
    const row = document.createElement("li"), time = document.createElement("time");
    time.dateTime = at;
    time.title = longMoment(at);
    time.textContent = shortMoment(at);
    row.append(time, text);
    list.append(row);
  }
}
