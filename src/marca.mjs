// Visible name of the product (oiksys#10): OikSys or Nexo, by a setting of Plane. What a person sees is written with
// {marca} («Nexo» today) or {MARCA} («NEXO» today) and the build makes one output per name.
import { INTERNAL_ORIGIN } from "./oauth-client.mjs";
import { companyText } from "./installation.mjs";

export const NOMBRES = ["OikSys", "Nexo"];
export const POR_DEFECTO = "OikSys";
export const TTL = 30_000; // The MCP keeps the name for 30 s more: a change arrives in less than a minute.

export const carpeta = nombre => nombre.toLowerCase();

/** The text with the name in place: {marca} as it is, {MARCA} in capitals. */
export function marcar(text, nombre) {
  if (!NOMBRES.includes(nombre)) throw new Error("Nombre visible desconocido: " + nombre);
  return companyText(text).replaceAll("{marca}", nombre).replaceAll("{MARCA}", nombre.toUpperCase());
}

/** The name that Plane gives through the MCP (GET plane-mcp:8000/marca), read at most once every TTL (30 s). If it does
    not answer, or answers something else, POR_DEFECTO during that TTL. */
export function nombreVisible({ fetchImpl = fetch, now = Date.now } = {}) {
  let cached = null;
  let pending = null;
  async function read() {
    let nombre = POR_DEFECTO;
    try {
      const response = await fetchImpl(`${INTERNAL_ORIGIN}/marca`, { redirect: "error", headers: {}, signal: AbortSignal.timeout(3000) });
      const given = response.ok ? (await response.json())?.nombre : null;
      if (NOMBRES.includes(given)) nombre = given;
    } catch { /* The MCP does not answer: the default name. */ }
    cached = { nombre, at: now() };
    return nombre;
  }
  return async () => {
    if (cached && now() - cached.at < TTL) return cached.nombre;
    pending ??= read().finally(() => { pending = null; });
    return pending;
  };
}
