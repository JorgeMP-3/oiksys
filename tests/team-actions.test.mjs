import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { testDb } from '../test-support/pg.mjs';
import { SessionStore } from '../src/session-store.mjs';
import { TeamActions } from '../src/team-actions.mjs';

const PERSON = '11111111-1111-4111-8111-111111111111';
const TOOL = '22222222-2222-4222-8222-222222222222';

async function fixture(t) {
  const db = await testDb(t), secretStore = new SessionStore({ db, key: randomBytes(32) });
  await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [PERSON]);
  const person = { id: PERSON, role: 'paid', is_guest: false }, session = { id: 'synthetic-session' };
  const tool = { id: TOOL, nombre: 'demo', version: '1.0.0', publicacion: { nivel: 'general' }, capacidades: [{ id: 'crm.test', version: '1' }] };
  const cap = { tipo: 'accion', dueno: 'crm', ruta: '/api/crm/v1/test/{target}', pathParams: ['target'], query: [], patrones: {}, titulo: 'Test' };
  const state = { now: Date.parse('2026-11-16T10:00:00Z'), enabled: true, allowed: true, guest: false, hasAction: true, version: '1.0.0', effects: 0, requests: [], offline: false, unavailableTarget: null, hold: null, lose: 0, loseConsult: false, dropBefore: 0, stale: false, receipts: new Map(), intents: new Map(), invalid: new Set(), invalidKeys: new Set(), tokens: 0 };
  const owner = async (_url, options) => {
    const body = JSON.parse(options.body), key = options.headers['idempotency-key']; state.requests.push(body.modo);
    if (options.headers['x-oiksys-identity'] === 'guest-attempt' && body.modo !== 'consultar')
      return Response.json({ error: { code: 'forbidden' } }, { status: 403 });
    if (body.modo === 'vista_previa') return Response.json({ schema_version: 'oiksys.vista-previa.v1', resumen: 'Cambiar valor', detalles: [],
      confirm_token: `synthetic-${++state.tokens}`, expira: new Date(state.now + 60_000).toISOString(), deshacer: false });
    if (state.offline || state.unavailableTarget && String(_url).endsWith(state.unavailableTarget)) throw new Error('owner unavailable');
    if (state.hold) { const hold = state.hold; state.hold = null; hold.started(); await hold.wait; throw new Error('late lost answer'); }
    if (body.modo === 'consultar') {
      if (state.loseConsult) { state.loseConsult = false; throw new Error('query unavailable'); }
      if (state.intents.has(key) && state.intents.get(key).token !== body.confirm_token) return Response.json({ error: { code: 'idempotencia_en_conflicto' } }, { status: 409 });
      if (state.receipts.has(key)) return Response.json(state.receipts.get(key));
      state.invalid.add(body.confirm_token); state.invalidKeys.add(key); return Response.json({ error: { code: 'no_aplicada' } }, { status: 404 });
    }
    if (state.dropBefore) { state.dropBefore--; throw new Error('not delivered'); }
    if (state.intents.has(key) && (state.intents.get(key).token !== body.confirm_token || state.intents.get(key).body !== JSON.stringify(body.cuerpo)))
      return Response.json({ error: { code: 'idempotencia_en_conflicto' } }, { status: 409 });
    if (state.invalid.has(body.confirm_token) || state.invalidKeys.has(key) || state.stale) return Response.json({ error: { code: 'vista_previa_desactualizada' } }, { status: 409 });
    if (!state.receipts.has(key)) {
      state.intents.set(key, { token: body.confirm_token, body: JSON.stringify(body.cuerpo) });
      state.effects++;
      state.receipts.set(key, { schema_version: 'oiksys.recibo-accion.v1', recibo: 'receipt', resumen: 'Hecho', deshacer: false });
    }
    if (state.lose) { state.lose--; throw new Error('lost response'); }
    return Response.json(state.receipts.get(key));
  };
  const actions = new TeamActions({ db, secretStore, registry: { active: async () => ({ manifiesto: { ...tool, version: state.version, capacidades: state.hasAction ? tool.capacidades : [] } }) },
    granted: async () => state.allowed, catalog: async () => new Map([['crm.test@1', cap]]), sign: async () => 'assertion',
    signAttempt: async (_row, mode) => { if (state.guest && mode !== 'consultar') throw new Error('guest'); return state.guest ? 'guest-attempt' : 'attempt-assertion'; },
    personById: async () => ({ ...person, is_guest: state.guest }), fetchImpl: owner, proxyOrigin: 'http://proxy:8081', enabled: () => state.enabled, now: () => state.now });
  const preview = () => actions.preview({ person, session, name: 'demo', input: { herramienta: TOOL, version: '1.0.0', capacidad: 'crm.test', params: { target: 'a' }, cuerpo: { value: 1 } } });
  const confirm = id => actions.confirm({ person, session, name: 'demo', input: { confirmacion: id } });
  return { db, state, preview, confirm, actions, owner, secretStore, cap };
}

test('lost answer is retried with the original key and only the owner receipt proves success', async t => {
  const f = await fixture(t), preview = await f.preview();
  assert.equal('confirm_token' in preview, false);
  f.state.lose = 1;
  const done = await f.confirm(preview.confirmacion);
  assert.equal(done.recibo, 'receipt'); assert.equal(f.state.effects, 1);
  assert.deepEqual(f.state.requests, ['vista_previa', 'aplicar', 'aplicar']);
  const [attempt] = await f.db.query('SELECT idempotency_key FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  const conflict = await f.owner(null, { body: JSON.stringify({ modo: 'aplicar', confirm_token: 'synthetic-1', cuerpo: { value: 2 } }),
    headers: { 'idempotency-key': attempt.idempotency_key } });
  assert.equal(conflict.status, 409); assert.equal((await conflict.json()).error.code, 'idempotencia_en_conflicto');
});

test('revoked or changed tool never applies; an uncertain outcome is consulted after revocation', async t => {
  const f = await fixture(t), first = await f.preview();
  f.state.allowed = false;
  await assert.rejects(f.confirm(first.confirmacion), e => e.code === 'caja_revocada');
  assert.equal(f.state.effects, 0);
  f.state.allowed = true;
  const second = await f.preview(); f.state.version = '2.0.0'; f.state.hasAction = false;
  await assert.rejects(f.confirm(second.confirmacion), e => e.code === 'caja_desactualizada');
  f.state.version = '1.0.0'; f.state.hasAction = true; const third = await f.preview(); f.state.lose = 2;
  await assert.rejects(f.confirm(third.confirmacion), e => e.code === 'resultado_incierto');
  f.state.allowed = false; const outcome = await f.actions.recover(third.confirmacion);
  assert.equal(outcome.status, 'recibido'); assert.equal(f.state.requests.at(-1), 'consultar'); assert.equal(f.state.effects, 1);
});

test('expired preview, stale target, and rate limit fail without an effect', async t => {
  const f = await fixture(t), expired = await f.preview();
  f.state.now += 60_001;
  await assert.rejects(f.confirm(expired.confirmacion), e => e.code === 'vista_previa_caducada');
  const stale = await f.preview(); f.state.stale = true;
  await assert.rejects(f.confirm(stale.confirmacion), e => e.code === 'vista_previa_desactualizada');
  for (let i = 0; i < 9; i++) await f.preview();
  await assert.rejects(f.preview(), e => e.code === 'caja_demasiadas');
  assert.equal(f.state.effects, 0);
});

test('consulting an unreceived apply invalidates its key against a late delivery', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  f.state.allowed = false;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'no_aplicada');
  const [attempt] = await f.db.query('SELECT idempotency_key FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  const late = await f.owner(null, { body: JSON.stringify({ modo: 'aplicar', confirm_token: 'synthetic-1', cuerpo: { value: 1 } }),
    headers: { 'idempotency-key': attempt.idempotency_key } });
  assert.equal(late.status, 409); assert.equal(f.state.effects, 0);
});

test('consult invalidates only its own preview', async t => {
  const f = await fixture(t), first = await f.preview(), second = await f.preview();
  f.state.dropBefore = 2;
  await assert.rejects(f.confirm(first.confirmacion), e => e.code === 'resultado_incierto');
  f.state.allowed = false;
  assert.equal((await f.actions.recover(first.confirmacion)).status, 'no_aplicada');
  f.state.allowed = true;
  assert.equal((await f.confirm(second.confirmacion)).recibo, 'receipt');
  assert.equal(f.state.effects, 1);
});

test('after two minutes recovery only consults and never retries apply', async t => {
  const f = await fixture(t), preview = await f.preview();
  f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  f.state.now += 120_001;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'no_aplicada');
  assert.equal(f.state.requests.at(-1), 'consultar'); assert.equal(f.state.effects, 0);
});

test('switching the flag off only consults an uncertain attempt', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  f.state.enabled = false;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'no_aplicada');
  assert.equal(f.state.requests.at(-1), 'consultar'); assert.equal(f.state.effects, 0);
});

test('after authority fails, a lost query is retried as a query even if the grant returns', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  f.state.allowed = false; f.state.loseConsult = true;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'incierto');
  f.state.allowed = true;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'no_aplicada');
  assert.deepEqual(f.state.requests.slice(-2), ['consultar', 'consultar']); assert.equal(f.state.effects, 0);
});

test('a person who becomes a guest can query but cannot apply with that assertion', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.lose = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  f.state.guest = true;
  assert.equal((await f.actions.recover(preview.confirmacion)).status, 'recibido');
  const [attempt] = await f.db.query('SELECT idempotency_key FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  const forbidden = await f.owner(null, { body: JSON.stringify({ modo: 'aplicar', confirm_token: 'synthetic-1', cuerpo: { value: 1 } }),
    headers: { 'x-oiksys-identity': 'guest-attempt', 'idempotency-key': attempt.idempotency_key } });
  assert.equal(forbidden.status, 403); assert.equal(f.state.effects, 1);
});

test('twenty inactive people never starve an active attempt and reactivate without losing the uncertain state', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  await f.db.run('UPDATE team_action_attempts SET next_retry_at=$2 WHERE confirmation_id=$1', [preview.confirmacion, f.state.now]);
  const blocked = [];
  for (let i = 0; i < 20; i++) {
    const personId = randomUUID(), confirmationId = randomUUID(); blocked.push({ personId, confirmationId });
    await f.db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'disabled',0)", [personId]);
    await f.db.run(`INSERT INTO team_action_confirmations
      SELECT $1,$2,session_id,tool_id,tool_name,tool_version,capability,capability_version,owner,target,payload,expires,created_at,used
      FROM team_action_confirmations WHERE id=$3`, [confirmationId, personId, preview.confirmacion]);
    const payload = f.secretStore.encrypt({ token: `blocked-${i}`, cuerpo: { value: 1 }, catalogEntry: f.cap }, confirmationId);
    await f.db.run('UPDATE team_action_confirmations SET payload=$2 WHERE id=$1', [confirmationId, payload]);
    await f.db.run(`INSERT INTO team_action_attempts (confirmation_id,person_id,tool_id,capability,idempotency_key,status,confirmed_at)
      VALUES ($1,$2,$3,'crm.test',$4,'incierto',$5)`, [confirmationId, personId, TOOL, randomUUID(), f.state.now - 1000]);
  }
  await f.actions.recoverPending();
  const [active] = await f.db.query('SELECT status FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  assert.equal(active.status, 'recibido', 'the active attempt is resolved in the first tick');
  const rows = await f.db.query("SELECT status,blocked_reason FROM team_action_attempts WHERE person_id<>$1", [PERSON]);
  assert.equal(rows.length, 20);
  assert.ok(rows.every(row => row.status === 'incierto' && row.blocked_reason === 'persona_inactiva'));
  const first = blocked[0];
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [first.personId]);
  await f.actions.recoverPending();
  const [reactivated] = await f.db.query('SELECT status,blocked_reason FROM team_action_attempts WHERE confirmation_id=$1', [first.confirmationId]);
  assert.equal(reactivated.status, 'no_aplicada', 'reactivation resumes the owner query');
  assert.equal(reactivated.blocked_reason, null, 'the block is cleared');
});

test('uncertain retries wait longer up to a fixed cap', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.offline = true;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  let previous = 0;
  for (let i = 0; i < 15; i++) {
    const [before] = await f.db.query('SELECT next_retry_at FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
    const delay = Number(before.next_retry_at) - f.state.now;
    assert.ok(delay >= previous && delay <= 1_800_000); previous = delay;
    const count = f.state.requests.length;
    await f.actions.recoverPending(); assert.equal(f.state.requests.length, count, 'not before the scheduled time');
    f.state.now = Number(before.next_retry_at);
    await f.actions.recoverPending(); assert.equal(f.state.requests.length, count + 1);
  }
  assert.equal(previous, 1_800_000);
});

test('an inactive person leaves an auditable uncertain attempt and reactivation resumes only a query', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [PERSON]);
  const before = f.state.requests.length;
  assert.equal((await f.actions.recover(preview.confirmacion)).blocked_reason, 'persona_inactiva');
  const [audit] = await f.db.query('SELECT person_id,tool_id,capability,status,blocked_reason,consult_only FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  assert.deepEqual(audit, { person_id: PERSON, tool_id: TOOL, capability: 'crm.test', status: 'incierto', blocked_reason: 'persona_inactiva', consult_only: true });
  assert.equal(f.state.requests.length, before);
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [PERSON]);
  await f.actions.recoverPending();
  assert.equal(f.state.requests.at(-1), 'consultar');
  assert.equal((await f.db.query('SELECT status FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]))[0].status, 'no_aplicada');
});

test('a recovery whose lease expired cannot overwrite a newer receipt', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  let started, release;
  const onStarted = new Promise(resolve => { started = resolve; });
  f.state.hold = { started, wait: new Promise(resolve => { release = resolve; }) };
  const slow = f.actions.recover(preview.confirmacion);
  await onStarted; f.state.now += 30_001;
  const fast = await f.actions.recover(preview.confirmacion);
  assert.equal(fast.status, 'recibido'); release(); await slow;
  const [row] = await f.db.query('SELECT status,receipt FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]);
  assert.equal(row.status, 'recibido'); assert.equal(JSON.parse(row.receipt).recibo, 'receipt');
});

test('twenty failing active attempts move back in the queue so the next attempt progresses', async t => {
  const f = await fixture(t), preview = await f.preview(); f.state.dropBefore = 2;
  await assert.rejects(f.confirm(preview.confirmacion), e => e.code === 'resultado_incierto');
  await f.db.run('UPDATE team_action_attempts SET next_retry_at=$2 WHERE confirmation_id=$1', [preview.confirmacion, f.state.now]);
  for (let i = 0; i < 20; i++) {
    const id = randomUUID(), payload = f.secretStore.encrypt({ token: `outage-${i}`, cuerpo: { value: 1 }, catalogEntry: f.cap }, id);
    await f.db.run(`INSERT INTO team_action_confirmations
      SELECT $1,person_id,session_id,tool_id,tool_name,tool_version,capability,capability_version,owner,'/api/crm/v1/test/offline',$2,expires,created_at,used
      FROM team_action_confirmations WHERE id=$3`, [id, payload, preview.confirmacion]);
    await f.db.run(`INSERT INTO team_action_attempts (confirmation_id,person_id,tool_id,capability,idempotency_key,status,confirmed_at,next_retry_at)
      VALUES ($1,$2,$3,'crm.test',$4,'incierto',$5,$6)`, [id, PERSON, TOOL, randomUUID(), f.state.now, f.state.now - 1]);
  }
  f.state.unavailableTarget = '/offline';
  await f.actions.recoverPending();
  assert.equal((await f.db.query('SELECT status FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]))[0].status, 'incierto');
  await f.actions.recoverPending();
  assert.equal((await f.db.query('SELECT status FROM team_action_attempts WHERE confirmation_id=$1', [preview.confirmacion]))[0].status, 'recibido');
  const [{ count }] = await f.db.query("SELECT count(*)::int AS count FROM team_action_attempts WHERE status='incierto' AND next_retry_at>$1", [f.state.now]);
  assert.equal(count, 20);
});
