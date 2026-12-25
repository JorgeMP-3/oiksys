// @oiksys/cliente · a React hook to read a capability. Written by the kit: do not edit by hand.
import { useEffect, useState } from "react";
import type { IdCapacidad, Parametros, Respuestas } from "./capabilities";
import { ErrorOikSys, leer } from "./read";

export type Estado<T> =
  | { estado: "inactivo" }
  | { estado: "cargando" }
  | { estado: "listo"; datos: T }
  | { estado: "error"; error: ErrorOikSys };

/**
 * Read a capability, and again when its parameters change. With `params` at `null` it does not read (`inactivo`):
 * useful to wait until the person chooses a client.
 */
export function useCapacidad<I extends IdCapacidad>(id: I, params: Parametros[I] | null): Estado<Respuestas[I]> {
  const clave = params === null ? null : JSON.stringify(params);
  const [estado, setEstado] = useState<Estado<Respuestas[I]>>(params === null ? { estado: "inactivo" } : { estado: "cargando" });
  useEffect(() => {
    if (clave === null) {
      setEstado({ estado: "inactivo" });
      return;
    }
    const corte = new AbortController();
    setEstado({ estado: "cargando" });
    leer(id, JSON.parse(clave) as Parametros[I], { signal: corte.signal })
      .then((datos) => setEstado({ estado: "listo", datos }))
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        setEstado({ estado: "error", error: e instanceof ErrorOikSys ? e : new ErrorOikSys(0, "network", id) });
      });
    return () => corte.abort();
  }, [id, clave]);
  return estado;
}
