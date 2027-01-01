// The first days of whoever is looking: who invited them, whom they can ask for what they lack, and who gave them each client that they see
// (docs/contracts/oiksys-bff-my-arrival-v1.md). Everybody could already be told this by whoever administers; here each one reads only their own.
import { teamNow, whoGives } from './administrators.mjs';
import { holdsAddress } from './characters.mjs';
import { seenClients } from './my-clients.mjs';
import { knownTeam } from './my-team.mjs';
import { readable } from './people.mjs';
import { isCompany } from '../public/_frame/v1/known-topics.js';

export const MY_ARRIVAL_SCHEMA = 'oiksys.bff-my-arrival.v1';
const WHILE = 7 * 86_400_000, iso = at => new Date(at).toISOString();

/** When this person came in for the first time, while it is recent. Null for whoever was here before it was written down, and for
 * whoever lost their sign-in and got another: the new one is not their first. */
async function cameIn(tx, me, now) {
  const [{ first, before }] = await tx.query(`SELECT min(first_seen) AS first, coalesce(bool_or(last_seen IS NOT NULL AND first_seen IS NULL), false)
    OR EXISTS (SELECT 1 FROM oiksys_identity_audit WHERE user_id=$1 AND action='identity_unlinked') AS before FROM oiksys_identities WHERE user_id=$1`, [me]);
  return first !== null && !before && now - first < WHILE;
}

/** Who gave this person each client by name, by the lists that decide who sees a client: `*` is all of them. What comes with their role has nobody. */
async function givers(tx, me) {
  const lists = new Map();
  for (const { app, actor_id: by, new_clients: written, changed_at: at } of await tx.query(`SELECT app, actor_id, new_clients, changed_at FROM permisos_audit
    WHERE scope='persona' AND target_id=$1 AND action='leer' AND app IN ('clientes', 'anuncios', 'crm') ORDER BY id`, [me])) {
    const given = written === null ? [] : [JSON.parse(written)].flat(), before = lists.get(app) ?? new Map();
    // Whoever writes a list again with one more client only gave that one.
    lists.set(app, new Map(given.map(client => [client, before.get(client) ?? before.get('*') ?? { by, at }])));
  }
  const first = (client) => [...lists.values()].flatMap(list => list.get(client) ?? list.get('*') ?? []).sort((a, b) => a.at - b.at)[0];
  return first;
}

export async function myArrival({ permissions, membership, roles, now }, identity, planeKnown) {
  return permissions.snapshot(async tx => ({
    schema_version: MY_ARRIVAL_SCHEMA,
    arrival: await arrivalIn(tx, { membership, roles, now, clients: () => seenClients(permissions, identity, planeKnown, tx) }, identity),
  }));
}

/** The agent already has its list of clients. It asks for the people of `my-team` in the same transaction, only when new. */
export async function arrivalIn(tx, { membership, roles, now, clients, requests }, identity) {
  const me = identity.id;
  if (!await cameIn(tx, me, now())) return null;
  const [mail] = await tx.query(`SELECT a.actor AS by, a.at FROM invitations v JOIN invitation_audit a ON a.invitation_id=v.id AND a.action IN ('sent', 'resent')
    WHERE v.user_id=$1 AND v.state <> 'cancelled' ORDER BY a.id DESC LIMIT 1`, [me]);
  // Whoever installed the company, or was already here when it was, came in by nobody's hand.
  if (!mail) return null;
  const visible = await clients(), giver = await givers(tx, me), given = visible.map(({ id }) => ({ client: id, ...giver(id) }));
  const ids = [...new Set([mail.by, ...given.map(one => one.by)])].filter(id => id && id !== me);
  // Whoever has left keeps their name in what they did. A program, or the host, is nobody.
  const names = new Map((await tx.query('SELECT user_id, name FROM identities WHERE user_id = ANY($1) AND NOT EXISTS (SELECT 1 FROM sonda_principales s WHERE s.id=user_id)', [ids]))
    .map(row => [row.user_id, readable(row.name ?? '')]).filter(([, name]) => name && !holdsAddress(name)));
  const who = id => names.has(id) ? { id, name: names.get(id) } : null;
  const team = await teamNow(tx, membership, roles), eligible = whoGives(team, roles, identity);
  const may = eligible.filter(one => one.id !== me), inviter = may.find(one => one.id === mail.by);
  // Both pages use the person's own UUID for their first request. Receipts belong to the sender, even across tabs.
  const before = visible.every(one => isCompany(one.name)) ? {
    givers: eligible.slice(0, 10).filter(one => one.id !== me).map(one => one.name),
    sent: Boolean((await tx.query('SELECT 1 FROM problem_receipts WHERE sender=$1 AND request_id=$1', [me])).length),
  } : null;
  return {
    invited: { by: who(mail.by), at: iso(mail.at) },
    // The identifier only of who is already named here: of the others, the name and nothing else, as in `administrators`.
    ask: inviter ? who(inviter.id) : may.length ? { name: may[0].name } : null,
    given: given.map(({ client, by, at }) => ({ client, by: by ? who(by) : null, at: by ? iso(at) : null })),
    ...(before ? { before_clients: before } : requests ? { askable: await knownTeam(tx, requests, identity, team) } : {}),
  };
}
