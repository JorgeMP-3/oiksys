// Search adapters query their owners on every request; they never build an index.
import { puedeUsar } from './herramientas.mjs';
import { SERVICES } from './installation.mjs';
import { myClients } from './my-clients.mjs';

export const SEARCH_LIMIT = 10;
export const SEARCH_TIMEOUT_MS = 1000;
export const SEARCH_SOURCES = ['clientes', 'herramientas'];

export async function visibleClients(permisos, personId) {
  return permisos.snapshot(async tx => {
    await permisos.comprobarCatalogo(personId, tx);
    const scope = await permisos.clients(personId, 'anuncios', 'leer', tx);
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active' ORDER BY id");
    return rows.filter(row => scope.clientes.includes(row.id)).map(({id, name}) => ({id, name}));
  });
}

export function searchAdapters({permisos, herramientas, permisoHerramienta}) {
  const directory = identity => SERVICES.plane ? visibleClients(permisos, identity.id)
    : myClients(permisos, identity, false).then(result => result.clients);
  const clientsPage = SERVICES.plane ? '/anuncios/' : '/next/clientes/';
  return [
    { fuente: 'clientes', capability: SERVICES.plane ? 'bff.clientes@1' : 'bff.my-clients@1', search: async ({identity, query}) =>
      (await directory(identity)).filter(c => c.name.toLocaleLowerCase().includes(query)).map(c =>
        ({tipo:'cliente', id:c.id, titulo:c.name, url:`${clientsPage}?cliente=${encodeURIComponent(c.id)}`})) },
    { fuente: 'herramientas', capability: null, search: async ({identity, session, query}) => {
      if (!herramientas) return [];
      const results = [];
      for (const tool of await herramientas.publicadas()) {
        if (session.tokens.provider === 'sonda' && tool.id !== session.tokens.toolId) continue;
        if (await puedeUsar(identity, tool, permisoHerramienta) && tool.titulo.toLocaleLowerCase().includes(query))
          results.push({tipo:'herramienta', id:tool.id, titulo:tool.titulo, url:tool.ruta});
      }
      return results;
    }}
  ];
}

export async function search(adapters, context, timeoutMs = SEARCH_TIMEOUT_MS) {
  const sections = await Promise.all(adapters.map(async adapter => {
    let timer;
    try {
      const results = await Promise.race([
        Promise.resolve().then(() => adapter.search(context)),
        new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); })
      ]);
      return {fuente:adapter.fuente, estado:results.length > SEARCH_LIMIT ? 'parcial' : 'ok', resultados:results.slice(0, SEARCH_LIMIT)};
    } catch {
      return {fuente:adapter.fuente, estado:'error', resultados:[]};
    } finally { clearTimeout(timer); }
  }));
  return {schema_version:'oiksys-busqueda.v1', fuentes:sections};
}
