import type { Respuestas } from "@oiksys/cliente";

/** What the table needs of each client. */
export function clientRows(answer: Respuestas["bff.clientes"]) {
  return answer.clients.map((c) => ({ id: c.id, name: c.name }));
}
