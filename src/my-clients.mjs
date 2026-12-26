import { CLIENT_ID } from './clients.mjs';
import { SERVICES } from './installation.mjs';

export const MY_CLIENTS_SCHEMA = 'oiksys.bff-my-clients.v1';
export const LOCAL_CLIENT_READS = ['anuncios', 'crm', 'clientes'];

// The current Plane link of each active client: `valid_to IS NULL` is the link in force; `plane_history` is never read.
const ACTIVE_WITH_LINK = `SELECT c.id, c.name, l.project_id::text AS project_id
  FROM oiksys_clients c LEFT JOIN oiksys_client_plane_links l ON l.client_id = c.id AND l.valid_to IS NULL
  WHERE c.state = 'active'`;

function scope(result) {
  if (typeof result?.todos !== 'boolean' || !Array.isArray(result.clientes)
    || result.clientes.some(id => typeof id !== 'string' || !CLIENT_ID.test(id))) throw new Error('permisos_invalidos');
  return new Set(result.clientes);
}
export const byClientName = (a, b) => {
  const x = a.name.toLocaleLowerCase('es'), y = b.name.toLocaleLowerCase('es');
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

// The directory and application grants share one snapshot with the registry. A failed read aborts the list.
// Only membership verified for this request can reveal a project ID. Listing a client grants no application data.
export async function myClients(permissions, identity, planeKnown) {
  const known = SERVICES.plane && planeKnown === true;
  const projects = new Set((known && Array.isArray(identity.projects) ? identity.projects : [])
    .map(project => typeof project?.id === 'string' ? project.id.toLowerCase() : null).filter(Boolean));
  return permissions.snapshot(async tx => {
    await permissions.checkCatalogue(identity.id, tx);
    const scopes = [];
    for (const app of LOCAL_CLIENT_READS) scopes.push(scope(await permissions.clients(identity.id, app, 'leer', tx)));
    const [ads, crm, directory] = scopes;
    const rows = await tx.query(ACTIVE_WITH_LINK);
    const clients = [];
    for (const row of rows) {
      const member = typeof row.project_id === 'string' && projects.has(row.project_id.toLowerCase());
      const throughApp = member || ads.has(row.id) || crm.has(row.id);
      if (!throughApp && !directory.has(row.id)) continue;
      clients.push({ id: row.id, name: row.name, plane_project_id: member ? row.project_id.toLowerCase() : null,
        ...(!throughApp ? { directory_only: true } : {}) });
    }
    return { schema_version: MY_CLIENTS_SCHEMA, plane_membership_known: known, clients: clients.sort(byClientName) };
  });
}
