import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createPortalServer } from '../src/serve.mjs';
import { build } from '../test-support/build.mjs';
import { createBffServer } from '../src/server.mjs';
import { testDb } from '../test-support/pg.mjs';
import { tempDir } from "../test-support/tmp.mjs";

const matrix = JSON.parse(await readFile(new URL('../content/roles.json', import.meta.url)));
const PUBLIC = 'public, max-age=3600, must-revalidate';
const PRIVATE = 'private, no-store';
// In the BFF, what is under guias/ belongs to the team (#96): it asks for a session and does not go into shared caches.
const TEAM = 'private, max-age=3600, must-revalidate';
const content = '0123456789abcdef';
const digest = value => createHash('sha256').update(value).digest('hex');
async function fixture(t, kind, body = content, { branded = false } = {}) {
  const root = await tempDir(t, 'nexo-cache-');
  const dist = join(root, 'dist');
  // branded: the two outputs of buildAll (oiksys#10); with no plane-mcp, the BFF serves dist/oiksys.
  const outputs = branded ? ['oiksys', 'nexo'].map(name => join(dist, name)) : [dist];
  for (const out of outputs) { await mkdir(join(out, 'guias/video'), { recursive: true }); await mkdir(join(out, '_shell/v1'), { recursive: true }); await mkdir(join(out, '_frame/v1/fonts'), { recursive: true }); }
  const files = { 'index.html': 'public page', 'styles.css': body, 'app.js': body,
    'logo.svg': body, 'image.webp': body, 'image.png': body, 'font.woff2': body,
    'guias/video/x.mp4': body, 'guias/video/x.vtt': body, 'guias/videos.json': '[]',
    'profile-catalog.json': '{}', '_shell/v1/marca.js': body, '_shell/v1/shell.css': body, '_frame/v1/pre.js': body, '_frame/v1/bridge.js': body, '_frame/v1/frame.css': body, '_frame/v1/bridge.all.css': body, '_frame/v1/fonts/a-latin-1.0.0.woff2': body, [`styles.${digest(body)}.css`]: body, 'styles.0123456789.css': body };
  for (const out of outputs) for (const [path, value] of Object.entries(files)) await writeFile(join(out, path), value);
  const server = kind === 'BFF' ? createBffServer({ dist,
    key: randomBytes(32), secret: 'synthetic-cache-client-secret-at-least-32-chars', ownerIds: ['00000000-0000-4000-8000-000000000001'], matrix, workspace: 'demo' }, { db: await testDb(t) })
    : createPortalServer({ dist });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const session = kind === 'BFF' ? await server.sessionStore.create({ access_token: 'synthetic-access', refresh_token: 'synthetic-refresh',
    expires_at: Date.now() + 3600_000, user: { id: '00000000-0000-4000-8000-000000000001' } }) : null;
  const team = path => Boolean(session) && path.startsWith('/guias/');
  const request = (path, options = {}) => fetch(origin + path, { redirect: 'manual', ...options,
    headers: { ...(team(path) && !options.anonymous ? { cookie: `__Host-nexo=${session.cookie}` } : {}), ...options.headers } });
  request.cache = path => /\.(?:js|css)$/.test(path) ? 'public, no-cache' : team(path) ? TEAM : PUBLIC;
  return request;
}

// The modules load the scripts of the shell with a fixed URL (oiksys-shell.v1): they are revalidated on each load, so
// that a new module does not live with the old script. The same for the CSS of the shell.
for (const kind of ['preview', 'BFF']) test(`${kind}: los scripts del shell se revalidan siempre`, async t => {
  const request = await fixture(t, kind);
  const script = await request('/_shell/v1/marca.js'), etag = script.headers.get('etag');
  assert.equal(script.status, 200); assert.equal(script.headers.get('cache-control'), 'public, no-cache');
  const again = await request('/_shell/v1/marca.js', { headers: { 'if-none-match': etag } });
  assert.equal(again.status, 304); assert.equal(again.headers.get('cache-control'), 'public, no-cache');
  assert.equal((await request('/_shell/v1/shell.css')).headers.get('cache-control'), 'public, no-cache');
  // Unversioned frame scripts and stylesheets revalidate on reload.
  for (const path of ['/_frame/v1/pre.js', '/_frame/v1/frame.css', '/_frame/v1/bridge.all.css']) {
    const first = await request(path);
    assert.equal(first.status, 200); assert.equal(first.headers.get('cache-control'), 'public, no-cache', path);
    assert.equal((await request(path, { headers: { 'if-none-match': first.headers.get('etag') } })).status, 304, path);
  }
  assert.equal((await request('/_frame/v1/fonts/a-latin-1.0.0.woff2')).headers.get('cache-control'), PUBLIC);
});

for (const kind of ['preview', 'BFF']) test(`${kind}: only the current version of a frame script, stylesheet or font is immutable`, async t => {
  const request = await fixture(t, kind), version = digest(content).slice(0, 16);
  const good = `/_frame/v1/pre.js?v=${version}`;
  const first = await request(good);
  assert.equal(first.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal((await request(good, { headers: { 'if-none-match': first.headers.get('etag') } })).status, 304);
  assert.equal((await request(`/_frame/v1/pre.js?v=${version.slice(0, 10)}`)).headers.get('cache-control'), 'public, max-age=31536000, immutable');
  // Stylesheets and fonts follow the same rule: immutable only with the hash of the bytes served.
  for (const path of [`/styles.css?v=${version}`, `/_shell/v1/shell.css?v=${version}`, `/_frame/v1/bridge.js?v=${version}`, `/_frame/v1/bridge.all.css?v=${version}`, `/_frame/v1/frame.css?v=${version}`, `/_frame/v1/fonts/a-latin-1.0.0.woff2?v=${version}`]) {
    const response = await request(path);
    assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable', path);
    assert.equal((await request(path, { headers: { 'if-none-match': response.headers.get('etag') } })).status, 304, path);
  }
  assert.equal((await request('/_frame/v1/fonts/a-latin-1.0.0.woff2')).headers.get('cache-control'), PUBLIC);
  for (const path of ['/styles.css', '/_frame/v1/pre.js', '/_frame/v1/fonts/a-latin-1.0.0.woff2']) {
    for (const bad of ['0123456789', '0123456789abcdef']) {
      const wrong = await request(`${path}?v=${bad}`);
      assert.equal(wrong.status, 200, path);
      assert.equal(wrong.headers.get('cache-control'), PRIVATE, path);
    }
  }
  for (const path of ['/_frame/v1/pre.js',
    `/_frame/v1/pre.js?v=${version}&v=${version}`, `/_frame/v1/pre.js?v=${version}%00`,
    '/_frame/v1/bridge.js', '/_frame/v1/bridge.all.css', '/_frame/v1/frame.css',
    `/_frame/v1/frame.css?v=${version}&v=${version}`]) {
    const response = await request(path);
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get('cache-control'), 'public, no-cache', path);
    const cached = await request(path, { headers: { 'if-none-match': response.headers.get('etag') } });
    assert.equal(cached.status, 304, path);
    assert.equal(cached.headers.get('cache-control'), 'public, no-cache', path);
  }
});

test('the server accepts the version emitted by the build for a frame import', async t => {
  const dist = join(await tempDir(t, 'frame-build-cache-'), 'dist');
  await build(dist);
  const bridge = await readFile(join(dist, '_frame/v1/bridge.js'), 'utf8');
  const version = /from "\.\/shell\.js\?v=([a-f0-9]+)"/.exec(bridge)?.[1];
  assert.ok(version, 'build versions the shell import');
  const server = createPortalServer({ dist });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/_frame/v1/shell.js?v=${version}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  // The stylesheets the pages of the frame link with a version are the ones served: no revalidation on each load.
  const page = await readFile(join(dist, 'next/index.html'), 'utf8');
  const sheets = [...page.matchAll(/href="(\/_frame\/v1\/[^"/]+\.css\?v=[a-f0-9]+)"/g)].map(match => match[1]);
  assert.ok(sheets.length >= 2, 'the frame page links versioned stylesheets');
  for (const sheet of sheets) assert.equal((await fetch(`http://127.0.0.1:${server.address().port}${sheet}`)).headers.get('cache-control'), 'public, max-age=31536000, immutable', sheet);
  // The frame's own fonts too: every sheet that names one (the tokens, the bridge's one stylesheet and the first
  // paint of the v1 shell) links it with the version of the bytes served, and never without it.
  const named = { '_frame/v1/tokens.css': 'fonts/', '_frame/v1/bridge.all.css': 'fonts/', '_shell/v1/shell.css': '../../_frame/v1/fonts/' };
  for (const [file, prefix] of Object.entries(named)) {
    const css = await readFile(join(dist, file), 'utf8');
    const fonts = [...css.matchAll(/url\("([^"]*fonts\/[^"]+\.woff2[^"]*)"\)/g)].map(match => match[1]);
    assert.ok(fonts.length >= 2, `${file} names the frame's fonts`);
    for (const font of fonts) {
      assert.match(font, /\.woff2\?v=[a-f0-9]{16}$/, `${file}: ${font}`);
      assert.ok(font.startsWith(prefix), `${file}: ${font}`);
      const response = await fetch(`http://127.0.0.1:${server.address().port}/_frame/v1/fonts/${font.slice(prefix.length)}`);
      assert.equal(response.status, 200, font);
      assert.equal(response.headers.get('cache-control'), 'public, max-age=31536000, immutable', `${file}: ${font}`);
    }
  }
});

test('a frame file replaced after startup never makes the old bytes immutable under the new version', async t => {
  const dist = join(await tempDir(t, 'frame-replaced-'), 'dist');
  await mkdir(join(dist, '_frame/v1'), { recursive: true });
  const file = join(dist, '_frame/v1/pre.js'), [a, b] = ['version A', 'version B'];
  await writeFile(file, a);
  const server = createPortalServer({ dist });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); });
  await writeFile(file, b);
  const get = version => fetch(`http://127.0.0.1:${server.address().port}/_frame/v1/pre.js?v=${version}`);
  const replaced = await get(digest(b).slice(0, 10));
  assert.equal(replaced.headers.get('cache-control'), PRIVATE);
  assert.equal(await replaced.text(), a);
  const served = await get(digest(a).slice(0, 10));
  assert.equal(served.headers.get('cache-control'), 'public, max-age=31536000, immutable');
  assert.equal(await served.text(), a);
});

for (const kind of ['preview', 'BFF']) {
  test(`${kind}: public assets have strong content ETags and conditional GET/HEAD`, async t => {
    const request = await fixture(t, kind);
    for (const path of ['/styles.css', '/app.js', '/logo.svg', '/image.webp', '/image.png', '/font.woff2', '/guias/video/x.mp4', '/guias/video/x.vtt', '/guias/videos.json']) {
      const first = await request(path);
      assert.equal(first.status, 200); assert.equal(first.headers.get('cache-control'), request.cache(path));
      const body = await first.text(), etag = first.headers.get('etag');
      assert.equal(etag, `"${digest(body)}"`);
      for (const value of [etag, `W/${etag}`, `"other", ${etag}`, '*']) {
        const response = await request(path, { headers: { 'if-none-match': value } });
        assert.equal(response.status, 304); assert.equal(await response.text(), '');
        assert.equal(response.headers.get('etag'), etag); assert.equal(response.headers.get('cache-control'), request.cache(path));
      }
      const head = await request(path, { method: 'HEAD', headers: { 'if-none-match': etag } });
      assert.equal(head.status, 304); assert.equal(await head.text(), '');
      const changed = await request(path, { headers: { 'if-none-match': '"old"' } });
      assert.equal(changed.status, 200); assert.equal(await changed.text(), body);
    }
    const newer = await fixture(t, kind, 'new content');
    const response = await newer('/styles.css', { headers: { 'if-none-match': `"${digest(content)}"` } });
    assert.equal(response.status, 200); assert.equal(response.headers.get('etag'), `"${digest('new content')}"`);
    await response.text();
  });

  if (kind === 'BFF') test('BFF: sin sesión, lo de guias/ responde 401 y no se guarda en ninguna caché (#96)', async t => {
    const request = await fixture(t, kind);
    for (const path of ['/guias/video/x.mp4', '/guias/video/x.vtt', '/guias/videos.json']) {
      const response = await request(path, { anonymous: true });
      assert.equal(response.status, 401, path); assert.equal(response.headers.get('cache-control'), PRIVATE); await response.text();
    }
  });

  if (kind === 'BFF') test('BFF with both visible-name outputs: guides JSON keeps its cache (oiksys#10)', async t => {
    const request = await fixture(t, kind, content, { branded: true });
    for (const path of ['/guias/videos.json', '/guias/video/x.mp4', '/styles.css']) {
      const response = await request(path);
      assert.equal(response.status, 200, path); assert.equal(response.headers.get('cache-control'), request.cache(path), path);
      assert.equal(response.headers.get('etag'), `"${digest(await response.text())}"`, path);
    }
    const page = await request('/'); assert.equal(page.headers.get('cache-control'), PRIVATE); await page.text();
  });

  test(`${kind}: If-Range needs the current strong ETag; 304 precedes Range`, async t => {
    const request = await fixture(t, kind), etag = `"${digest(content)}"`;
    const partial = await request('/guias/video/x.mp4', { headers: { range: 'bytes=4-7', 'if-range': etag } });
    assert.equal(partial.status, 206); assert.equal(await partial.text(), '4567');
    assert.equal(partial.headers.get('content-range'), 'bytes 4-7/16');
    assert.equal(partial.headers.get('content-length'), '4'); assert.equal(partial.headers.get('etag'), etag);
    for (const value of ['"old"', `W/${etag}`, 'Wed, 21 Oct 2015 07:28:00 GMT']) {
      const full = await request('/guias/video/x.mp4', { headers: { range: 'bytes=4-7', 'if-range': value } });
      assert.equal(full.status, 200); assert.equal(full.headers.get('content-range'), null); assert.equal(await full.text(), content);
    }
    const cached = await request('/guias/video/x.mp4', { headers: { range: 'bytes=99-', 'if-none-match': etag } });
    assert.equal(cached.status, 304); assert.equal(await cached.text(), '');
    const unsatisfied = await request('/guias/video/x.mp4', { headers: { range: 'bytes=99-', 'if-range': etag } });
    assert.equal(unsatisfied.status, 416); assert.equal(unsatisfied.headers.get('content-range'), 'bytes */16'); await unsatisfied.text();
  });

  test(`${kind}: only a content hash in the filename gets immutable caching`, async t => {
    const request = await fixture(t, kind);
    const hashed = await request(`/styles.${digest(content)}.css`);
    assert.equal(hashed.headers.get('cache-control'), 'public, max-age=31536000, immutable'); await hashed.text();
    const wrong = await request('/styles.0123456789.css');
    assert.equal(wrong.headers.get('cache-control'), 'public, no-cache'); await wrong.text();
  });

  test(`${kind}: HTML, other JSON and API responses remain private and never return 304`, async t => {
    const request = await fixture(t, kind);
    for (const path of ['/', '/profile-catalog.json', '/api/session']) {
      const response = await request(path, { headers: { 'if-none-match': '*' } });
      assert.notEqual(response.status, 304); assert.equal(response.headers.get('cache-control'), PRIVATE);
      assert.equal(response.headers.get('etag'), null); await response.text();
    }
  });
}
