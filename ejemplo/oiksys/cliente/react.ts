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
  const key = params === null ? null : JSON.stringify(params);
  const [state, setState] = useState<Estado<Respuestas[I]>>(params === null ? { estado: "inactivo" } : { estado: "cargando" });
  useEffect(() => {
    if (key === null) {
      setState({ estado: "inactivo" });
      return;
    }
    const controller = new AbortController();
    setState({ estado: "cargando" });
    leer(id, JSON.parse(key) as Parametros[I], { signal: controller.signal })
      .then((datos) => setState({ estado: "listo", datos }))
      .catch((e: unknown) => {
        if ((e as Error).name === "AbortError") return;
        setState({ estado: "error", error: e instanceof ErrorOikSys ? e : new ErrorOikSys(0, "network", id) });
      });
    return () => controller.abort();
  }, [id, key]);
  return state;
}
