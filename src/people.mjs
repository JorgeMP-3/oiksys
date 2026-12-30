// oiksys.bff-people.v1 (docs/contracts/oiksys-bff-people-v1.md): the visible name of the people whose identifier an application
// has kept, as who made a piece. Only of those who are asked for: it is not a list of the team.
import { holdsAddress } from './characters.mjs';
import { photosOf } from './photos.mjs';

export const PEOPLE_SCHEMA = 'oiksys.bff-people.v1';
export const MOST_PEOPLE = 60;
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** What was asked for in `ids`, each one once, or null when it cannot be a request of a page. */
export function askedPeople(params) {
  if ([...params.keys()].join() !== 'ids') return null;
  const ids = params.get('ids').split(',');
  return ids.length <= MOST_PEOPLE && ids.every(id => ID.test(id)) ? [...new Set(ids)] : null;
}

/** Whoever has left the company keeps their name in what they did, so their account is not looked at. Their photo is gone (photos.mjs). Of a guest, or of whoever is
 * not known, nothing is said. */
export async function peopleOf(db, membership, ids) {
  return db.tx(async tx => {
    await tx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
    const mode = await membership.current(tx), photos = await photosOf(tx, ids), people = [];
    const rows = await tx.query(`SELECT user_id, name, is_guest FROM identities i WHERE user_id = ANY($1)
      AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=i.user_id) ORDER BY user_id`, [ids]);
    for (const { user_id: id, name, is_guest } of rows) {
      if (!name.trim() || holdsAddress(name) || await membership.resolve(id, is_guest, tx, false, mode) !== false) continue;
      people.push({ id, name: name.trim(), ...(photos.has(id) ? { photo: photos.get(id) } : {}) });
    }
    return { schema_version: PEOPLE_SCHEMA, people };
  });
}
