// @oiksys/cliente · the only way to read OikSys from a tool. Written by the kit (./devkit preparar): do not edit by
// hand; `./devkit comprobar` fails if it changes.
//
// Each read is a capability of the catalogue. The tool sees no tokens or credentials: it goes with the session of
// whoever opens it, and the module that owns the capability checks their permissions again. Inside OikSys it asks the
// shell through the frame's channel (./caja.ts, oiksys-caja.v1); locally, against the simulator, by fetch.
import { CAPACIDADES, type IdCapacidad, type Parametros, type Respuestas } from "./capacidades";
import { enCaja, pedirACaja } from "./caja";

/** An OikSys error, with the contract's code (`not_found`, `forbidden`…) and the HTTP status. */
export class ErrorOikSys extends Error {
  readonly status: number;
  readonly code: string;
  readonly capacidad: string;
  constructor(status: number, code: string, capacidad: string) {
    super(`${capacidad}: ${status} ${code}`);
    this.name = "ErrorOikSys";
    this.status = status;
    this.code = code;
    this.capacidad = capacidad;
  }
  /** Whoever is looking cannot see this (no session, no permission, or it does not exist for them). Not a fault of the
     tool. */
  get sinAcceso(): boolean {
    return this.status === 401 || this.status === 403 || this.status === 404;
  }
  /** An OikSys source does not answer: show «no disponible», never zero. */
  get noDisponible(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

export type Transporte = { base: string; cabeceras: Record<string, string> };
export let transporte: Transporte = { base: "", cabeceras: {} };
let actionDialogOpen = false;

/** Only for tests outside the browser: where the simulator is and which headers to send. Inside a frame it does not
   count. */
export function configurarTransporte(t: Partial<Transporte>): void {
  transporte = { ...transporte, ...t };
}

/** The path of a capability with its parameters. A parameter the capability does not have is an error. */
export function rutaDe<I extends IdCapacidad>(id: I, params?: Parametros[I]): string {
  const cap = CAPACIDADES[id];
  if (!cap) throw new Error(`capacidad desconocida: ${String(id)}`);
  const resto: Record<string, unknown> = { ...(params ?? {}) };
  const ruta = cap.ruta.replace(/\{([^}]+)\}/g, (_, k: string) => {
    const v = resto[k];
    delete resto[k];
    if (v === undefined || v === null || v === "") throw new Error(`${id}: falta ${k}`);
    return encodeURIComponent(String(v));
  });
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(resto)) {
    if (v === undefined) continue;
    if (!(cap.query as readonly string[]).includes(k)) throw new Error(`${id}: parámetro desconocido ${k}`);
    q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `${ruta}?${s}` : ruta;
}

/** Read a capability with the identity of whoever is looking. Throws `ErrorOikSys` if OikSys answers with an error. */
export async function leer<I extends IdCapacidad>(
  id: I,
  params?: Parametros[I],
  opciones: { signal?: AbortSignal } = {},
): Promise<Respuestas[I]> {
  const ruta = rutaDe(id, params); // checks the parameters the same way in both transports
  if ((CAPACIDADES[id].tipo as string) === "accion") throw new ErrorOikSys(403, "capacidad_no_es_lectura", id);
  // Inside a frame there is only its channel: neither a base nor configured headers open a way to fetch.
  if (enCaja()) {
    if ((CAPACIDADES[id].publicada as boolean) === false) throw new ErrorOikSys(403, "capacidad_no_publicada", id);
    const plano: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null) plano[k] = v as string | number | boolean;
    const r = await pedirACaja(id, plano, opciones.signal);
    if (!r.ok) throw new ErrorOikSys(r.status, r.code, id);
    return r.datos as Respuestas[I];
  }
  // Outside the frame only local development can use the HTTP transport.
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new ErrorOikSys(503, "caja_no_disponible", id);
  const url = transporte.base + ruta;
  let r: Response;
  try {
    r = await fetch(url, {
      method: "GET",
      credentials: "same-origin",
      headers: { Accept: "application/json", ...transporte.cabeceras },
      signal: opciones.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ErrorOikSys(0, "network", id);
  }
  if (!r.ok) {
    let code = "unknown";
    try {
      code = ((await r.json()) as { error?: { code?: string } })?.error?.code ?? code;
    } catch {
      /* no JSON body */
    }
    throw new ErrorOikSys(r.status, code, id);
  }
  return (await r.json()) as Respuestas[I];
}

/** Propose an action to the shell; the person reviews and confirms it outside the tool. */
export async function ejecutar<I extends IdCapacidad>(id: I, params: Parametros[I], cuerpo: unknown): Promise<{ resumen: string }> {
  rutaDe(id, params);
  if ((CAPACIDADES[id].tipo as string) !== "accion") throw new ErrorOikSys(403, "capacidad_no_es_accion", id);
  const plano: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(params ?? {})) if (v !== undefined && v !== null) plano[k] = v as string | number | boolean;
  if (enCaja()) {
    if ((CAPACIDADES[id].publicada as boolean) === false) throw new ErrorOikSys(403, "capacidad_no_publicada", id);
    const response = await pedirACaja(id, plano, undefined, undefined, { accion: cuerpo });
    if (!response.ok) throw new ErrorOikSys(response.status, response.code, id);
    return response.datos as { resumen: string };
  }
  if (import.meta.env?.PROD || (typeof window !== "undefined" && !import.meta.env?.DEV)) throw new ErrorOikSys(503, "caja_no_disponible", id);
  const post = async (body: unknown) => {
    const r = await fetch(transporte.base + '/_sim/acciones', { method: 'POST', headers: { 'content-type': 'application/json', ...transporte.cabeceras }, body: JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw new ErrorOikSys(r.status, data?.error?.code ?? 'unknown', id);
    return data;
  };
  const preview = await post({ modo: 'vista_previa', capacidad: id, params: plano, cuerpo });
  if (typeof document === 'undefined') throw new ErrorOikSys(503, 'dialogo_no_disponible', id);
  if (actionDialogOpen) throw new ErrorOikSys(429, 'caja_demasiadas', id);
  actionDialogOpen = true;
  const accepted = await new Promise<boolean>(resolve => {
    const dialog = document.createElement('dialog'), title = document.createElement('h2'), summary = document.createElement('p'), details = document.createElement('dl');
    const yes = document.createElement('button'), no = document.createElement('button');
    title.textContent = `${document.title}: ${preview.titulo}`; summary.textContent = preview.resumen; yes.textContent = 'Confirmar'; no.textContent = 'Cancelar';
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
  if (!accepted) throw new ErrorOikSys(0, 'cancelada_por_persona', id);
  const receipt = await post({ modo: 'confirmar', confirmacion: preview.confirmacion });
  return { resumen: receipt.resumen };
}
