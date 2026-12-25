// Relay of the box of the tools (oiksys-caja.v1): it attends the reads that a tool asks for from its isolated frame. It
// runs in the page of the shell, with the session of whoever is looking. It only builds the URL of a capability that
// the tool declares in its published manifest and that is a read of the team's part of the catalogue (`config` brings
// it, painted by the BFF); the tool never gives a URL, a method or a header. Everything else is denied. The owning
// module checks the permission again on each read: this is not the barrier, it only prevents leaving what was declared.
export const VERSION = 1;
const ID = /^[A-Za-z0-9_-]{1,64}$/, CLAVE = /^[a-z_][a-z0-9_]{0,63}$/;
const MAX_PARAMS = 20, MAX_VALOR = 256, MAX_RESPUESTA = 4 * 1024 * 1024;
const plano = v => v !== null && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const fallo = (id, status, code) => ({ v: VERSION, id, ok: false, status, code });
const SEGMENTO = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/, EN_SEGMENTO = "[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}";
// The template of the catalogue as a whole expression: the literals as they are and each {param}, a valid segment.
const plantilla = ruta => new RegExp("^" + ruta.split(/(\{[a-z_][a-z0-9_]*\})/)
  .map(t => /^\{[a-z_][a-z0-9_]*\}$/.test(t) ? EN_SEGMENTO : t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$");

// Checks a message of the tool. Returns {id, cancelar} | {id, url} | {respuesta} (already denied).
export function peticion(config, mensaje, origen) {
  const id = plano(mensaje) && typeof mensaje.id === "string" && ID.test(mensaje.id) ? mensaje.id : null;
  if (!id || mensaje.v !== VERSION) return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
  const claves = Object.keys(mensaje).sort().join(",");
  if (claves === "cancelar,id,v") return mensaje.cancelar === true ? { id, cancelar: true } : { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
  if (claves === "ejecutar,id,v") {
    const action = mensaje.ejecutar;
    if (!plano(action) || Object.keys(action).sort().join(",") !== "capacidad,cuerpo,params") return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
    if (!Object.hasOwn(config.acciones ?? {}, action.capacidad)) return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
    let encoded;
    try { encoded = JSON.stringify({ modo: "vista_previa", cuerpo: action.cuerpo }); } catch { /* invalid JSON */ }
    if (!encoded || new TextEncoder().encode(encoded).length > 65536) return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
    const checked = peticion({ ...config, capacidades: config.acciones }, { v: VERSION, id, capacidad: action.capacidad, params: action.params }, origen);
    return checked.respuesta ? checked : { id, accion: action, titulo: config.acciones[action.capacidad].titulo };
  }
  if (claves === "borrador,id,v") {
    if (!config.propia) return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
    const { borrador } = mensaje;
    if (borrador !== null && (typeof borrador !== "string" || new TextEncoder().encode(borrador).length > 16384))
      return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
    return { id, borrador };
  }
  if (claves === "id,propia,v") {
    if (!config.propia) return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
    const own = mensaje.propia;
    if (!plano(own) || Object.keys(own).some(k => !["metodo", "ruta", "consulta", "cuerpo"].includes(k))
      || !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(own.metodo)) return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
    if (typeof own.ruta !== "string" || !own.ruta.startsWith("/")
      || (own.ruta !== "/" && own.ruta.slice(1).split("/").some(segment => !SEGMENTO.test(segment))))
      return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
    const prefix = `/api/m/${config.nombre}/`, path = prefix + own.ruta.slice(1), url = new URL(path, origen);
    if (url.origin !== new URL(origen).origin || url.pathname !== path || !url.pathname.startsWith(prefix))
      return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
    const query = own.consulta ?? {};
    if (!plano(query) || Object.keys(query).length > MAX_PARAMS) return { respuesta: fallo(id, 400, "caja_parametros_invalidos") };
    for (const [k, v] of Object.entries(query).sort(([a], [b]) => a.localeCompare(b))) {
      if (v === undefined) continue;
      if (!CLAVE.test(k) || !((typeof v === "string" && v.length <= MAX_VALOR) || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean"))
        return { respuesta: fallo(id, 400, "caja_parametros_invalidos") };
      url.searchParams.set(k, String(v));
    }
    let body;
    if (Object.hasOwn(own, "cuerpo")) {
      try { body = JSON.stringify(own.cuerpo); } catch { return { respuesta: fallo(id, 400, "caja_mensaje_invalido") }; }
      if (body === undefined || new TextEncoder().encode(body).length > 256 * 1024 || own.metodo === "GET")
        return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
    }
    return { id, url: url.href, method: own.metodo, body };
  }
  if (claves !== "capacidad,id,params,v" && claves !== "capacidad,id,v") return { respuesta: fallo(id, 400, "caja_mensaje_invalido") };
  const { capacidad } = mensaje, params = mensaje.params ?? {};
  if (typeof capacidad !== "string" || !Object.hasOwn(config.capacidades, capacidad)) return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
  if (!plano(params) || Object.keys(params).length > MAX_PARAMS) return { respuesta: fallo(id, 400, "caja_parametros_invalidos") };
  const cap = config.capacidades[capacidad], resto = new Map();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const valido = (typeof v === "string" && v.length <= MAX_VALOR) || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean";
    if (!CLAVE.test(k) || !valido) return { respuesta: fallo(id, 400, "caja_parametros_invalidos") };
    resto.set(k, String(v));
  }
  // Each path parameter, before building anything: an ASCII segment that does not start with «.» (neither «.» nor
  // «..»), with no «/», «\», «%» or encodings, and also the pattern of its type if the catalogue declares one. Nothing
  // is escaped: what is not valid does not pass.
  let falta = false;
  const ruta = cap.ruta.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_, k) => {
    const v = resto.get(k), patron = Object.hasOwn(cap.patrones ?? {}, k) ? cap.patrones[k] : null;
    resto.delete(k);
    if (v === undefined || !SEGMENTO.test(v) || (patron !== null && !new RegExp(patron, "u").test(v))) falta = true;
    return v ?? "";
  });
  if (falta || [...resto.keys()].some(k => !cap.query.includes(k))) return { respuesta: fallo(id, 400, "caja_parametros_invalidos") };
  const url = new URL(ruta, origen);
  for (const k of [...resto.keys()].sort()) url.searchParams.set(k, resto.get(k));
  // Once built and normalized by the browser, the path has to be exactly the one that was built and match the declared
  // template; and, in case the catalogue brought something odd, the same house and only the public API of a module.
  if (url.origin !== new URL(origen).origin || url.pathname !== ruta || !plantilla(cap.ruta).test(url.pathname)
    || !/^\/api\/[a-z0-9-]+\/v[1-9]/.test(url.pathname) || url.pathname.includes("/internal/"))
    return { respuesta: fallo(id, 403, "caja_fuera_del_manifiesto") };
  return { id, url: url.href };
}

const GET = { method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store", headers: { Accept: "application/json" } };

// One relay per frame: it limits what is in flight and allows cancelling. `fetchImpl` carries the cookie of whoever is
// looking. Before each read it asks the BFF again whether whoever is looking may use this tool and in this version (GET
// /api/herramientas/v1/<name>): opening the box does not give permission for ever. If not, it denies that one and all
// that follow (`caja_revocada` or `caja_desactualizada`) and calls `alRevocar` so that the page closes the box.
export function crearRele(config, { origen, fetchImpl = fetch, maxEnVuelo = 8, draft = null, alRevocar = () => {}, confirmar = async () => false } = {}) {
  const enVuelo = new Map(), acceso = new URL(`/api/herramientas/v1/${encodeURIComponent(config.nombre)}`, origen).href;
  let revocada = null;
  const revocar = (id, status, code) => { if (!revocada) { revocada = { status, code }; queueMicrotask(alRevocar); } return fallo(id, status, code); };
  // A full module may leave one unfinished edit with its own tab. The box owns the
  // key. A local write sends nothing over the network and returns no saved data.
  function local({ id, borrador }) {
    try {
      if (!draft) return fallo(id, 403, "caja_fuera_del_manifiesto");
      const datos = draft.save(borrador);
      return { v: VERSION, id, ok: true, status: 200, datos };
    } catch { return fallo(id, 0, "borrador_no_disponible"); }
  }
  async function atender(mensaje) {
    const p = peticion(config, mensaje, origen);
    if (p.respuesta) return p.respuesta;
    if (p.cancelar) { enVuelo.get(p.id)?.abort(); return null; }
    if (revocada) return fallo(p.id, revocada.status, revocada.code);
    if (enVuelo.has(p.id)) return fallo(p.id, 400, "caja_mensaje_invalido");
    if (enVuelo.size >= maxEnVuelo) return fallo(p.id, 429, "caja_demasiadas");
    if (typeof p.borrador === "string") return local(p);
    const corte = new AbortController();
    enVuelo.set(p.id, corte);
    try {
      let r;
      try {
        const a = await fetchImpl(acceso, { ...GET, signal: corte.signal });
        if ([401, 403, 404].includes(a.status)) return revocar(p.id, 403, "caja_revocada");
        if (!a.ok) return fallo(p.id, a.status, "acceso_no_disponible");
        const yo = await a.json().catch(() => null);
        if (!config.id || yo?.id !== config.id || yo?.nombre !== config.nombre || yo?.version !== config.version) return revocar(p.id, 409, "caja_desactualizada");
        if (revocada) return fallo(p.id, revocada.status, revocada.code);
        const getSession = async () => {
          const response = await fetchImpl(new URL('/auth/session', origen).href, { ...GET, signal: corte.signal });
          return response.ok ? response.json() : null;
        };
        if (p.borrador === null) {
          if (!draft?.person) return fallo(p.id, 403, "caja_fuera_del_manifiesto");
          const session = await getSession();
          if (revocada || corte.signal.aborted || session?.user?.id !== draft.person) return revocar(p.id, 403, "caja_revocada");
          return local(p);
        }
        if (p.accion) {
          const session = await getSession();
          if (!session?.csrf_token || !session?.user?.id) return fallo(p.id, 403, 'caja_revocada');
          const post = (path, body) => fetchImpl(new URL(`${acceso}/acciones/${path}`, origen).href, {
            ...GET, method: 'POST', signal: corte.signal,
            headers: { ...GET.headers, 'content-type': 'application/json', 'x-csrf-token': session.csrf_token }, body: JSON.stringify(body),
          });
          const preview = await post('vista-previa', { herramienta: config.id, version: config.version, ...p.accion });
          const value = await preview.json().catch(() => null);
          if (!preview.ok) return fallo(p.id, preview.status, value?.error?.code ?? 'unknown');
          if (!value || typeof value.confirmacion !== 'string' || typeof value.resumen !== 'string' || !Array.isArray(value.detalles)) return fallo(p.id, 0, 'respuesta_invalida');
          if (corte.signal.aborted) return fallo(p.id, 0, 'cancelada');
          const dialogAbort = new AbortController(); let sessionChanged = false, checking = false;
          const abortDialog = () => dialogAbort.abort();
          corte.signal.addEventListener('abort', abortDialog, { once: true });
          const watch = setInterval(async () => {
            if (checking) return; checking = true;
            try {
              const current = await getSession();
              if (current?.user?.id !== session.user.id || current?.csrf_token !== session.csrf_token) { sessionChanged = true; dialogAbort.abort(); }
            } catch { sessionChanged = true; dialogAbort.abort(); }
            finally { checking = false; }
          }, 1000);
          let accepted;
          try { accepted = await confirmar({ titulo: p.titulo, resumen: value.resumen, detalles: value.detalles }, dialogAbort.signal); }
          finally { clearInterval(watch); corte.signal.removeEventListener('abort', abortDialog); }
          if (sessionChanged) return fallo(p.id, 403, 'caja_revocada');
          if (!accepted) return fallo(p.id, 0, 'cancelada_por_persona');
          const current = await getSession();
          if (current?.user?.id !== session.user.id || current?.csrf_token !== session.csrf_token) return fallo(p.id, 403, 'caja_revocada');
          r = await post('confirmar', { confirmacion: value.confirmacion });
          const receipt = await r.json().catch(() => null);
          if (!r.ok) return fallo(p.id, r.status, receipt?.error?.code ?? 'unknown');
          return typeof receipt?.resumen === 'string' ? { v: VERSION, id: p.id, ok: true, status: r.status, datos: { resumen: receipt.resumen } } : fallo(p.id, 0, 'respuesta_invalida');
        }
        let options = GET;
        if (p.method && p.method !== "GET") {
          const session = await fetchImpl(new URL("/auth/session", origen).href, { ...GET, signal: corte.signal });
          if (!session.ok) return fallo(p.id, session.status, "acceso_no_disponible");
          const csrf = (await session.json().catch(() => null))?.csrf_token;
          if (typeof csrf !== "string" || !csrf) return fallo(p.id, 503, "acceso_no_disponible");
          options = { ...GET, method: p.method, headers: { ...GET.headers, "content-type": "application/json", "x-csrf-token": csrf }, body: p.body };
        }
        r = await fetchImpl(p.url, { ...options, signal: corte.signal });
      } catch (e) { return fallo(p.id, 0, corte.signal.aborted ? "cancelada" : "network"); }
      const cuerpo = await r.text();
      if (new TextEncoder().encode(cuerpo).length > MAX_RESPUESTA) return fallo(p.id, 0, "respuesta_demasiado_grande");
      let datos;
      try { datos = JSON.parse(cuerpo); } catch { datos = undefined; }
      if (!r.ok) {
        const code = typeof datos?.error?.code === "string" && /^[a-z0-9_]{1,64}$/.test(datos.error.code) ? datos.error.code : "unknown";
        return fallo(p.id, r.status, code);
      }
      if (datos === undefined) return fallo(p.id, 0, "respuesta_invalida");
      return { v: VERSION, id: p.id, ok: true, status: r.status, datos };
    } catch { return fallo(p.id, 0, "network"); }
    finally { enVuelo.delete(p.id); }
  }
  return { atender, cerrar: () => { revocada ??= { status: 0, code: "cancelada" }; for (const c of enVuelo.values()) c.abort(); enVuelo.clear(); } };
}
