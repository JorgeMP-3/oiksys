import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountAgentNotices, parseAgentNotices } from '../public/agent-notices.js';
import ES from '../public/_frame/v1/es.js';

const id = '11111111-1111-4111-8111-111111111111';
const notice = { id, agent_id:'ag_aaaaaaaaaaaaaaaaaaaa', agent_name:'Synthetic', title:'Title', body:'Plain text', link:'/anuncios/', created_at:'2026-11-16T12:00:00Z', read:false };
const body = { schema_version:'oiksys.agents.v2', unread:1, notices:[notice] };
class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.hidden = false; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(name, handler) { this[name] = handler; }
}

const buttonOf = row => row.children.flatMap(x => [x, ...x.children ?? []]).find(x => x.tag === 'button');

test('notices require the contract and a local link', () => {
  assert.deepEqual(parseAgentNotices(body), [notice]);
  for (const link of ['//evil.example', '/\\evil.example', 'https://evil.example'])
    assert.throws(() => parseAgentNotices({...body, notices:[{...notice, link}]}));
  assert.throws(() => parseAgentNotices({...body, notices:[{...notice, id:'invalid'}]}));
});

test('notice block hides on denial or outage and marks read with session CSRF', async t => {
  const oldDocument = globalThis.document, oldFetch = globalThis.fetch;
  t.after(() => { globalThis.document = oldDocument; globalThis.fetch = oldFetch; });
  globalThis.document = { createElement: tag => new Element(tag) };
  const section = new Element('section'), list = new Element('ul'), calls = [];
  let status = 403, data = body;
  globalThis.fetch = async (url, options) => { calls.push([url, options]);
    return {ok:status === 200, status, json:async () => options.method === 'POST' ? {id,read:true} : data}; };
  const block = mountAgentNotices({section,list,csrf:()=>'synthetic-csrf',text:ES.agentNotices});
  await block.load(); assert.equal(section.hidden,true);
  status=503; await block.load(); assert.equal(section.hidden,true);
  status=200; await block.load(); assert.equal(section.hidden,false);
  const button = buttonOf(list.children[0]);
  data = {...body, notices:[{...notice,read:true}]};
  await button.click();
  assert.equal(calls.at(-2)[0], `/api/agentes/v2/notices/${id}/read`);
  assert.equal(calls.at(-2)[1].headers['x-csrf-token'], 'synthetic-csrf');
  assert.equal(buttonOf(list.children[0]),undefined);
  block.clear(); assert.equal(section.hidden,true); assert.equal(list.children.length,0);
});


test('notice controls use the shared interface catalogue', async t => {
  const previousDocument = globalThis.document, previousFetch = globalThis.fetch, previous = ES.agentNotices.markRead;
  t.after(() => { globalThis.document = previousDocument; globalThis.fetch = previousFetch; ES.agentNotices.markRead = previous; });
  globalThis.document = { createElement: tag => new Element(tag) };
  globalThis.fetch = async () => ({ ok:true, json:async () => body });
  ES.agentNotices.markRead = 'Synthetic translation';
  const section = new Element('section'), list = new Element('ul');
  await mountAgentNotices({section,list,csrf:()=>'synthetic',text:ES.agentNotices}).load();
  assert.equal(buttonOf(list.children[0]).textContent, 'Synthetic translation');
});
