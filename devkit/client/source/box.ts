// @oiksys/cliente · the transport of leer() inside OikSys. Written by the kit (./devkit preparar): do not edit by hand.
//
// In OikSys the tool runs in an isolated frame (oiksys-caja.v1): no cookies, no network and no access to the page that
// frames it. It does not call OikSys: it asks the shell for each read through a MessagePort the shell hands over on
// load, and the shell makes it with the session of whoever is looking, only if the capability is in the published
// manifest. Locally, against the simulator, there is no frame and leer() still uses fetch.

export type RespuestaCaja =
  | { v: 1; id: string; ok: true; status: number; datos: unknown }
  | { v: 1; id: string; ok: false; status: number; code: string };

// Inside OikSys the shell's bar belongs to the page that frames the tool. There is no bar inside the frame (it cannot
// ask for nav.json), so the tool does not keep its column: it lets go of the .ox-app grid.
type Documento = { querySelector(s: string): { classList: { remove(c: string): void } } | null };
export function sinBarraEnCaja(d: Documento | undefined = (globalThis as unknown as { document?: Documento }).document): void {
  if (enCaja() && d) d.querySelector(".ox-app[data-oiksys-shell]")?.classList.remove("ox-app");
}
sinBarraEnCaja(); // when @oiksys/cliente loads: the tool does not have to remember

type Ventana = {
  parent: unknown;
  addEventListener(tipo: "message", f: (e: MessageEvent) => void): void;
  removeEventListener(tipo: "message", f: (e: MessageEvent) => void): void;
};
export type Contexto = { lugar: "pagina" | "inicio" | "cliente"; alto: "s" | "m" | "l" | null; cliente: string | null };
type Canal = { puerto: Promise<MessagePort>; pendientes: Map<string, (r: RespuestaCaja) => void>; siguiente: number };
let actual: Contexto | undefined;
const listeners = new Set<(value: Contexto) => void>();
const waiting: ((value: Contexto) => void)[] = [];
function recibirContexto(data: any): void {
  if (data?.tipo !== "contexto") return;
  const b = data.bloque;
  if (b !== null && (!b || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto))) return;
  if (b?.lugar === "cliente" ? typeof data.cliente !== "string" || !/^cl_[a-zA-Z0-9_-]+$/.test(data.cliente) : data.cliente !== null) return;
  actual = { lugar: b?.lugar ?? "pagina", alto: b?.alto ?? null, cliente: data.cliente };
  for (const resolve of waiting.splice(0)) resolve(actual);
  for (const listener of listeners) listener(actual);
}
export function contexto(): Promise<Contexto> {
  if (!enCaja()) return Promise.resolve({ lugar: "pagina", alto: null, cliente: null });
  return actual ? Promise.resolve(actual) : new Promise(resolve => waiting.push(resolve));
}
export function alCambiarContexto(cb: (value: Contexto) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
const canales = new WeakMap<object, Canal>();

/** Does it run inside a frame? There it only reads through the frame's channel. */
export function enCaja(w: { parent?: unknown } | undefined = (globalThis as { window?: Ventana }).window): boolean {
  return w !== undefined && w.parent !== undefined && w.parent !== w;
}

function canalDe(w: Ventana): Canal {
  let canal = canales.get(w);
  if (canal) return canal;
  const pendientes = new Map<string, (r: RespuestaCaja) => void>();
  const puerto = new Promise<MessagePort>((ok) => {
    const recibir = (e: MessageEvent) => {
      // Only the first port, and only from the page that frames it: neither another frame nor the tool itself.
      if (e.source !== w.parent || e.data?.v !== 1 || e.data?.tipo !== "oiksys-caja.v1/puerto" || !e.ports?.[0]) return;
      w.removeEventListener("message", recibir);
      const p = e.ports[0];
      p.onmessage = (m: MessageEvent) => {
        recibirContexto(m.data);
        const r = m.data as RespuestaCaja;
        const resolver = typeof r?.id === "string" ? pendientes.get(r.id) : undefined;
        if (resolver) { pendientes.delete(r.id); resolver(r); }
      };
      ok(p);
    };
    w.addEventListener("message", recibir);
  });
  canal = { puerto, pendientes, siguiente: 0 };
  canales.set(w, canal);
  return canal;
}

/**
 * Listens for the port from the moment @oiksys/cliente loads: the shell sends it when the frame finishes loading, often
 * before the first read, and a message without a listener is lost.
 */
export function escucharCaja(w: Ventana | undefined = (globalThis as unknown as { window?: Ventana }).window): void {
  if (w && enCaja(w)) canalDe(w);
}
escucharCaja();

/** Ask the shell for a read. Resolves with the shell's answer; if the signal is aborted, rejects with AbortError. */
export async function pedirACaja(
  capacidad: string,
  params: Record<string, string | number | boolean>,
  signal?: AbortSignal,
  w: Ventana = (globalThis as unknown as { window: Ventana }).window,
  cuerpo?: { accion: unknown },
): Promise<RespuestaCaja> {
  return enviarACaja(cuerpo ? { ejecutar: { capacidad, params, cuerpo: cuerpo.accion } }
    : Object.keys(params).length ? { capacidad, params } : { capacidad }, signal, w);
}

export async function pedirPropia(propia: { metodo: string; ruta: string; consulta?: Record<string, string | number | boolean>; cuerpo?: unknown }, signal?: AbortSignal): Promise<RespuestaCaja> {
  return enviarACaja({ propia }, signal, (globalThis as unknown as { window: Ventana }).window);
}

async function enviarACaja(mensaje: object, signal: AbortSignal | undefined, w: Ventana): Promise<RespuestaCaja> {
  const abortada = () => new DOMException("Lectura cancelada", "AbortError");
  if (signal?.aborted) throw abortada();
  const canal = canalDe(w);
  // It can also be cancelled while the port arrives: it does not keep waiting or ask for anything afterwards.
  let soltar = () => {};
  const puerto = await (signal
    ? Promise.race([canal.puerto, new Promise<never>((_, ko) => {
        const f = () => ko(abortada());
        signal.addEventListener("abort", f, { once: true });
        soltar = () => signal.removeEventListener("abort", f);
      })]).finally(() => soltar())
    : canal.puerto);
  if (signal?.aborted) throw abortada();
  const id = `l${++canal.siguiente}`;
  return new Promise<RespuestaCaja>((ok, ko) => {
    const cancelar = () => {
      if (!canal.pendientes.delete(id)) return;
      puerto.postMessage({ v: 1, id, cancelar: true });
      ko(abortada());
    };
    canal.pendientes.set(id, (r) => { signal?.removeEventListener("abort", cancelar); ok(r); });
    signal?.addEventListener("abort", cancelar, { once: true });
    puerto.postMessage({ v: 1, id, ...mensaje });
  });
}
