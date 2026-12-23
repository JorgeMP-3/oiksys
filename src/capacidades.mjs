import { readFile } from 'node:fs/promises';
import { APPS, ACTIONS, APP_ACTIONS } from './permisos.mjs';
import { accionDeEquipo } from './herramientas.mjs';
import { installationFile } from './installation.mjs';

// The output only copies known public fields; it never copies gates or the whole OpenAPI.
export function leerCatalogo(foto) {
  if (!foto || !/^[0-9a-f]{40}$/.test(foto.oiksys_sha ?? '') || foto.catalogo?.openapi !== '3.1.0'
    || foto.catalogo?.info?.['x-oiksys-catalogo'] !== 'oiksys-capacidades.v1'
    || !foto.catalogo.paths || typeof foto.catalogo.paths !== 'object' || Array.isArray(foto.catalogo.paths)) throw new Error('catalogo_invalido');
  const capacidades = [], ids = new Set();
  for (const [ruta, item] of Object.entries(foto.catalogo.paths)) {
    if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*(?:\/[a-zA-Z0-9{}_.-]+)*\/?$/.test(ruta) || ruta.includes('..') || ruta.includes('/internal/')) throw new Error('catalogo_invalido');
    const method = item?.get ? 'get' : 'post';
    if (!item || typeof item !== 'object' || Object.keys(item).some(key => key !== method)) throw new Error('catalogo_invalido');
    const op = item[method], cap = op?.['x-oiksys-capacidad'];
    const action = cap?.tipo === 'accion';
    if (!cap || cap.visibilidad !== 'equipo' || (action ? method !== 'post' || !accionDeEquipo(cap, op) : method !== 'get' || cap.tipo !== 'lectura' || !['persona', 'propio'].includes(cap.acceso)) || cap.estabilidad !== 'estable'
      || cap.datos_personales !== false || typeof cap.por_cliente !== 'boolean'
      || !/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(cap.id ?? '') || op.operationId !== cap.id
      || typeof cap.version !== 'string' || !/^[1-9][0-9]*$/.test(cap.version) || ids.has(`${cap.id}@${cap.version}`)
      || typeof cap.dueno !== 'string' || !/^[a-z][a-z0-9-]*$/.test(cap.dueno) || ruta.split('/')[2] !== cap.dueno
      || typeof cap.contrato !== 'string' || !cap.contrato || typeof cap.documento !== 'string' || !/^https:\/\//.test(cap.documento)
      || typeof op.summary !== 'string' || !op.summary || !Array.isArray(cap.permisos)
      // A self-read (acceso: propio, oiksys-capacidades.v1 §3) has no permission and no client scope; persona needs one.
      || (cap.acceso === 'persona' ? !cap.permisos.length : cap.permisos.length || cap.por_cliente)) throw new Error('catalogo_invalido');
    const permisos = cap.permisos.map(value => {
      if (typeof value !== 'string') throw new Error('catalogo_invalido');
      const [app, accion, extra] = value.split(':');
      if (extra !== undefined || !APPS.some(a => a.id === app) || !(APP_ACTIONS[app] ?? ACTIONS).includes(accion)) throw new Error('catalogo_invalido');
      return { app, accion, nombre: value };
    });
    if (cap.por_cliente && !permisos.some(p => APPS.find(a => a.id === p.app).por_cliente)) throw new Error('catalogo_invalido');
    if ([cap.documento, op.summary].some(value => /\/internal\//i.test(value))) throw new Error('catalogo_invalido');
    ids.add(`${cap.id}@${cap.version}`);
    if (action) continue;
    capacidades.push({ id: cap.id, version: cap.version, dueno: cap.dueno, contrato: cap.contrato, documento: cap.documento,
      descripcion: op.summary, metodo: 'GET', ruta, permisos: permisos.map(p => p.nombre), por_cliente: cap.por_cliente, comprobaciones: permisos });
  }
  return { sha: foto.oiksys_sha, capacidades };
}

export async function disponibles(foto, permisos, persona) {
  const catalogo = leerCatalogo(foto);
  // A single transaction: the same computation as /internal/permisos/v1/clientes, with the same registry and
  // permissions.
  return permisos.snapshot(async tx => {
    await permisos.comprobarCatalogo(persona, tx);
    const cache = new Map(), visibles = [];
    for (const cap of catalogo.capacidades) {
      let permitido = true, todos = true, clientes = null;
      for (const { app, accion } of cap.comprobaciones) {
        const key = `${app}:${accion}`, target = APPS.find(a => a.id === app);
        if (!cache.has(key)) cache.set(key, target.por_cliente
          ? await permisos.clients(persona, app, accion, tx)
          : await permisos.check(persona, app, accion, null, tx));
        const alcance = cache.get(key);
        if (!target.por_cliente) {
          if (typeof alcance?.permitido !== 'boolean') throw new Error('permisos_invalidos');
          if (!alcance.permitido) permitido = false;
          continue;
        }
        if (typeof alcance?.todos !== 'boolean' || !Array.isArray(alcance.clientes)
          || alcance.clientes.some(id => typeof id !== 'string' || !/^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(id))) throw new Error('permisos_invalidos');
        todos &&= alcance.todos;
        clientes = clientes === null ? alcance.clientes : clientes.filter(id => alcance.clientes.includes(id));
      }
      if (!permitido || (!todos && !clientes?.length)) continue;
      const { comprobaciones, ...publico } = cap;
      visibles.push({ ...publico, alcance: { todos, clientes: clientes ?? [] } });
    }
    return { schema_version: 'oiksys.capacidades-disponibles.v1', catalogo_sha: catalogo.sha, capacidades: visibles };
  });
}

export async function catalogoEmpaquetado() {
  return JSON.parse(await readFile(installationFile('capabilities.json'), 'utf8'));
}
