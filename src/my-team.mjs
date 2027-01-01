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

/** Oneself, and whom this person can ask in the portal about some client that they read (oiksys-requests-v1): the rule is the one
 * of the questions, so that a page gives no name that the portal keeps back. Whoever administers has everybody in Administración,
 * and here too. It takes the turns of the questions, because it reads the permissions of everybody. */
export async function myTeam(requests, membership, roles, me) {
  const { own, few } = requests.turns;
  return own(me.id, () => few(() => requests.permissions.snapshot(async tx => ({
    schema_version: MY_TEAM_SCHEMA, people: await knownTeam(tx, requests, me, await teamNow(tx, membership, roles)),
  }))));
}

/** The same selection for an agent reading Inicio, in its own turn and transaction. */
export async function knownTeam(tx, requests, me, team) {
  const all = team.some(one => one.id === me.id && one.can_manage_roles), known = all ? null : await requests.askable(tx, me.id);
  return team.filter(({ id }) => all || id === me.id || known.has(id))
    .map(({ id, name }) => ({ id, name: readable(name) })).filter(({ name }) => name);
}
