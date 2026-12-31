import { CLIENT_ID } from './clients.mjs';
import { SERVICES } from './installation.mjs';
import { colours } from '../public/_frame/v1/client-card-model.js';

export const MY_CLIENTS_SCHEMA = 'oiksys.bff-my-clients.v1';
/** The portal adds it to the catalogue of any company, so that a tool can always begin with the clients of whoever looks. */
export const CLIENTS_READ = { '/api/bff/v1/my-clients': { get: { operationId: 'bff.my-clients',
  summary: 'Active clients visible through directory, Ads or CRM read access or current Plane project membership', 'x-oiksys-capacidad': {
    id: 'bff.my-clients', version: '1', dueno: 'bff', contrato: MY_CLIENTS_SCHEMA, documento: 'https://oiksys.example/docs/contracts/oiksys-bff-my-clients-v1.md',
    tipo: 'lectura', permisos: [], por_cliente: false, acceso: 'propio', visibilidad: 'equipo', estabilidad: 'estable', datos_personales: false, consumidores: ['shell'] } } } };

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
const planeUsed = planeKnown => SERVICES.plane && planeKnown === true;

/** The clients that this person sees now, for whatever reason, in the transaction of whoever calls. Whatever is as private as the client asks here
 * (the list, the card, the logo), so that none of them can say another thing. */
export async function seenClients(permissions, identity, planeKnown, tx) {
  const projects = new Set((planeUsed(planeKnown) && Array.isArray(identity.projects) ? identity.projects : [])
    .map(project => typeof project?.id === 'string' ? project.id.toLowerCase() : null).filter(Boolean));
  await permissions.checkCatalogue(identity.id, tx);
  const ads = scope(await permissions.clients(identity.id, 'anuncios', 'leer', tx));
  const crm = scope(await permissions.clients(identity.id, 'crm', 'leer', tx));
  const directory = scope(await permissions.clients(identity.id, 'clientes', 'leer', tx));
  const rows = await tx.query(ACTIVE_WITH_LINK);
  const clients = [];
  for (const row of rows) {
    const member = typeof row.project_id === 'string' && projects.has(row.project_id.toLowerCase());
    const throughApp = member || ads.has(row.id) || crm.has(row.id);
    if (!throughApp && !directory.has(row.id)) continue;
    clients.push({ id: row.id, name: row.name, plane_project_id: member ? row.project_id.toLowerCase() : null,
      ...(!throughApp ? { directory_only: true } : {}) });
  }
  return clients;
}

export const LOOK = 'colour, logo_id, logo_width, logo_height, logo_on';
/** What a client looks like, from the columns of `LOOK`: each one is null when it has none. */
export const lookOf = (client, row) => ({
  logo: row?.logo_id ? { src: `/api/bff/v1/clients/${client}/logo/${row.logo_id}.png`, width: row.logo_width, height: row.logo_height, on: row.logo_on } : null,
  colour: row?.colour ? colours(row.colour) : null });

// The directory and application grants share one snapshot with the registry. A failed read aborts the list.
// Only membership verified for this request can reveal a project ID. Listing a client grants no application data.
export async function myClients(permissions, identity, planeKnown) {
  return permissions.snapshot(async tx => {
    const clients = await seenClients(permissions, identity, planeKnown, tx);
    const cards = new Map((await tx.query(`SELECT client_id, line, ${LOOK} FROM oiksys_client_cards WHERE client_id = ANY($1)`, [clients.map(client => client.id)]))
      .map(row => [row.client_id, row]));
    const looks = client => Object.fromEntries(Object.entries({ line: cards.get(client.id)?.line, ...lookOf(client.id, cards.get(client.id)) }).filter(([, value]) => value));
    return { schema_version: MY_CLIENTS_SCHEMA, plane_membership_known: planeUsed(planeKnown),
      clients: clients.map(client => ({ ...client, ...looks(client) })).sort(byName) };
  });
}
