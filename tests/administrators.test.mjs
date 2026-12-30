import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ANA, BEA, GUEST, OWNER, bff } from '../test-support/tools.mjs';
import { administrators } from '../src/administrators.mjs';
import { Membership } from '../src/membership.mjs';
import { RoleStore } from '../src/roles.mjs';

const path = '/api/bff/v1/administrators';

test('bounded queries and effective role parity for mixed memberships', async () => {
  const people = [
    { id: OWNER, name: 'Owner', is_guest: false, member_type: 'team', role: null },
    { id: ANA, name: 'Assigned', is_guest: false, member_type: 'team', role: 'admin' },
    { id: BEA, name: 'Local team', is_guest: true, member_type: 'team', role: 'admin' },
    { id: GUEST, name: 'Local guest', is_guest: false, member_type: 'client', role: 'admin' },
    { id: 'demoted', name: 'Demoted', is_guest: false, member_type: 'team', role: 'paid' },
    { id: 'disabled', name: 'Disabled', is_guest: false, member_type: 'team', role: 'admin', disabled: true },
    { id: 'unnamed', name: '', is_guest: false, member_type: 'team', role: 'admin' },
  ];
  let count = 0, data = people;
  const db = {
    tx: async fn => fn(db),
    query: async (sql, params) => {
      count++;
      if (sql.startsWith('SET TRANSACTION')) return [];
      if (sql.includes('FROM local_membership_mode')) return [{ mode: '1' }];
      if (sql.includes('FROM oiksys_users')) return data.map(p => ({ ...p, status: p.disabled ? 'disabled' : 'active' })).filter(p => params[0].includes(p.status));
      if (sql === 'SELECT user_id, member_type FROM local_membership') return data.map(p => ({ user_id: p.id, member_type: p.member_type }));
      if (sql === 'SELECT key, value FROM settings') return [];
      if (sql.startsWith('SELECT role FROM role_assignments')) return data.filter(p => p.id === params[0] && p.role).map(p => ({ role: p.role }));
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  const membership = new Membership(db, '1');
  const settings = { values: async handle => { await handle.query('SELECT key, value FROM settings'); return { 'administran.roles': ['admin'] }; } };
  const roles = new RoleStore(db, {}, [OWNER], Date.now, settings);
  const mixed = await administrators(db, membership, roles);
  const expected = [];
  for (const person of people) {
    const is_guest = person.member_type !== 'team';
    if (!person.disabled && person.name && !is_guest && (await roles.effective({ id: person.id, is_guest })).can_manage_roles)
      expected.push({ name: person.name });
  }
  expected.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  assert.deepEqual(mixed.administrators, expected);
  assert.deepEqual(expected.map(p => p.name), ['Assigned', 'Local team', 'Owner']);
  const counts = [];
  for (const size of [3, 60]) {
    data = Array.from({ length: size }, (_, n) => ({ id: `person-${n}`, name: `Person ${n}`, is_guest: false, member_type: 'team', role: 'admin' }));
    count = 0;
    await administrators(db, membership, roles);
    counts.push(count);
  }
  assert.deepEqual(counts, [5, 5]);
});

test('team sees only active administrators with display names; revocation is immediate', async t => {
  const { server, request, signIn } = await bff(t);
  const db = server.db;
  const cookie = await signIn(ANA);
  assert.equal((await request(path, null)).status, 401);
  assert.equal((await request(path, await signIn(GUEST))).status, 403);
  assert.equal((await request(path + '?x=1', cookie)).status, 400);
  const ids = Array.from({ length: 15 }, (_, n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`);
  for (const [n, id] of ids.entries()) {
    await db.run("INSERT INTO oiksys_users (id, status, created) VALUES ($1,$2,0)", [id, n === 14 ? 'disabled' : 'active']);
    await server.roleStore.seen({ id, display_name: n === 12 ? '' : n === 13 ? 'admin@example.test' : `Name ${String(11 - n).padStart(2, '0')}`, is_guest: false });
    await db.run("INSERT INTO role_assignments VALUES ($1,'admin',$2,0)", [id, OWNER]);
  }
  const response = await request(path, cookie);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.deepEqual(await response.json(), { schema_version: 'oiksys.bff-administrators.v1', administrators:
    Array.from({ length: 10 }, (_, n) => ({ name: `Name ${String(n).padStart(2, '0')}` })) });
  await db.run("UPDATE role_assignments SET role='paid' WHERE user_id=$1", [ids[11]]);
  const after = await (await request(path, cookie)).json();
  assert.equal(after.administrators.some(p => p.name === 'Name 00'), false);
  assert.equal(after.administrators.at(-1).name, 'Name 10');
  await db.run("UPDATE oiksys_users SET status='disabled'");
  assert.deepEqual((await (await request(path, cookie)).json()).administrators, []);
});
