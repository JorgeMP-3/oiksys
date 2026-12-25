import { useEffect, useState } from "react";
import { inBox, askOwn } from "./box";
import { OikSysError, transport } from "./read";
import type { ReadState } from "./react";

type Query = Record<string, string | number | boolean>;
type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; query?: Query; body?: unknown; signal?: AbortSignal };
const segment = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/;

export async function callOwnApi<T = unknown>(path: string, options: Options = {}): Promise<T> {
  if (!path.startsWith("/") || !path.slice(1).split("/").every((s) => segment.test(s) && s !== "." && s !== "..")) throw new OikSysError(403, "caja_fuera_del_manifiesto", path);
  const { method = "GET", query, body, signal } = options;
  if (!(["GET", "POST", "PUT", "PATCH", "DELETE"] as string[]).includes(method)) throw new OikSysError(403, "caja_fuera_del_manifiesto", path);
  if (inBox()) {
    const r = await askOwn({ metodo: method, ruta: path, ...(query ? { consulta: query } : {}), ...(body === undefined ? {} : { cuerpo: body }) }, signal);
    if (!r.ok) throw new OikSysError(r.status, r.code, path);
    return r.datos as T;
  }
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new OikSysError(503, "caja_no_disponible", path);
  const name = typeof window === "undefined" ? (globalThis as { OIKSYS_TOOL_NAME?: string }).OIKSYS_TOOL_NAME : location.pathname.split("/")[2];
  if (!name || !/^[a-z][a-z0-9-]{1,30}[a-z0-9]$/.test(name)) throw new OikSysError(503, "herramienta_desconocida", path);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) search.set(key, String(value));
  let response: Response;
  try {
    response = await fetch(`${transport.base}/api/m/${name}${path}${search.size ? `?${search}` : ""}`, { redirect: "error", method, headers: { ...transport.headers, ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new OikSysError(0, "network", path);
  }
  if (!response.ok) {
    const value = await response.json().catch(() => ({})) as { error?: { code?: string } };
    throw new OikSysError(response.status, value.error?.code ?? "unknown", path);
  }
  return await response.json() as T;
}

export function useOwnApi<T>(path: string, query: Query = {}): ReadState<T> {
  const key = JSON.stringify(query);
  const [state, setState] = useState<ReadState<T>>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    callOwnApi<T>(path, { query: JSON.parse(key) as Query, signal: controller.signal })
      .then((data) => setState({ status: "ready", data }))
      .catch((e: unknown) => { if ((e as Error).name !== "AbortError") setState({ status: "error", error: e instanceof OikSysError ? e : new OikSysError(0, "network", path) }); });
    return () => controller.abort();
  }, [path, key]);
  return state;
}
