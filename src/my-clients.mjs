import { CLIENT_ID } from './clientes.mjs';

export const MY_CLIENTS_SCHEMA = 'oiksys.bff-my-clients.v1';

// The current Plane link of each active client: `valid_to IS NULL` is the link in force; `plane_history` is never read.
const ACTIVE_WITH_LINK = `SELECT c.id, c.name, l.project_id::text AS project_id
  FROM oiksys_clients c LEFT JOIN oiksys_client_plane_links l ON l.client_id = c.id AND l.valid_to IS NULL
  WHERE c.state = 'active'`;

function scope(result) {
  if (typeof result?.todos !== 'boolean' || !Array.isArray(result.clientes)
    || result.clientes.some(id => typeof id !== 'string' || !CLIENT_ID.test(id))) throw new Error('permisos_invalidos');
  return new Set(result.clientes);
}
const byName = (a, b) => {
  const x = a.name.toLocaleLowerCase('es'), y = b.name.toLocaleLowerCase('es');
  return x < y ? -1 : x > y ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

// «My clients» (bff.my-clients@1, oiksys-app#948): the active clients the caller may see through Ads · read, CRM · read
// or membership of the client's current Plane project. The registry and both panel lists come from one snapshot; any
// failure throws (503), never a partial list. Membership is what the request's identity already carries
// (`identity.projects`): this read makes no Plane request. `planeKnown` says those projects came from Plane in this
// request; otherwise (no Plane credentials, or Plane down and the OikSys identity served, #226) rule 3 is not applied
// and the answer says so with `plane_membership_known: false`.
// It grants nothing: each owner checks its own permission again.
export async function myClients(permisos, identity, planeKnown) {
  const known = planeKnown === true;
  const projects = new Set((known && Array.isArray(identity.projects) ? identity.projects : [])
    .map(project => typeof project?.id === 'string' ? project.id.toLowerCase() : null).filter(Boolean));
  return permisos.snapshot(async tx => {
    await permisos.comprobarCatalogo(identity.id, tx);
    const ads = scope(await permisos.clients(identity.id, 'anuncios', 'leer', tx));
    const crm = scope(await permisos.clients(identity.id, 'crm', 'leer', tx));
    const rows = await tx.query(ACTIVE_WITH_LINK);
    const clients = [];
    for (const row of rows) {
      const member = typeof row.project_id === 'string' && projects.has(row.project_id.toLowerCase());
      if (member || ads.has(row.id) || crm.has(row.id))
        clients.push({ id: row.id, name: row.name, plane_project_id: member ? row.project_id.toLowerCase() : null });
    }
    return { schema_version: MY_CLIENTS_SCHEMA, plane_membership_known: known, clients: clients.sort(byName) };
  });
}
