import type { Respuestas } from "@oiksys/cliente";

export function filasDeClientes(r: Respuestas["bff.clientes"]) {
  return r.clients.map((c) => ({ id: c.id, nombre: c.name }));
}
