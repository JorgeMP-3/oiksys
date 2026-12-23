import { useEffect, useState } from "react";
import { enCaja, pedirPropia } from "./caja";
import { ErrorOikSys, transporte } from "./leer";
import type { Estado } from "./react";

type Consulta = Record<string, string | number | boolean>;
type Opciones = { metodo?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; consulta?: Consulta; cuerpo?: unknown; signal?: AbortSignal };
const segment = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/;

export async function llamar<T = unknown>(ruta: string, opciones: Opciones = {}): Promise<T> {
  if (!ruta.startsWith("/") || !ruta.slice(1).split("/").every((s) => segment.test(s) && s !== "." && s !== "..")) throw new ErrorOikSys(403, "caja_fuera_del_manifiesto", ruta);
  const { metodo = "GET", consulta, cuerpo, signal } = opciones;
  if (!(["GET", "POST", "PUT", "PATCH", "DELETE"] as string[]).includes(metodo)) throw new ErrorOikSys(403, "caja_fuera_del_manifiesto", ruta);
  if (enCaja()) {
    const r = await pedirPropia({ metodo, ruta, ...(consulta ? { consulta } : {}), ...(cuerpo === undefined ? {} : { cuerpo }) }, signal);
    if (!r.ok) throw new ErrorOikSys(r.status, r.code, ruta);
    return r.datos as T;
  }
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new ErrorOikSys(503, "caja_no_disponible", ruta);
  const nombre = typeof window === "undefined" ? (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME : location.pathname.split("/")[2];
  if (!nombre || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(nombre)) throw new ErrorOikSys(503, "herramienta_desconocida", ruta);
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(consulta ?? {})) query.set(key, String(value));
  let response: Response;
  try {
    response = await fetch(`${transporte.base}/api/m/${nombre}${ruta}${query.size ? `?${query}` : ""}`, { redirect: "error", method: metodo, headers: { ...transporte.cabeceras, ...(cuerpo === undefined ? {} : { "content-type": "application/json" }) }, ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ErrorOikSys(0, "network", ruta);
  }
  if (!response.ok) {
    const value = await response.json().catch(() => ({})) as { error?: { code?: string } };
    throw new ErrorOikSys(response.status, value.error?.code ?? "unknown", ruta);
  }
  return await response.json() as T;
}

export function usePropia<T>(ruta: string, consulta: Consulta = {}): Estado<T> {
  const key = JSON.stringify(consulta);
  const [state, setState] = useState<Estado<T>>({ estado: "cargando" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ estado: "cargando" });
    llamar<T>(ruta, { consulta: JSON.parse(key) as Consulta, signal: controller.signal })
      .then((datos) => setState({ estado: "listo", datos }))
      .catch((e: unknown) => { if ((e as Error).name !== "AbortError") setState({ estado: "error", error: e instanceof ErrorOikSys ? e : new ErrorOikSys(0, "network", ruta) }); });
    return () => controller.abort();
  }, [ruta, key]);
  return state;
}
