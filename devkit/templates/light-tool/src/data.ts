import type { CapabilityAnswers } from "@oiksys/client";

/** What the table needs of each client. */
export function clientRows(answer: CapabilityAnswers["bff.my-clients"]) {
  return answer.clients.map((c) => ({ id: c.id, name: c.name }));
}
