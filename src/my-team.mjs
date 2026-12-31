// Who is looking, and whom of the team that person may know of: what a page of a tool can ask for, each apart
// (docs/contracts/oiksys-bff-my-team-v1.md). Only identifiers and names.
import { teamNow } from './administrators.mjs';
import { holdsAddress } from './characters.mjs';
import { readable } from './people.mjs';

export const MY_NAME_SCHEMA = 'oiksys.bff-my-name.v1', MY_TEAM_SCHEMA = 'oiksys.bff-my-team.v1';

const capability = (name, summary) => ({ get: { operationId: `bff.${name}`, summary, 'x-oiksys-capacidad': {
  id: `bff.${name}`, version: '1', dueno: 'bff', contrato: `oiksys.bff-${name}.v1`, documento: 'https://oiksys.example/docs/contracts/oiksys-bff-my-team-v1.md',
  tipo: 'lectura', permisos: [], por_cliente: false, acceso: 'propio', visibilidad: 'equipo', estabilidad: 'estable', datos_personales: true, consumidores: ['herramienta:*'] } } });
/** The portal adds them to the catalogue of any company. They do not go in the file of the installation, which a version of
 * before also reads: with one entry that it does not admit, it would leave every tool without a single read. */
export const NAME_READS = { '/api/bff/v1/my-name': capability('my-name', 'Who is looking: their identifier and their name'),
  '/api/bff/v1/my-team': capability('my-team', 'The people of the team that the caller may know of') };

/** `name` is null when there is none that can be shown. */
export function myName({ id, display_name: written }) {
  const name = readable(written ?? '');
  return { schema_version: MY_NAME_SCHEMA, id, name: name && !holdsAddress(name) ? name : null };
}

/** Oneself, and whoever writes or confirms what is known of a client that this person reads, who is whom they can ask
 * (oiksys-requests-v1). Whoever administers has everybody in Administración, and here too. */
export async function myTeam(permissions, membership, roles, me) {
  return permissions.snapshot(async tx => {
    const team = await teamNow(tx, membership, roles), all = team.some(one => one.id === me.id && one.can_manage_roles);
    const known = all ? null : await permissions.colleagues(me.id, team.map(one => one.id), tx);
    return { schema_version: MY_TEAM_SCHEMA, people: team.filter(({ id }) => all || id === me.id || known.has(id))
      .map(({ id, name }) => ({ id, name: readable(name) })).filter(({ name }) => name) };
  });
}
