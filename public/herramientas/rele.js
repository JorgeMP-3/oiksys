// Relay of the box of the tools (oiksys-caja.v1): it attends the reads that a tool asks for from its isolated frame. It
// runs in the page of the shell, with the session of whoever is looking. It only builds the URL of a capability that
// the tool declares in its published manifest and that is a read of the team's part of the catalogue (`config` brings
// it, painted by the BFF); the tool never gives a URL, a method or a header. Everything else is denied. The owning
// module checks the permission again on each read: this is not the barrier, it only prevents leaving what was declared.
export const VERSION = 1;
const ID = /^[A-Za-z0-9_-]{1,64}$/, KEY = /^[a-z_][a-z0-9_]{0,63}$/;
const MAX_PARAMS = 20, MAX_VALUE = 256, MAX_ANSWER = 4 * 1024 * 1024;
const plain = v => v !== null && typeof v === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const failure = (id, status, code) => ({ v: VERSION, id, ok: false, status, code });
const SEGMENT = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}$/, SEGMENT_SOURCE = "[A-Za-z0-9_~-][A-Za-z0-9._~-]{0,255}";
// The template of the catalogue as a whole expression: the literals as they are and each {param}, a valid segment.
const template = route => new RegExp("^" + route.split(/(\{[a-z_][a-z0-9_]*\})/)
  .map(t => /^\{[a-z_][a-z0-9_]*\}$/.test(t) ? SEGMENT_SOURCE : t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("") + "$");

// Checks a message of the tool. Returns {id, cancel} | {id, action, title} | {id, url} | {answer} (already denied).
export function readRequest(config, message, origin) {
  const id = plain(message) && typeof message.id === "string" && ID.test(message.id) ? message.id : null;
  if (!id || message.v !== VERSION) return { answer: failure(id, 400, "caja_mensaje_invalido") };
  const keys = Object.keys(message).sort().join(",");
  if (keys === "cancelar,id,v") return message.cancelar === true ? { id, cancel: true } : { answer: failure(id, 400, "caja_mensaje_invalido") };
  if (keys === "ejecutar,id,v") {
    const action = message.ejecutar;
    if (!plain(action) || Object.keys(action).sort().join(",") !== "capacidad,cuerpo,params") return { answer: failure(id, 400, "caja_mensaje_invalido") };
    if (!Object.hasOwn(config.acciones ?? {}, action.capacidad)) return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
    let encoded;
    try { encoded = JSON.stringify({ modo: "vista_previa", cuerpo: action.cuerpo }); } catch { /* invalid JSON */ }
    if (!encoded || new TextEncoder().encode(encoded).length > 65536) return { answer: failure(id, 400, "caja_mensaje_invalido") };
    const checked = readRequest({ ...config, capacidades: config.acciones }, { v: VERSION, id, capacidad: action.capacidad, params: action.params }, origin);
    return checked.answer ? checked : { id, action, title: config.acciones[action.capacidad].titulo };
  }
  if (keys === "borrador,id,v") {
    if (!config.propia) return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
    const { borrador } = message;
    if (borrador !== null && (typeof borrador !== "string" || new TextEncoder().encode(borrador).length > 16384))
      return { answer: failure(id, 400, "caja_mensaje_invalido") };
    return { id, borrador };
  }
  if (keys === "id,propia,v") {
    if (!config.propia) return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
    const own = message.propia;
    if (!plain(own) || Object.keys(own).some(k => !["metodo", "ruta", "consulta", "cuerpo"].includes(k))
      || !["GET", "POST", "PUT", "PATCH", "DELETE"].includes(own.metodo)) return { answer: failure(id, 400, "caja_mensaje_invalido") };
    if (typeof own.ruta !== "string" || !own.ruta.startsWith("/")
      || (own.ruta !== "/" && own.ruta.slice(1).split("/").some(segment => !SEGMENT.test(segment))))
      return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
    const prefix = `/api/m/${config.nombre}/`, path = prefix + own.ruta.slice(1), url = new URL(path, origin);
    if (url.origin !== new URL(origin).origin || url.pathname !== path || !url.pathname.startsWith(prefix))
      return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
    const query = own.consulta ?? {};
    if (!plain(query) || Object.keys(query).length > MAX_PARAMS) return { answer: failure(id, 400, "caja_parametros_invalidos") };
    for (const [k, v] of Object.entries(query).sort(([a], [b]) => a.localeCompare(b))) {
      if (v === undefined) continue;
      if (!KEY.test(k) || !((typeof v === "string" && v.length <= MAX_VALUE) || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean"))
        return { answer: failure(id, 400, "caja_parametros_invalidos") };
      url.searchParams.set(k, String(v));
    }
    let body;
    if (Object.hasOwn(own, "cuerpo")) {
      try { body = JSON.stringify(own.cuerpo); } catch { return { answer: failure(id, 400, "caja_mensaje_invalido") }; }
      if (body === undefined || new TextEncoder().encode(body).length > 256 * 1024 || own.metodo === "GET")
        return { answer: failure(id, 400, "caja_mensaje_invalido") };
    }
    return { id, url: url.href, method: own.metodo, body };
  }
  if (keys !== "capacidad,id,params,v" && keys !== "capacidad,id,v") return { answer: failure(id, 400, "caja_mensaje_invalido") };
  const { capacidad: capability } = message, params = message.params ?? {};
  if (typeof capability !== "string" || !Object.hasOwn(config.capacidades, capability)) return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
  if (!plain(params) || Object.keys(params).length > MAX_PARAMS) return { answer: failure(id, 400, "caja_parametros_invalidos") };
  const cap = config.capacidades[capability], rest = new Map();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined) continue;
    const valid = (typeof v === "string" && v.length <= MAX_VALUE) || (typeof v === "number" && Number.isFinite(v)) || typeof v === "boolean";
    if (!KEY.test(k) || !valid) return { answer: failure(id, 400, "caja_parametros_invalidos") };
    rest.set(k, String(v));
  }
  // Each path parameter, before building anything: an ASCII segment that does not start with «.» (neither «.» nor
  // «..»), with no «/», «\», «%» or encodings, and also the pattern of its type if the catalogue declares one. Nothing
  // is escaped: what is not valid does not pass.
  let missing = false;
  const path = cap.ruta.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_, k) => {
    const v = rest.get(k), pattern = Object.hasOwn(cap.patrones ?? {}, k) ? cap.patrones[k] : null;
    rest.delete(k);
    if (v === undefined || !SEGMENT.test(v) || (pattern !== null && !new RegExp(pattern, "u").test(v))) missing = true;
    return v ?? "";
  });
  if (missing || [...rest.keys()].some(k => !cap.query.includes(k))) return { answer: failure(id, 400, "caja_parametros_invalidos") };
  const url = new URL(path, origin);
  for (const k of [...rest.keys()].sort()) url.searchParams.set(k, rest.get(k));
  // Once built and normalized by the browser, the path has to be exactly the one that was built and match the declared
  // template; and, in case the catalogue brought something odd, the same house and only the public API of a module.
  if (url.origin !== new URL(origin).origin || url.pathname !== path || !template(cap.ruta).test(url.pathname)
    || !/^\/api\/[a-z0-9-]+\/v[1-9]/.test(url.pathname) || url.pathname.includes("/internal/"))
    return { answer: failure(id, 403, "caja_fuera_del_manifiesto") };
  return { id, url: url.href };
}

const GET = { method: "GET", credentials: "same-origin", redirect: "error", cache: "no-store", headers: { Accept: "application/json" } };

// One relay per frame: it limits what is in flight and allows cancelling. `fetchImpl` carries the cookie of whoever is
// looking. Before each read it asks the BFF again whether whoever is looking may use this tool and in this version (GET
// /api/herramientas/v1/<name>): opening the box does not give permission for ever. If not, it denies that one and all
// that follow (`caja_revocada` or `caja_desactualizada`) and calls `onRevoke` so that the page closes the box.
export function createRelay(config, { origin, fetchImpl = fetch, maxInFlight = 8, draft = null, onRevoke = () => {}, confirm = async () => false } = {}) {
  const inFlight = new Map(), access = new URL(`/api/herramientas/v1/${encodeURIComponent(config.nombre)}`, origin).href;
  let revoked = null;
  const revoke = (id, status, code) => { if (!revoked) { revoked = { status, code }; queueMicrotask(onRevoke); } return failure(id, status, code); };
  // A full module may leave one unfinished edit with its own tab. The box owns the
  // key. A local write sends nothing over the network and returns no saved data.
  function local({ id, borrador }) {
    try {
      if (!draft) return failure(id, 403, "caja_fuera_del_manifiesto");
      const saved = draft.save(borrador);
      return { v: VERSION, id, ok: true, status: 200, datos: saved };
    } catch { return failure(id, 0, "borrador_no_disponible"); }
  }
  async function attend(message) {
    const p = readRequest(config, message, origin);
    if (p.answer) return p.answer;
    if (p.cancel) { inFlight.get(p.id)?.abort(); return null; }
    if (revoked) return failure(p.id, revoked.status, revoked.code);
    if (inFlight.has(p.id)) return failure(p.id, 400, "caja_mensaje_invalido");
    if (inFlight.size >= maxInFlight) return failure(p.id, 429, "caja_demasiadas");
    if (typeof p.borrador === "string") return local(p);
    const cut = new AbortController();
    inFlight.set(p.id, cut);
    try {
      let r;
      try {
        const a = await fetchImpl(access, { ...GET, signal: cut.signal });
        if ([401, 403, 404].includes(a.status)) return revoke(p.id, 403, "caja_revocada");
        if (!a.ok) return failure(p.id, a.status, "acceso_no_disponible");
        const mine = await a.json().catch(() => null);
        if (!config.id || mine?.id !== config.id || mine?.nombre !== config.nombre || mine?.version !== config.version) return revoke(p.id, 409, "caja_desactualizada");
        if (revoked) return failure(p.id, revoked.status, revoked.code);
        const getSession = async () => {
          const response = await fetchImpl(new URL('/auth/session', origin).href, { ...GET, signal: cut.signal });
          return response.ok ? response.json() : null;
        };
        if (p.borrador === null) {
          if (!draft?.person) return failure(p.id, 403, "caja_fuera_del_manifiesto");
          const session = await getSession();
          if (revoked || cut.signal.aborted || session?.user?.id !== draft.person) return revoke(p.id, 403, "caja_revocada");
          return local(p);
        }
        if (p.action) {
          const session = await getSession();
          if (!session?.csrf_token || !session?.user?.id) return failure(p.id, 403, 'caja_revocada');
          const post = (path, body) => fetchImpl(new URL(`${access}/acciones/${path}`, origin).href, {
            ...GET, method: 'POST', signal: cut.signal,
            headers: { ...GET.headers, 'content-type': 'application/json', 'x-csrf-token': session.csrf_token }, body: JSON.stringify(body),
          });
          const preview = await post('vista-previa', { herramienta: config.id, version: config.version, ...p.action });
          const value = await preview.json().catch(() => null);
          if (!preview.ok) return failure(p.id, preview.status, value?.error?.code ?? 'unknown');
          if (!value || typeof value.confirmacion !== 'string' || typeof value.resumen !== 'string' || !Array.isArray(value.detalles)) return failure(p.id, 0, 'respuesta_invalida');
          if (cut.signal.aborted) return failure(p.id, 0, 'cancelada');
          const dialogAbort = new AbortController(); let sessionChanged = false, checking = false;
          const abortDialog = () => dialogAbort.abort();
          cut.signal.addEventListener('abort', abortDialog, { once: true });
          const watch = setInterval(async () => {
            if (checking) return; checking = true;
            try {
              const current = await getSession();
              if (current?.user?.id !== session.user.id || current?.csrf_token !== session.csrf_token) { sessionChanged = true; dialogAbort.abort(); }
            } catch { sessionChanged = true; dialogAbort.abort(); }
            finally { checking = false; }
          }, 1000);
          let accepted;
          try { accepted = await confirm({ titulo: p.title, resumen: value.resumen, detalles: value.detalles }, dialogAbort.signal); }
          finally { clearInterval(watch); cut.signal.removeEventListener('abort', abortDialog); }
          if (sessionChanged) return failure(p.id, 403, 'caja_revocada');
          if (!accepted) return failure(p.id, 0, 'cancelada_por_persona');
          const current = await getSession();
          if (current?.user?.id !== session.user.id || current?.csrf_token !== session.csrf_token) return failure(p.id, 403, 'caja_revocada');
          r = await post('confirmar', { confirmacion: value.confirmacion });
          const receipt = await r.json().catch(() => null);
          if (!r.ok) return failure(p.id, r.status, receipt?.error?.code ?? 'unknown');
          return typeof receipt?.resumen === 'string' ? { v: VERSION, id: p.id, ok: true, status: r.status, datos: { resumen: receipt.resumen } } : failure(p.id, 0, 'respuesta_invalida');
        }
        let options = GET;
        if (p.method && p.method !== "GET") {
          const session = await fetchImpl(new URL("/auth/session", origin).href, { ...GET, signal: cut.signal });
          if (!session.ok) return failure(p.id, session.status, "acceso_no_disponible");
          const csrf = (await session.json().catch(() => null))?.csrf_token;
          if (typeof csrf !== "string" || !csrf) return failure(p.id, 503, "acceso_no_disponible");
          options = { ...GET, method: p.method, headers: { ...GET.headers, "content-type": "application/json", "x-csrf-token": csrf }, body: p.body };
        }
        r = await fetchImpl(p.url, { ...options, signal: cut.signal });
      } catch (e) { return failure(p.id, 0, cut.signal.aborted ? "cancelada" : "network"); }
      const text = await r.text();
      if (new TextEncoder().encode(text).length > MAX_ANSWER) return failure(p.id, 0, "respuesta_demasiado_grande");
      let data;
      try { data = JSON.parse(text); } catch { data = undefined; }
      if (!r.ok) {
        const code = typeof data?.error?.code === "string" && /^[a-z0-9_]{1,64}$/.test(data.error.code) ? data.error.code : "unknown";
        return failure(p.id, r.status, code);
      }
      if (data === undefined) return failure(p.id, 0, "respuesta_invalida");
      return { v: VERSION, id: p.id, ok: true, status: r.status, datos: data };
    } catch { return failure(p.id, 0, "network"); }
    finally { inFlight.delete(p.id); }
  }
  return { attend, close: () => { revoked ??= { status: 0, code: "cancelada" }; for (const c of inFlight.values()) c.abort(); inFlight.clear(); } };
}
