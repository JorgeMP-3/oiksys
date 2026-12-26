import { OikSysError, readCapability } from "@oiksys/client";
import type { VisibleClient } from "./Clients";

/** The clients the person sees. An answer with another shape is an error, not an empty list. */
export async function loadClients(signal?: AbortSignal): Promise<VisibleClient[]> {
  const answer: unknown = await readCapability("bff.clientes", {}, { signal });
  if (!answer || typeof answer !== "object" || !("schema_version" in answer) || answer.schema_version !== "oiksys.bff-clientes.v1"
      || !("clients" in answer) || !Array.isArray(answer.clients)
      || answer.clients.some((c: unknown) => !c || typeof c !== "object" || !("id" in c) || typeof c.id !== "string" || !("name" in c) || typeof c.name !== "string")) {
    throw new OikSysError(0, "respuesta_invalida", "bff.clientes");
  }
  return answer.clients.map((c: { id: string; name: string }) => ({ id: c.id, name: c.name }));
}
