// @oiksys/cliente · the transport of leer() inside OikSys. Written by the kit (./devkit preparar): do not edit by hand.
//
// In OikSys the tool runs in an isolated frame (oiksys-caja.v1): no cookies, no network and no access to the page that
// frames it. It does not call OikSys: it asks the shell for each read through a MessagePort the shell hands over on
// load, and the shell makes it with the session of whoever is looking, only if the capability is in the published
// manifest. Locally, against the simulator, there is no frame and leer() still uses fetch.

export type BoxAnswer =
  | { v: 1; id: string; ok: true; status: number; datos: unknown }
  | { v: 1; id: string; ok: false; status: number; code: string };

// Inside OikSys the shell's bar belongs to the page that frames the tool. There is no bar inside the frame (it cannot
// ask for nav.json), so the tool does not keep its column: it lets go of the .ox-app grid.
type BoxDocument = { querySelector(s: string): { classList: { remove(c: string): void } } | null };
export function dropBarInBox(d: BoxDocument | undefined = (globalThis as unknown as { document?: BoxDocument }).document): void {
  if (inBox() && d) d.querySelector(".ox-app[data-oiksys-shell]")?.classList.remove("ox-app");
}
dropBarInBox(); // when @oiksys/cliente loads: the tool does not have to remember

type BoxWindow = {
  parent: unknown;
  addEventListener(type: "message", f: (e: MessageEvent) => void): void;
  removeEventListener(type: "message", f: (e: MessageEvent) => void): void;
};
export type Contexto = { lugar: "pagina" | "inicio" | "cliente"; alto: "s" | "m" | "l" | null; cliente: string | null };
type Channel = { port: Promise<MessagePort>; pending: Map<string, (r: BoxAnswer) => void>; next: number };
let current: Contexto | undefined;
const listeners = new Set<(value: Contexto) => void>();
const waiting: ((value: Contexto) => void)[] = [];
function receiveContext(data: any): void {
  if (data?.tipo !== "contexto") return;
  const b = data.bloque;
  if (b !== null && (!b || !["inicio", "cliente"].includes(b.lugar) || !["s", "m", "l"].includes(b.alto))) return;
  if (b?.lugar === "cliente" ? typeof data.cliente !== "string" || !/^cl_[a-zA-Z0-9_-]+$/.test(data.cliente) : data.cliente !== null) return;
  current = { lugar: b?.lugar ?? "pagina", alto: b?.alto ?? null, cliente: data.cliente };
  for (const resolve of waiting.splice(0)) resolve(current);
  for (const listener of listeners) listener(current);
}
export function contexto(): Promise<Contexto> {
  if (!inBox()) return Promise.resolve({ lugar: "pagina", alto: null, cliente: null });
  return current ? Promise.resolve(current) : new Promise(resolve => waiting.push(resolve));
}
export function alCambiarContexto(cb: (value: Contexto) => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}
const channels = new WeakMap<object, Channel>();

/** Does it run inside a frame? There it only reads through the frame's channel. */
export function inBox(w: { parent?: unknown } | undefined = (globalThis as { window?: BoxWindow }).window): boolean {
  return w !== undefined && w.parent !== undefined && w.parent !== w;
}

function channelOf(w: BoxWindow): Channel {
  let channel = channels.get(w);
  if (channel) return channel;
  const pending = new Map<string, (r: BoxAnswer) => void>();
  const port = new Promise<MessagePort>((resolve) => {
    const receive = (e: MessageEvent) => {
      // Only the first port, and only from the page that frames it: neither another frame nor the tool itself.
      if (e.source !== w.parent || e.data?.v !== 1 || e.data?.tipo !== "oiksys-caja.v1/puerto" || !e.ports?.[0]) return;
      w.removeEventListener("message", receive);
      const p = e.ports[0];
      p.onmessage = (m: MessageEvent) => {
        receiveContext(m.data);
        const r = m.data as BoxAnswer;
        const settle = typeof r?.id === "string" ? pending.get(r.id) : undefined;
        if (settle) { pending.delete(r.id); settle(r); }
      };
      resolve(p);
    };
    w.addEventListener("message", receive);
  });
  channel = { port, pending, next: 0 };
  channels.set(w, channel);
  return channel;
}

/**
 * Listens for the port from the moment @oiksys/cliente loads: the shell sends it when the frame finishes loading, often
 * before the first read, and a message without a listener is lost.
 */
export function listenForBox(w: BoxWindow | undefined = (globalThis as unknown as { window?: BoxWindow }).window): void {
  if (w && inBox(w)) channelOf(w);
}
listenForBox();

/** Ask the shell for a read. Resolves with the shell's answer; if the signal is aborted, rejects with AbortError. */
export async function askBox(
  capability: string,
  params: Record<string, string | number | boolean>,
  signal?: AbortSignal,
  w: BoxWindow = (globalThis as unknown as { window: BoxWindow }).window,
  body?: { accion: unknown },
): Promise<BoxAnswer> {
  return sendToBox(body ? { ejecutar: { capacidad: capability, params, cuerpo: body.accion } }
    : Object.keys(params).length ? { capacidad: capability, params } : { capacidad: capability }, signal, w);
}

export async function askOwn(own: { metodo: string; ruta: string; consulta?: Record<string, string | number | boolean>; cuerpo?: unknown }, signal?: AbortSignal): Promise<BoxAnswer> {
  return sendToBox({ propia: own }, signal, (globalThis as unknown as { window: BoxWindow }).window);
}

async function sendToBox(message: object, signal: AbortSignal | undefined, w: BoxWindow): Promise<BoxAnswer> {
  const aborted = () => new DOMException("Read cancelled", "AbortError");
  if (signal?.aborted) throw aborted();
  const channel = channelOf(w);
  // It can also be cancelled while the port arrives: it does not keep waiting or ask for anything afterwards.
  let release = () => {};
  const port = await (signal
    ? Promise.race([channel.port, new Promise<never>((_, reject) => {
        const f = () => reject(aborted());
        signal.addEventListener("abort", f, { once: true });
        release = () => signal.removeEventListener("abort", f);
      })]).finally(() => release())
    : channel.port);
  if (signal?.aborted) throw aborted();
  const id = `l${++channel.next}`;
  return new Promise<BoxAnswer>((resolve, reject) => {
    const cancel = () => {
      if (!channel.pending.delete(id)) return;
      port.postMessage({ v: 1, id, cancelar: true });
      reject(aborted());
    };
    channel.pending.set(id, (r) => { signal?.removeEventListener("abort", cancel); resolve(r); });
    signal?.addEventListener("abort", cancel, { once: true });
    port.postMessage({ v: 1, id, ...message });
  });
}
