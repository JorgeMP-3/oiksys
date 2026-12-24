// PROFILE_BROWSER_MODULE points at the Playwright installed in the synthetic environment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { once } from 'node:events';

const browserModule = process.env.PROFILE_BROWSER_MODULE;
test('conexión: áreas, niveles y formulario con CSRF', { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  let submitted;
  const server = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/oauth/connect/receive') {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      assert.deepEqual(JSON.parse(Buffer.concat(chunks)), { assertion: 'sintetica' });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ marca: 'Marca sintética', client_name: 'Asistente sintético', csrf: 'csrf-sintetico' }));
    }
    if (req.method === 'POST' && req.url === '/oauth/connect/consent') {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      submitted = new URLSearchParams(Buffer.concat(chunks).toString());
      return res.end('Solicitud recibida');
    }
    const path = req.url === '/oauth/connect/receive' ? 'index.html' : req.url.replace(/^\/oauth\/connect\//, '');
    if (!/^(?:index\.html|assets\/[A-Za-z0-9_.-]+)$/.test(path)) return res.writeHead(404).end();
    try {
      const data = await readFile(resolve('web/dist', path));
      res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/oauth/connect/receive#assertion=sintetica`);
  await page.getByRole('heading', { name: 'Conectar a Marca sintética' }).waitFor();
  assert.equal(await page.evaluate(() => location.hash), '');
  for (const label of ['Plane', 'Anuncios', 'CRM', 'Tableros', 'MCP']) assert.equal(await page.getByLabel(label, { exact: true }).count(), 1);
  assert.equal(await page.getByText('Grapheus').count(), 0); assert.equal(await page.getByText('Analysis').count(), 0);
  await page.getByLabel('Plane', { exact: true }).selectOption('read');
  await page.getByRole('button', { name: 'Conectar' }).click();
  await page.getByText('Solicitud recibida').waitFor();
  assert.equal(submitted.get('csrf'), 'csrf-sintetico'); assert.equal(submitted.get('plane'), 'read');
  assert.equal(submitted.get('mcp'), 'none'); assert.equal(submitted.get('decision'), 'allow');
});
