// @oiksys/client · the only way to read OikSys from a tool. Written by the kit (./devkit preparar): do not edit by
// hand; `./devkit comprobar` fails if it changes.
//
// Each read is a capability of the catalogue. The tool sees no tokens or credentials: it goes with the session of
// whoever opens it, and the module that owns the capability checks their permissions again. Inside OikSys it asks the
// shell through the frame's channel (./box.ts, oiksys-caja.v1), and also in `pnpm dev`; the tests of a tool, by fetch.
import { CAPABILITIES, type CapabilityId, type CapabilityParams, type CapabilityAnswers } from "./capabilities";
import { inBox, askBox } from "./box";
import es from "./es";

/** An OikSys error, with the contract's code (`not_found`, `forbidden`…) and the HTTP status. */
export class OikSysError extends Error {
  readonly status: number;
  readonly code: string;
  readonly capability: string;
  constructor(status: number, code: string, capability: string) {
    super(`${capability}: ${status} ${code}`);
    this.name = "OikSysError";
    this.status = status;
    this.code = code;
    this.capability = capability;
  }
  /** Whoever is looking cannot see this (no session, no permission, or it does not exist for them). Not a fault of the
     tool. */
  get noAccess(): boolean {
    return this.status === 401 || this.status === 403 || this.status === 404;
  }
  /** An OikSys source does not answer: say that it is not available, never zero. */
  get unavailable(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

export type Transport = { base: string; headers: Record<string, string> };
export let transport: Transport = { base: "", headers: {} };
let actionDialogOpen = false;

/** Only for tests outside the browser: where the simulator is and which headers to send. Inside a frame it does not
   count. */
export function configureTransport(t: Partial<Transport>): void {
  transport = { ...transport, ...t };
}

/** The path of a capability with its parameters. A parameter the capability does not have is an error. */
export function capabilityPath<I extends CapabilityId>(id: I, params?: CapabilityParams[I]): string {
  const cap = CAPABILITIES[id];
  if (!cap) throw new Error(es.unknownCapability(String(id)));
  const rest: Record<string, unknown> = { ...(params ?? {}) };
  const route = cap.path.replace(/\{([^}]+)\}/g, (_, k: string) => {
    const v = rest[k];
    delete rest[k];
    if (v === undefined || v === null || v === "") throw new Error(es.missingParameter(id, k));
    return encodeURIComponent(String(v));
  });
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(rest)) {
    if (v === undefined) continue;
    if (!(cap.query as readonly string[]).includes(k)) throw new Error(es.unknownParameter(id, k));
    q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `${route}?${s}` : route;
}

/** One that only the simulator answers. While the page is written it is tried in the frame like the others. */
const unpublished = (id: CapabilityId) => (CAPABILITIES[id].published as boolean) === false && !import.meta.env?.DEV;

/** Read a capability with the identity of whoever is looking. Throws `OikSysError` if OikSys answers with an error. */
export async function readCapability<I extends CapabilityId>(
  id: I,
  params?: CapabilityParams[I],
  options: { signal?: AbortSignal } = {},
): Promise<CapabilityAnswers[I]> {
  const route = capabilityPath(id, params); // checks the parameters the same way in both transports
  if ((CAPABILITIES[id].kind as string) === "action") throw new OikSysError(403, "capacidad_no_es_lectura", id);
  // Inside a frame there is only its channel: neither a base nor configured headers open a way to fetch.
  if (inBox()) {
    if (unpublished(id)) throw new OikSysError(403, "capacidad_no_publicada", id);
    const flat: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null) flat[k] = v as string | number | boolean;
    const r = await askBox(id, flat, options.signal);
    if (!r.ok) throw new OikSysError(r.status, r.code, id);
    return r.datos as CapabilityAnswers[I];
  }
  // Outside the frame only the tests of a tool use the HTTP transport.
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new OikSysError(503, "caja_no_disponible", id);
  const url = transport.base + route;
  let r: Response;
  try {
    r = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json", ...transport.headers },
      signal: options.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new OikSysError(0, "network", id);
  }
  if (!r.ok) {
    let code = "unknown";
    try {
      code = ((await r.json()) as { error?: { code?: string } })?.error?.code ?? code;
    } catch {
      /* no JSON body */
    }
    throw new OikSysError(r.status, code, id);
  }
  return (await r.json()) as CapabilityAnswers[I];
}

/** Propose an action to the shell; the person reviews and confirms it outside the tool. */
export async function proposeAction<I extends CapabilityId>(id: I, params: CapabilityParams[I], body: unknown): Promise<{ summary: string }> {
  capabilityPath(id, params);
  if ((CAPABILITIES[id].kind as string) !== "action") throw new OikSysError(403, "capacidad_no_es_accion", id);
  const flat: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null) flat[k] = v as string | number | boolean;
  if (inBox()) {
    if (unpublished(id)) throw new OikSysError(403, "capacidad_no_publicada", id);
    const response = await askBox(id, flat, undefined, undefined, { action: body });
    if (!response.ok) throw new OikSysError(response.status, response.code, id);
    return { summary: (response.datos as { resumen: string }).resumen };
  }
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new OikSysError(503, "caja_no_disponible", id);
  const post = async (message: unknown) => {
    const r = await fetch(transport.base + '/_sim/acciones', { method: 'POST', headers: { 'content-type': 'application/json', ...transport.headers }, body: JSON.stringify(message) });
    const data = await r.json();
    if (!r.ok) throw new OikSysError(r.status, data?.error?.code ?? 'unknown', id);
    return data;
  };
  const preview = await post({ modo: 'vista_previa', capacidad: id, params: flat, cuerpo: body });
  if (typeof document === 'undefined') throw new OikSysError(503, 'dialogo_no_disponible', id);
  if (actionDialogOpen) throw new OikSysError(429, 'caja_demasiadas', id);
  actionDialogOpen = true;
  const accepted = await new Promise<boolean>(resolve => {
    const dialog = document.createElement('dialog'), title = document.createElement('h2'), summary = document.createElement('p'), details = document.createElement('dl');
    const yes = document.createElement('button'), no = document.createElement('button');
    title.textContent = `${document.title}: ${preview.titulo}`; summary.textContent = preview.resumen; yes.textContent = es.confirm; no.textContent = es.cancel;
    for (const item of preview.detalles ?? []) {
      const label = document.createElement('dt'), value = document.createElement('dd');
      label.textContent = item.etiqueta; value.textContent = item.valor; details.append(label, value);
    }
    dialog.append(title, summary, details, yes, no); document.body.append(dialog);
    const finish = (v: boolean) => { actionDialogOpen = false; dialog.remove(); resolve(v); };
    yes.addEventListener('click', e => { if (e.isTrusted) finish(true); });
    no.addEventListener('click', () => finish(false)); dialog.addEventListener('cancel', e => { e.preventDefault(); finish(false); });
    dialog.showModal(); no.focus();
  });
  if (!accepted) throw new OikSysError(0, 'cancelada_por_persona', id);
  const receipt = await post({ modo: 'confirmar', confirmacion: preview.confirmacion });
  return { summary: receipt.resumen };
}
