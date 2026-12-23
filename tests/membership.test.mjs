import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from '../test-support/pg.mjs';
import { Membership, seedMembership } from '../src/membership.mjs';

test('shadow compares membership without changing the served classification, including failures', async t => {
  const db = await testDb(t), reports = [];
  const membership = new Membership(db, 'sombra', counts => reports.push({ ...counts }));
  await membership.prepare();
  await db.run("INSERT INTO local_membership (user_id, member_type) VALUES ('synthetic', 'team')");
  assert.equal(await membership.resolve('synthetic', true), true);
  assert.deepEqual(reports.at(-1), { compared: 1, differences: 1, failures: 0 });
  assert.equal(await membership.resolve('missing', false), false);
  assert.deepEqual(reports.at(-1), { compared: 2, differences: 2, failures: 0 });
  assert.equal(await membership.resolve('synthetic', false, { query: async () => { throw Error('unavailable'); } }, false, 'sombra'), false);
  assert.deepEqual(reports.at(-1), { compared: 2, differences: 2, failures: 1 });
});

test('seed copies counts once and refuses to overwrite panel changes', async t => {
  const db = await testDb(t);
  await db.run("INSERT INTO identities VALUES ('team','Synthetic team',false), ('guest','Synthetic guest',true)");
  assert.deepEqual(await seedMembership(db, () => 123), { before: { total: 2, team: 1, client: 1 }, after: { total: 2, team: 1, client: 1 }, differences: 0 });
  await assert.rejects(seedMembership(db), /membership_seed_already_started/);
  const membership = new Membership(db, '1');
  await membership.prepare();
  assert.equal(await membership.resolve('team', true), false);
  assert.equal(await membership.resolve('guest', false), true);
  await db.run('DELETE FROM local_membership_seed');
  await assert.rejects(seedMembership(db), /membership_seed_already_started/);
  assert.equal(await membership.resolve('team', true), false);
});

test('panel changes require current authorization and write one immutable audit entry', async t => {
  const db = await testDb(t), target = '11111111-1111-4111-8111-111111111111';
  await db.run('INSERT INTO identities VALUES ($1,$2,false)', [target, 'Synthetic']);
  const membership = new Membership(db, '1'), actor = { id: 'actor', can_manage_roles: true };
  await membership.prepare();
  assert.equal((await membership.change(actor, target, 'team', async () => null)).status, 403);
  assert.equal((await membership.change(actor, target, 'team', async () => actor, () => 42)).status, 200);
  assert.equal(await membership.resolve(target, true), false);
  assert.equal((await membership.change(actor, target, 'client', async () => actor, () => 43)).status, 200);
  assert.equal(await membership.resolve(target, false), true);
  assert.equal((await membership.change(actor, target, 'team', async () => actor, () => 44, async () => { throw Error('unavailable'); })).status, 503);
  assert.equal(await membership.resolve(target, false), true);
  const rows = await db.query('SELECT previous_type,new_type,changed_at FROM local_membership_audit ORDER BY id');
  assert.deepEqual(rows, [{ previous_type: null, new_type: 'team', changed_at: 42 }, { previous_type: 'team', new_type: 'client', changed_at: 43 }]);
  await assert.rejects(db.run('DELETE FROM local_membership_audit'));
});

test('local authority distinguishes team, client and unclassified; off never reads local state', async t => {
  const db = await testDb(t);
  const local = new Membership(db, '1');
  await local.prepare();
  await db.run("INSERT INTO local_membership (user_id, member_type) VALUES ('team', 'team'), ('guest', 'client')");
  assert.equal(await local.resolve('team', true), false);
  assert.equal(await local.resolve('guest', false), true);
  assert.equal(await local.resolve('unknown', false), null);
  const off = new Membership({ query: () => { throw Error('must not read'); } });
  assert.equal(await off.resolve('team', true, off.db, false, '0'), true);
});

test('mode transitions advance permissions once, including concurrent starts and rollback', async t => {
  const db = await testDb(t), off = new Membership(db, '0'), first = new Membership(db, '1'), second = new Membership(db, '1');
  const count = async () => (await db.query("SELECT count(*)::int AS n FROM permisos_cambios WHERE tabla='local_membership_mode'"))[0].n;
  assert.equal(await off.prepare(), false);
  assert.deepEqual((await Promise.all([first.prepare(), second.prepare()])).sort(), [false, true]);
  assert.equal(await count(), 1);
  assert.equal(await first.prepare(), false);
  assert.equal(await count(), 1);
  assert.equal(await off.prepare(), true);
  assert.equal(await off.prepare(), false);
  assert.equal(await count(), 2);
});
