// The names of the people an application knows only by their identifier (docs/contracts/oiksys-bff-people-v1.md).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, BEA, GUEST, OWNER, bff } from '../test-support/tools.mjs';

const path = '/api/bff/v1/people', id = n => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('the team reads the names it asks for, also of whoever has left, and nothing of a guest or of whoever is not known', async t => {
  const { server, request, signIn } = await bff(t), db = server.db, cookie = await signIn(ANA), guest = await signIn(GUEST);
  const named = async (ids, who = cookie) => { const answer = await request(`${path}?ids=${ids.join()}`, who); return { status: answer.status, body: await answer.json(), cache: answer.headers.get('cache-control') }; };
  for (const [n, name, status, is_guest] of [[1, ' Nora ', 'active', false], [2, 'Bruno', 'disabled', false], [3, 'Una clienta', 'active', true], [4, '  ', 'active', false], [5, 'nora@example.test', 'active', false], [6, 'nora＠example.test', 'active', false], [7, 'Otra', 'active', false]]) {
    await db.run('INSERT INTO oiksys_users (id, status, created) VALUES ($1,$2,0)', [id(n), status]);
    await db.run('INSERT INTO identities (user_id, name, is_guest) VALUES ($1,$2,$3) ON CONFLICT (user_id) DO UPDATE SET name=excluded.name', [id(n), name, is_guest]);
  }
  // Nora is here and Bruno has left. The rest is absent, and nothing says why; the seventh was not asked for.
  assert.deepEqual(await named([2, 1, 3, 4, 5, 6, 9, 1].map(id)), { status: 200, cache: 'private, no-store',
    body: { schema_version: 'oiksys.bff-people.v1', people: [{ id: id(1), name: 'Nora' }, { id: id(2), name: 'Bruno' }] } });
  assert.deepEqual((await named([GUEST])).body.people, []);

  // A name cannot turn round the words beside it, nor bring a line of its own, and one with nothing to see is none.
  for (const [n, name, said] of [[11, 'Nora\u202e', 'Nora'], [12, 'Nora\u2028Aprobado', 'Nora Aprobado'], [13, '\u3164', null]]) {
    await db.run('INSERT INTO oiksys_users (id, status, created) VALUES ($1,$2,0)', [id(n), 'active']);
    await db.run('INSERT INTO identities (user_id, name, is_guest) VALUES ($1,$2,$3)', [id(n), name, false]);
    assert.deepEqual((await named([id(n)])).body.people.map(one => one.name), said ? [said] : [], JSON.stringify(name));
  }

  // Neither a guest, nor whoever has not signed in.
  for (const [who, status] of [[guest, 403], [null, 401]]) {
    const answer = await request(`${path}?ids=${id(1)}`, who);
    assert.equal(answer.status, status);
    assert.doesNotMatch(await answer.text(), /Nora/);
  }
  // What no page asks for, with nothing of the database in the answer.
  for (const query of ['', '?ids=', '?ids=x', `?ids=${id(1)},`, `?ids=${id(1)}&ids=${id(2)}`, `?ids=${id(1)}&x=1`, `?x=${id(1)}`, `?ids=${Array.from({ length: 61 }, (_, n) => id(n)).join()}`])
    assert.equal((await request(path + query, cookie)).status, 400, query);
  assert.equal((await named(Array.from({ length: 60 }, (_, n) => id(n)))).body.people.length, 5);
});

test('with the classification of OikSys, whoever is a guest there has no name, whatever Plane said', async t => {
  const { peopleOf } = await import('../src/people.mjs'), { Membership } = await import('../src/membership.mjs');
  const people = [[ANA, 'Ana', true, 'team'], [BEA, 'Bea', false, 'client'], [OWNER, 'Marta', false, null]];
  const db = { tx: fn => fn(db), query: async (sql, params) => sql.startsWith('SET') ? [] : sql.includes('local_membership_mode') ? [{ mode: '1' }]
    : sql.includes('FROM identities') ? people.map(([user_id, name, is_guest]) => ({ user_id, name, is_guest })) : people.filter(([one, , , type]) => one === params[0] && type).map(([, , , member_type]) => ({ member_type })) };
  assert.deepEqual((await peopleOf(db, new Membership(db, '1'), people.map(([one]) => one))).people, [{ id: ANA, name: 'Ana' }]);
});
