import type { CapabilityAnswers } from "@oiksys/client";

/** What the table needs of each client. `line` is what it is, in a few words: null when nobody has written it. */
export function clientRows(answer: CapabilityAnswers["bff.my-clients"]) {
  return answer.clients.map((c) => ({ id: c.id, name: c.name, line: c.line ?? null }));
}
