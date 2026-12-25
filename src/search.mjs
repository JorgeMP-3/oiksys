// Search adapters query their owners on every request; they never build an index.
import { puedeUsar } from './herramientas.mjs';
import { SERVICES } from './installation.mjs';
import { myClients } from './my-clients.mjs';

export const SEARCH_LIMIT = 10;
export const SEARCH_TIMEOUT_MS = 1000;
// Without capitals nor accents, as the pages are found in the browser: «optica» finds «Óptica».
export const fold = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const SEARCH_SOURCES = ['clientes', 'herramientas'];

// The older bff.clientes capability is specific to Ads. Search can also open a directory entry on its own.
async function clientRows(permisos, personId, includeDirectory) {
  return permisos.snapshot(async tx => {
    await permisos.comprobarCatalogo(personId, tx);
    const read = async app => {
      const { clientes } = await permisos.clients(personId, app, 'leer', tx);
      if (!Array.isArray(clientes)) throw new Error('permisos_invalidos');
      return new Set(clientes);
    };
    const ads = await read('anuncios'), directory = includeDirectory ? await read('clientes') : null;
    const rows = await tx.query("SELECT id, name FROM oiksys_clients WHERE state = 'active' ORDER BY id");
    return rows.filter(row => ads.has(row.id) || directory?.has(row.id))
      .map(({id, name}) => ({id, name, ads: ads.has(id)}));
  });
}

export async function visibleClients(permisos, personId) {
  return (await clientRows(permisos, personId, false)).map(({id, name}) => ({id, name}));
}

export function searchAdapters({permisos, herramientas, permisoHerramienta}) {
  const directory = identity => SERVICES.plane ? clientRows(permisos, identity.id, true)
    : myClients(permisos, identity, false).then(result => result.clients);
  return [
    { fuente: 'clientes', capability: SERVICES.plane ? 'bff.clientes@1' : 'bff.my-clients@1', search: async ({identity, query}) =>
      (await directory(identity)).filter(c => fold(c.name).includes(fold(query))).map(c =>
        ({tipo:'cliente', id:c.id, titulo:c.name, url:`${c.ads ? '/anuncios/' : '/next/clientes/'}?cliente=${encodeURIComponent(c.id)}`})) },
    { fuente: 'herramientas', capability: null, search: async ({identity, session, query}) => {
      if (!herramientas) return [];
      const results = [];
      for (const tool of await herramientas.publicadas()) {
        if (session.tokens.provider === 'sonda' && tool.id !== session.tokens.toolId) continue;
        if (await puedeUsar(identity, tool, permisoHerramienta) && fold(tool.titulo).includes(fold(query)))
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
