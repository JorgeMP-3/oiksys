import { readFile } from 'node:fs/promises';
import { APPS, ACTIONS, APP_ACTIONS } from './permissions.mjs';
import { namesAllowed } from '../devkit/modules/box.mjs';
import { isTeamAction } from './tools.mjs';
import { installationFile } from './installation.mjs';
import { MY_CLIENTS_SCHEMA } from './my-clients.mjs';
import { NAME_READS } from './my-team.mjs';

// The output only copies known public fields; it never copies gates or the whole OpenAPI.
export function readCatalogue(snapshot) {
  if (!snapshot || !/^[0-9a-f]{40}$/.test(snapshot.oiksys_sha ?? '') || snapshot.catalogo?.openapi !== '3.1.0'
    || snapshot.catalogo?.info?.['x-oiksys-catalogo'] !== 'oiksys-capacidades.v1'
    || !snapshot.catalogo.paths || typeof snapshot.catalogo.paths !== 'object' || Array.isArray(snapshot.catalogo.paths)) throw new Error('catalogo_invalido');
  const capabilities = [], ids = new Set();
  for (const [route, item] of Object.entries(snapshot.catalogo.paths)) {
    if (!/^\/api\/[a-z0-9-]+\/v[1-9][0-9]*(?:\/[a-zA-Z0-9{}_.-]+)*\/?$/.test(route) || route.includes('..') || route.includes('/internal/')) throw new Error('catalogo_invalido');
    const method = item?.get ? 'get' : 'post';
    if (!item || typeof item !== 'object' || Object.keys(item).some(key => key !== method)) throw new Error('catalogo_invalido');
    const op = item[method], cap = op?.['x-oiksys-capacidad'];
    const action = cap?.tipo === 'accion';
    if (!cap || cap.visibilidad !== 'equipo' || (action ? method !== 'post' || !isTeamAction(cap, op) : method !== 'get' || cap.tipo !== 'lectura' || !['persona', 'propio'].includes(cap.acceso)) || cap.estabilidad !== 'estable'
      || !namesAllowed(cap) || typeof cap.por_cliente !== 'boolean'
      || !/^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$/.test(cap.id ?? '') || op.operationId !== cap.id
      || typeof cap.version !== 'string' || !/^[1-9][0-9]*$/.test(cap.version) || ids.has(`${cap.id}@${cap.version}`)
      || typeof cap.dueno !== 'string' || !/^[a-z][a-z0-9-]*$/.test(cap.dueno) || route.split('/')[2] !== cap.dueno
      || typeof cap.contrato !== 'string' || !cap.contrato || typeof cap.documento !== 'string' || !/^https:\/\//.test(cap.documento)
      || typeof op.summary !== 'string' || !op.summary || !Array.isArray(cap.permisos)
      // A self-read (acceso: propio, oiksys-capacidades.v1 §3) has no permission and no client scope; persona needs one.
      || (cap.acceso === 'persona' ? !cap.permisos.length : cap.permisos.length || cap.por_cliente)) throw new Error('catalogo_invalido');
    const permissions = cap.permisos.map(value => {
      if (typeof value !== 'string') throw new Error('catalogo_invalido');
      const [app, action, extra] = value.split(':');
      if (extra !== undefined || !APPS.some(a => a.id === app) || !(APP_ACTIONS[app] ?? ACTIONS).includes(action)) throw new Error('catalogo_invalido');
      return { app, accion: action, nombre: value };
    });
    if (cap.por_cliente && !permissions.some(p => APPS.find(a => a.id === p.app).por_cliente)) throw new Error('catalogo_invalido');
    if ([cap.documento, op.summary].some(value => /\/internal\//i.test(value))) throw new Error('catalogo_invalido');
    ids.add(`${cap.id}@${cap.version}`);
    if (action) continue;
    capabilities.push({ id: cap.id, version: cap.version, dueno: cap.dueno, contrato: cap.contrato, documento: cap.documento,
      descripcion: op.summary, metodo: 'GET', ruta: route, permisos: permissions.map(p => p.nombre), por_cliente: cap.por_cliente, comprobaciones: permissions });
  }
  return { sha: snapshot.oiksys_sha, capacidades: capabilities };
}

export async function availableCapabilities(snapshot, permissions, person) {
  const catalogue = readCatalogue(snapshot);
  // A single transaction: the same computation as /internal/permisos/v1/clientes, with the same registry and
  // permissions.
  return permissions.snapshot(async tx => {
    await permissions.checkCatalogue(person, tx);
    const cache = new Map(), visible = [];
    for (const cap of catalogue.capacidades) {
      let allowed = true, all = true, clients = null;
      for (const { app, accion: action } of cap.comprobaciones) {
        const key = `${app}:${action}`, target = APPS.find(a => a.id === app);
        if (!cache.has(key)) cache.set(key, target.por_cliente
          ? await permissions.clients(person, app, action, tx)
          : await permissions.check(person, app, action, null, tx));
        const scope = cache.get(key);
        if (!target.por_cliente) {
          if (typeof scope?.permitido !== 'boolean') throw new Error('permisos_invalidos');
          if (!scope.permitido) allowed = false;
          continue;
        }
        if (typeof scope?.todos !== 'boolean' || !Array.isArray(scope.clientes)
          || scope.clientes.some(id => typeof id !== 'string' || !/^cl_[0-9a-hjkmnp-tv-z]{26}$/.test(id))) throw new Error('permisos_invalidos');
        all &&= scope.todos;
        clients = clients === null ? scope.clientes : clients.filter(id => scope.clientes.includes(id));
      }
      if (!allowed || (!all && !clients?.length)) continue;
      const { comprobaciones, ...publicFields } = cap;
      visible.push({ ...publicFields, alcance: { todos: all, clientes: clients ?? [] } });
    }
    return { schema_version: 'oiksys.capacidades-disponibles.v1', catalogo_sha: catalogue.sha, capacidades: visible };
  });
}

// The portal adds it to the catalogue of any company, so that a tool can always begin with the clients of whoever looks.
const CLIENTS_READ = { '/api/bff/v1/my-clients': { get: { operationId: 'bff.my-clients',
  summary: 'Active clients visible through directory, Ads or CRM read access or current Plane project membership', 'x-oiksys-capacidad': {
    id: 'bff.my-clients', version: '1', dueno: 'bff', contrato: MY_CLIENTS_SCHEMA, documento: 'https://oiksys.example/docs/contracts/oiksys-bff-my-clients-v1.md',
    tipo: 'lectura', permisos: [], por_cliente: false, acceso: 'propio', visibilidad: 'equipo', estabilidad: 'estable', datos_personales: false, consumidores: ['shell'] } } } };
const NO_FILE = JSON.stringify({ oiksys_sha: '0'.repeat(40), catalogo: { openapi: '3.1.0', info: { 'x-oiksys-catalogo': 'oiksys-capacidades.v1' }, paths: {} } });
/** What the file of the installation says and, in every company, what the portal answers by itself. The installer writes no file: that
 * company has only the second. One that cannot be read or understood is an error, never an empty one. */
export async function packagedFrom(file) {
  const snapshot = JSON.parse(await readFile(file, 'utf8').catch(error => { if (error.code === 'ENOENT') return NO_FILE; throw error; }));
  // The one of the file counts, also at another address: said twice, the catalogue would not be valid and no tool would read anything.
  const said = Object.values(snapshot.catalogo.paths ?? {}).some(item => { const cap = item?.get?.['x-oiksys-capacidad']; return cap?.id === 'bff.my-clients' && cap.version === '1'; });
  return { ...snapshot, catalogo: { ...snapshot.catalogo, paths: { ...(said ? {} : CLIENTS_READ), ...snapshot.catalogo.paths, ...NAME_READS } } };
}
export const packagedCatalogue = () => packagedFrom(installationFile('capabilities.json'));
