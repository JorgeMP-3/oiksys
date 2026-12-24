import { ErrorOikSys, leer } from "@oiksys/cliente";
import type { ClienteVisible } from "./Clientes";

export async function cargarClientes(signal?: AbortSignal): Promise<ClienteVisible[]> {
  const datos: unknown = await leer("bff.clientes", {}, { signal });
  if (!datos || typeof datos !== "object" || !("schema_version" in datos) || datos.schema_version !== "oiksys.bff-clientes.v1"
      || !("clients" in datos) || !Array.isArray(datos.clients)
      || datos.clients.some((c: unknown) => !c || typeof c !== "object" || !("id" in c) || typeof c.id !== "string" || !("name" in c) || typeof c.name !== "string")) {
    throw new ErrorOikSys(0, "respuesta_invalida", "bff.clientes");
  }
  return datos.clients.map((c: { id: string; name: string }) => ({ id: c.id, nombre: c.name }));
}
