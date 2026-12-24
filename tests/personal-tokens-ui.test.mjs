import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountPersonalTokens } from '../public/_frame/v1/personal-tokens.js';

class Element {
  constructor(tag) { this.tag = tag; this.children = []; this.listeners = {}; this.parent = null; }
  setAttribute(name, value) { this[name] = value; }
  append(...items) { for (const item of items) { if (item instanceof Element) item.parent = this; this.children.push(item); } }
  replaceChildren(...items) { this.children = []; this.append(...items); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(item => item !== this); }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  get textContent() { return this.children.map(item => item instanceof Element ? item.textContent : String(item)).join(''); }
  set textContent(value) { this.children = [value]; }
  all() { return this.children.flatMap(item => item instanceof Element ? [item, ...item.all()] : []); }
}

test('account loads further token and audit pages only when asked', async t => {
  const previous = Object.fromEntries(['document', 'fetch', 'location'].map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  t.after(() => { for (const [key, value] of Object.entries(previous)) value ? Object.defineProperty(globalThis, key, value) : delete globalThis[key]; });
  globalThis.document = { createElement: tag => new Element(tag), createTextNode: text => text };
  globalThis.location = { pathname: '/next/perfil/' };
  const requests = [], token = id => ({ id, prefix: `token-${id}`, expires_at: 0, revoked_at: 1 });
  const event = id => ({ id, at: 0, prefix: `event-${id}`, action: 'use', status: 200 });
  globalThis.fetch = async url => {
    requests.push(String(url));
    const part = new URL(url, 'https://example.test').searchParams.get('part');
    const body = part === 'tokens' ? { tokens: [token('two')], tokens_next: null } : part === 'audit' ? { audit: [event('two')], audit_next: null }
      : { tokens: [token('one')], audit: [event('one')], tokens_next: 'token-cursor', audit_next: 'audit-cursor' };
    return { ok: true, status: 200, json: async () => body };
  };
  const host = new Element('section');
  await mountPersonalTokens(host, { csrf_token: 'synthetic' });
  assert.equal(requests.length, 1);
  const controls = host.all().filter(node => node.tag === 'button' && node.textContent === 'Cargar más');
  assert.equal(controls.length, 2);
  await controls[0].listeners.click();
  assert.match(requests[1], /part=tokens&cursor=token-cursor/);
  assert.match(host.textContent, /token-two/);
  assert.doesNotMatch(host.textContent, /token-one/);
  await controls[1].listeners.click();
  assert.match(requests[2], /part=audit&cursor=audit-cursor/);
  assert.match(host.textContent, /event-two/);
  assert.doesNotMatch(host.textContent, /event-one/);
  assert.equal(host.all().filter(node => node.tag === 'button' && node.textContent === 'Cargar más').length, 0);
});
