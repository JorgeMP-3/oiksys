import type { CapabilityAnswers } from "@oiksys/client";

export type Client = { id: string; name: string };
export type Kind = "cover" | "spine";
/** How many labels of each kind go in an A4: two columns of six, and three spines side by side. */
export const PER_SHEET = { cover: 12, spine: 3 } as const;

/** In the order of the archive, by name. */
export function clientsOf(answer: CapabilityAnswers["bff.clientes"]): Client[] {
  return answer.clients.map((c) => ({ id: c.id, name: c.name })).sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/** The labels, sheet by sheet. */
export function sheetsOf(clients: Client[], kind: Kind): Client[][] {
  const size = PER_SHEET[kind];
  return Array.from({ length: Math.ceil(clients.length / size) }, (_, i) => clients.slice(i * size, (i + 1) * size));
}
