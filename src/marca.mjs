// Nombre visible del producto (oiksys#10): OikSys o Nexo, según un ajuste de Plane. Lo que ve una persona
// se escribe con {marca} («Nexo» hoy) o {MARCA} («NEXO» hoy) y el build saca una salida por nombre.
import { INTERNAL_ORIGIN } from "./oauth-client.mjs";
import { companyText } from "./installation.mjs";

export const NOMBRES = ["OikSys", "Nexo"];
export const POR_DEFECTO = "OikSys";
export const TTL = 30_000; // El MCP guarda el nombre otros 30 s: un cambio llega en menos de un minuto.

export const carpeta = nombre => nombre.toLowerCase();

/** El texto con el nombre puesto: {marca} tal cual, {MARCA} en mayúsculas. */
export function marcar(text, nombre) {
  if (!NOMBRES.includes(nombre)) throw new Error("Nombre visible desconocido: " + nombre);
  return companyText(text).replaceAll("{marca}", nombre).replaceAll("{MARCA}", nombre.toUpperCase());
}

/**
 * El nombre que da Plane a través del MCP (GET plane-mcp:8000/marca), leído como mucho una vez cada TTL (30 s).
 * Si no responde o responde otra cosa, POR_DEFECTO durante ese TTL.
 */
export function nombreVisible({ fetchImpl = fetch, now = Date.now } = {}) {
  let cached = null;
  let pending = null;
  async function read() {
    let nombre = POR_DEFECTO;
    try {
      const response = await fetchImpl(`${INTERNAL_ORIGIN}/marca`, { redirect: "error", headers: {}, signal: AbortSignal.timeout(3000) });
      const given = response.ok ? (await response.json())?.nombre : null;
      if (NOMBRES.includes(given)) nombre = given;
    } catch { /* El MCP no responde: el nombre por defecto. */ }
    cached = { nombre, at: now() };
    return nombre;
  }
  return async () => {
    if (cached && now() - cached.at < TTL) return cached.nombre;
    pending ??= read().finally(() => { pending = null; });
    return pending;
  };
}
