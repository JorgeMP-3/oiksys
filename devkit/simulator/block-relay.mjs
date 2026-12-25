// A synthetic relay; the source API still applies the selected person's permissions.
export function createBlockRelay(config, selectedClient, origin, fetchImpl = fetch) {
  const pending = new Map();
  return async data => {
    const deny = (status, code) => ({ v: 1, id: data?.id ?? null, ok: false, status, code });
    if (data?.v !== 1 || typeof data.id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(data.id)) return deny(400, "caja_mensaje_invalido");
    if (data.cancelar === true && Object.keys(data).sort().join(",") === "cancelar,id,v") { pending.get(data.id)?.abort(); return null; }
    if (!["capacidad,id,v", "capacidad,id,params,v"].includes(Object.keys(data).sort().join(","))) return deny(400, "caja_mensaje_invalido");
    const cap = config.capabilities.find(c => c.id === data.capacidad && c.metodo === "GET");
    if (!cap) return deny(403, "caja_fuera_del_manifiesto");
    const params = data.params ?? {};
    if (!params || typeof params !== "object" || Array.isArray(params)) return deny(400, "caja_parametros_invalidos");
    if (config.block.lugar === "cliente" && cap.por_cliente && params.client_id !== selectedClient()) return deny(403, "cliente_no_permitido");
    if (config.block.lugar === "cliente" && !cap.por_cliente && cap.acceso !== "propio") return deny(403, "caja_fuera_del_manifiesto");
    const remaining = { ...params }; let invalid = false;
    const route = cap.ruta.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_, key) => {
      const value = remaining[key]; delete remaining[key];
      if (typeof value !== "string" || !/^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/.test(value)) invalid = true;
      return value;
    });
    const allowed = cap.parametros.filter(p => p.en === "query").map(p => p.nombre);
    if (invalid || Object.keys(remaining).some(k => !allowed.includes(k)) || Object.values(remaining).some(v => !["string", "number", "boolean"].includes(typeof v))) return deny(400, "caja_parametros_invalidos");
    const url = new URL(route, origin); for (const [k, v] of Object.entries(remaining)) url.searchParams.set(k, String(v));
    const controller = new AbortController(); pending.set(data.id, controller);
    try {
      const response = await fetchImpl(url, { credentials: "same-origin", redirect: "error", signal: controller.signal });
      const body = await response.json();
      return response.ok ? { v: 1, id: data.id, ok: true, status: response.status, datos: body } : deny(response.status, body.error?.code ?? "error");
    } catch { return controller.signal.aborted ? null : deny(503, "unavailable"); }
    finally { pending.delete(data.id); }
  };
}
