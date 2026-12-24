import { test } from 'node:test';
import assert from 'node:assert/strict';
import { testDb } from '../test-support/pg.mjs';
import { IdentityMap } from '../src/auth-oidc/identity-map.mjs';
import { ConsentBindings, createBindingResolver } from '../src/mcp-consent-binding.mjs';

const PERSON = '11111111-1111-4111-8111-111111111111';
const PLANE = '22222222-2222-4222-8222-222222222222';
const LINK = '33333333-3333-4333-8333-333333333333';
const CONN = '55555555-5555-4555-8555-555555555555';
const RECEIPT = '66666666-6666-4666-8666-666666666666';
const COMPLETE = '77777777-7777-4777-8777-777777777777';
const REQUEST = 'a'.repeat(43), NOW = 1_900_000_000_000;
const BINDING = { identity_issuer: 'https://identity.synthetic/', identity_subject: 'synthetic',
  link_issuer: 'https://plane.synthetic/', workspace_slug: 'synthetic' };
const accepted = { request: REQUEST, connection_id: CONN, receipt_id: RECEIPT, accepted_at: NOW / 1000,
  consent_version: 'v1', consent_hash: 'a'.repeat(64) };

async function realFixture(t) {
 const db=await testDb(t);
 const map=new IdentityMap({db,now:()=>NOW});
 await map.linkPlaneUser(BINDING.identity_issuer,BINDING.identity_subject,PLANE,PERSON);
 const plane={issuer:BINDING.link_issuer,workspace:BINDING.workspace_slug,list:async()=>[
  {subject:BINDING.identity_subject,plane_user_id:PLANE,link_id:LINK,eligible:true}]};
 const resolver=createBindingResolver({db,oidcIssuer:BINDING.identity_issuer,workspace:BINDING.workspace_slug,plane});
 const binding=await resolver.resolve(PLANE);
 const store=new ConsentBindings({db,current:resolver.current,now:()=>NOW});
 await store.handoff(REQUEST,binding,NOW+900000);
 return {db,store,map};
}
test('Sol941: completed binding must remain terminal after an unobserved disable/reactivate cycle',async t=>{
 const {db,store,map}=await realFixture(t);
 await store.accept(accepted);
 await store.complete({request:REQUEST,connection_id:CONN,receipt_id:COMPLETE,accepted_at:NOW/1000,completed_at:NOW/1000});
 assert.deepEqual(await store.proof(REQUEST,CONN,()=> 'synthetic-proof'),{proof:'synthetic-proof'});
 await map.setStatus(PLANE,'disabled',PERSON);
 const [terminal] = await db.query('SELECT state, plane_revoke_pending, terminal_at FROM mcp_consent_bindings');
 assert.equal(terminal.state, 'terminal');
 assert.equal(terminal.plane_revoke_pending, true);
 assert.ok(Number(terminal.terminal_at) > 0);
 // MCP is offline and the post-commit Plane unlink can be unavailable. No poll observes the disabled interval.
 await map.setStatus(PLANE,'active',PERSON);
 await assert.rejects(store.proof(REQUEST,CONN,()=> 'synthetic-proof'),error=>error.code==='unavailable');
});
test('Sol941: pending handoff cannot accept consent after disable/reactivate without a new handoff',async t=>{
 const {db,store,map}=await realFixture(t);
 await map.setStatus(PLANE,'disabled',PERSON);
 const [terminal] = await db.query('SELECT state, plane_revoke_pending FROM mcp_consent_bindings');
 assert.equal(terminal.state, 'terminal');
 assert.equal(terminal.plane_revoke_pending, false);
 await map.setStatus(PLANE,'active',PERSON);
 await assert.rejects(store.accept(accepted));
});
test('Sol941 control: observing disabled state makes it terminal across reactivation',async t=>{
 const {store,map}=await realFixture(t);
 await store.accept(accepted);
 await map.setStatus(PLANE,'disabled',PERSON);
 await assert.rejects(store.proof(REQUEST,CONN,()=> 'synthetic-proof'));
 await map.setStatus(PLANE,'active',PERSON);
 await assert.rejects(store.proof(REQUEST,CONN,()=> 'synthetic-proof'));
});

test('disabling and terminalizing bindings roll back together', async t => {
 const {db,store}=await realFixture(t);
 await store.accept(accepted);
 await assert.rejects(db.tx(async tx => {
   const map = new IdentityMap({db: tx, now: () => NOW});
   await map.setStatus(PLANE, 'disabled', PERSON);
   throw new Error('synthetic rollback');
 }), /synthetic rollback/);
 const [row] = await db.query('SELECT state, plane_revoke_pending FROM mcp_consent_bindings');
 assert.equal(row.state, 'accepted');
 assert.equal(row.plane_revoke_pending, false);
 const [user] = await db.query('SELECT status FROM oiksys_users WHERE id=$1', [PLANE]);
 assert.equal(user.status, 'active');
});
