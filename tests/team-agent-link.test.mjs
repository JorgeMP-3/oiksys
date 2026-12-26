import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canOpenAgents, updateAgentLink } from '../modulos/equipo/web/agent-link.js';

const response = actions => async () => ({ ok:true, json:async () => ({ actions }) });
const denied = {crear:false, contexto:false, administrar:false};

test('agent link requires at least one independently granted action', async () => {
  assert.equal(await canOpenAgents(response(denied)), false);
  for (const action of Object.keys(denied)) assert.equal(await canOpenAgents(response({...denied, [action]:true})), true);
  assert.equal(await canOpenAgents(response({crear:true})), false);
  assert.equal(await canOpenAgents(async () => ({ok:false})), false);
  assert.equal(await canOpenAgents(async () => { throw new Error('unavailable'); }), false);
});

test('the Administration link is Spanish and stays hidden without a grant', async () => {
  const link = {hidden:true, textContent:''};
  const doc = {querySelector:() => link, documentElement:{lang:'es'}};
  await updateAgentLink(doc, response(denied));
  assert.deepEqual(link, {hidden:true, textContent:'Agentes'});
  await updateAgentLink(doc, response({...denied, contexto:true}));
  assert.deepEqual([link.hidden, link.href], [false, '/agentes/']);
});

test('a late positive response cannot override a newer denial', async () => {
  const link = {hidden:true, textContent:''};
  const doc = {querySelector:() => link, documentElement:{lang:'es'}};
  let resolve;
  const old = updateAgentLink(doc, () => new Promise(r => { resolve = r; }));
  await updateAgentLink(doc, response(denied));
  resolve({ok:true, json:async () => ({actions:{...denied, crear:true}})});
  await old;
  assert.equal(link.hidden, true);
});
