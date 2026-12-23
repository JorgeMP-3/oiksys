// Incidencias en OikSys App (I1, #280): la página del shell sobre la API real del módulo `issues`, en un mismo
// origen como en oiksys.example. La identidad la pondría el proxy; personas y GitHub sintéticos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { join } from 'node:path';
import { build } from '../test-support/build.mjs';
import { createPortalServer } from '../src/serve.mjs';
import { Store } from '../modulos/issues/src/store.mjs';
import { issueServer } from '../modulos/issues/src/server.mjs';
import { HttpError } from '../modulos/issues/src/common.mjs';
import { tempDir } from '../test-support/tmp.mjs';

// I1 (#280): la página del shell sobre el módulo `issues`. La identidad la pondría el proxy; aquí, `who`.
const browserModule = process.env.PROFILE_BROWSER_MODULE;
test('Incidencias en {marca}: texto inerte, lectura retirada, sesión terminada, admin por persona y CLS', { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const directory = await tempDir(t, 'incidencias-ui-');
  const dist = join(directory, 'dist'); await build(dist);
  const person = '00000000-0000-4000-8000-0000000000b1', author = '00000000-0000-4000-8000-0000000000b2', admin = '00000000-0000-4000-8000-0000000000b3';
  const nuevo = '00000000-0000-4000-8000-0000000000b4';
  const PERSON = 'Persona Sintética', AUTHOR = 'Autora Sintética';
  const repo = 'empresa-ejemplo/plane';
  const store = new Store(join(directory, 'issues.sqlite'));
  store.savePerson(admin, { id: person, label: PERSON, active: true, createRepos: [repo], revision: 0 });
  store.savePerson(admin, { id: author, label: AUTHOR, active: true, createRepos: [repo], revision: 0 });
  store.grant(admin, { id: person, repo, number: 7, allow: true, revision: 1 });
  store.reserve(author, 'synthetic-request-0001', repo, 'Creada', '', 10); store.complete(author, 'synthetic-request-0001', 9);
  const text = '<strong data-a1-untrusted>synthetic private issue</strong>';
  let who = person, issues, githubDown = false;
  const portal = createPortalServer({ dist, basePath: '/' });
  const shell = (req, res) => {
    const reply = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    // La sesión del shell como la da el BFF (la cabecera lee `user`).
    const names = { [person]: PERSON, [author]: AUTHOR, [admin]: 'Admin Sintética' };
    if (req.url === '/auth/session') return who ? reply(200, { authenticated: true, workspace: { slug: 'ejemplo' }, csrf_token: 'synthetic-csrf',
      user: { id: who, display_name: names[who] ?? '', role: who === admin ? 'administration' : 'studio', can_manage_roles: false, projects: [] } })
      : reply(401, { error: 'authentication_required' });
    if (req.url === '/api/admin/people') return who === admin ? reply(200, { schema_version: 'oiksys.people.v1', users: [
      { id: person, display_name: PERSON }, { id: author, display_name: AUTHOR }, { id: nuevo, display_name: 'Nueva Sintética' }] }) : reply(403, { error: 'forbidden' });
    return null;
  };
  const server = createServer((req, res) => { if (shell(req, res) !== null) return; (/^\/(api\/)?issues(\/|$)/.test(req.url) ? issues : portal).emit('request', req, res); });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => { await browser.close(); server.closeAllConnections(); await new Promise(r => server.close(r)); store.close(); });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  issues = issueServer({ store, origin,
    verify: () => { if (!who) throw new HttpError(401, 'Entra'); return { sub: who }; },
    me: async (_token, claims) => ({ id: claims.sub, admin: claims.sub === admin, expiresAt: Date.now() + 60000 }),
    github: { get: async (r, number) => { if (githubDown) throw new HttpError(502, 'GitHub no ha podido completar la operación.'); return { repo: r, number, title: text, body: `${text}\n\n- uno\n\n---\nCreada desde OikSys por ${AUTHOR} · ${author}.`, state: number === 11 ? 'closed' : 'open', updatedAt: '2026-10-26T09:30:00Z' }; },
      create: async () => ({ number: 10 }) } });
  const open = async (viewport = { width: 1280, height: 900 }) => {
    const page = await browser.newPage({ viewport }); page.setDefaultTimeout(5000);
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver(l => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
    await page.goto(`${origin}/incidencias/`);
    await page.waitForFunction(() => document.querySelector('[data-ix]').dataset.state !== 'loading');
    return { page, errors };
  };

  // La persona ve lo compartido; el texto de GitHub nunca se interpreta como HTML.
  for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
    const { page, errors } = await open(viewport);
    assert.equal(await page.locator('[data-ix]').getAttribute('data-state'), 'ready');
    assert.match(await page.locator('[data-ix-list]').textContent(), /data-a1-untrusted/);
    assert.equal(await page.locator('[data-a1-untrusted]').count(), 0);
    assert.ok(await page.evaluate(() => window.__cls) < 0.01, `CLS ${viewport.width}`);
    assert.deepEqual(errors, []);
    await page.close();
  }
  // El contador cuenta lo que enseña el filtro: con una abierta (#7) y una cerrada (#11), 1 en «Abiertas» y 2 en «Todas».
  store.grant(admin, { id: person, repo, number: 11, allow: true, revision: store.person(person).revision });
  {
    const { page, errors } = await open();
    assert.equal(await page.locator('[data-ix-count]').textContent(), '1');
    assert.equal(await page.locator('[data-ix-list] .nx-issue').count(), 1);
    await page.locator('[data-state-filter="all"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-ix-list] .nx-issue').length === 2);
    assert.equal(await page.locator('[data-ix-count]').textContent(), '2');
    assert.deepEqual(errors, []);
    await page.close();
  }
  store.grant(admin, { id: person, repo, number: 11, allow: false, revision: store.person(person).revision });
  const { page, errors } = await open();
  await page.locator('[data-ix-list] .nx-issue').click();
  await page.waitForFunction(value => document.querySelector('[data-ix-detail-title]').textContent === value, text);
  assert.equal(await page.locator('[data-ix-detail] [data-a1-untrusted]').count(), 0);
  assert.equal(await page.locator('[data-ix-detail-body] li').textContent(), 'uno');
  assert.match(await page.locator('[data-ix-detail-meta]').textContent(), new RegExp(`Enviada desde \\S+ por ${AUTHOR}`));
  assert.doesNotMatch(await page.locator('[data-ix-detail-body]').textContent(), /Creada desde/);
  // Si le retiran la lectura mientras la mira, el detalle se cierra y se vacía.
  store.grant(admin, { id: person, repo, number: 7, allow: false, revision: store.person(person).revision });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => !document.querySelector('[data-ix-detail]').open && document.querySelector('[data-ix-detail-body]').textContent === '');
  // Crear sigue disponible y no concede lectura (decisión de A1).
  await page.locator('[data-ix-create] [name=title]').fill('Nueva sintética');
  await page.locator('[data-ix-create] button[type=submit]').click();
  await page.locator('.nx-toasts').getByText('Enviada: Plane #10', { exact: false }).waitFor();
  assert.equal(store.canRead(person, repo, 10), false);
  assert.deepEqual(errors, []);

  // Sin sesión del shell: «Entrar», que vuelve aquí, sin datos.
  who = null;
  const out = await open();
  assert.equal(await out.page.locator('[data-ix]').getAttribute('data-state'), 'connect');
  assert.equal(await out.page.locator('[data-ix-connect] a').getAttribute('href'), '/?next=%2Fincidencias%2F');
  assert.equal(await out.page.locator('[data-ix-ready]').isVisible(), false);

  // Issues caído tras el proxy: el aviso «no disponible», nunca el código crudo; Reintentar lo vuelve a pedir.
  const live = issues; who = person;
  issues = { emit: (_event, _req, res) => { res.writeHead(503, { 'content-type': 'application/json' }); res.end('{"error":"unavailable"}'); } };
  const down = await open();
  assert.equal(await down.page.locator('[data-ix]').getAttribute('data-state'), 'down');
  assert.match(await down.page.locator('[data-ix-down]').textContent(), /Incidencias no está disponible ahora/);
  assert.doesNotMatch(await down.page.locator('[data-ix]').innerText(), /unavailable/);
  issues = live;
  await down.page.locator('[data-ix-retry]').click();
  await down.page.waitForFunction(() => document.querySelector('[data-ix]').dataset.state === 'ready');
  assert.equal(await down.page.locator('[data-ix-down]').isVisible(), false);
  assert.deepEqual(down.errors, []);

  // GitHub no devuelve una de las suyas: Incidencias sigue en pie, el aviso va en la lista y el refresco la recupera.
  store.grant(admin, { id: person, repo, number: 8, allow: true, revision: store.person(person).revision });
  githubDown = true;
  const partial = await open();
  assert.equal(await partial.page.locator('[data-ix]').getAttribute('data-state'), 'ready');
  assert.match(await partial.page.locator('[data-ix-list]').textContent(), /No se ha podido cargar la lista/);
  assert.equal(await partial.page.locator('[data-ix-create]').isVisible(), true);
  githubDown = false;
  await partial.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await partial.page.locator('[data-ix-list] .nx-issue').waitFor();
  assert.deepEqual(partial.errors, []);

  // Admin: lo creado y aún no legible por su autor se comparte con un clic.
  who = admin;
  const boss = await open();
  await boss.page.locator('[data-ix-tab="admin"]').click();
  // Lo de la persona (Plane #10, recién enviada) y lo del autor (Plane #9): ninguno lo puede leer aún.
  const rows = boss.page.locator('[data-ix-inbox] .ix-inbox-row');
  assert.equal(await rows.count(), 2);
  await rows.filter({ hasText: 'Plane #9' }).getByRole('button', { name: `Compartir con ${AUTHOR}` }).click();
  await boss.page.locator('[data-ix-inbox]').getByText('Plane #9').waitFor({ state: 'detached' });
  assert.ok(store.canRead(author, repo, 9));
  assert.match(await rows.textContent(), new RegExp(`Plane #10[\\s\\S]*${PERSON}`));
  assert.doesNotMatch(await boss.page.locator('[data-ix-activity]').textContent(), /issue\.grant|user\.permissions/);
  // Permisos: el editor se abre en una hoja y guarda.
  await boss.page.locator('.ix-person', { hasText: PERSON }).click();
  await boss.page.locator('[data-ix-editor]').waitFor();
  await boss.page.locator('[data-ix-permissions] button[type=submit]').click();
  await boss.page.locator('.nx-toasts').getByText('Permisos guardados.').waitFor();
  await boss.page.locator('[data-ix-editor] [data-ix-close]').click();
  // Alta por persona del directorio del equipo, no por correo: solo sale quien aún no está.
  const options = await boss.page.locator('[data-ix-new-user] option').allTextContents();
  assert.deepEqual(options.slice(1), ['Nueva Sintética']);
  await boss.page.locator('[data-ix-new-user] select').selectOption(nuevo);
  await boss.page.locator('[data-ix-new-user] button[type=submit]').click();
  await boss.page.locator('.nx-toasts').getByText('Persona añadida sin permisos', { exact: false }).waitFor();
  assert.deepEqual(store.person(nuevo), { id: nuevo, label: 'Nueva Sintética', active: false, revision: 1, createRepos: [] });
  assert.deepEqual(boss.errors, []);
});
