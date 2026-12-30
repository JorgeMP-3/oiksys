// PROFILE_BROWSER_MODULE points at the Playwright installed in the synthetic environment.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const browserModule = process.env.PROFILE_BROWSER_MODULE;
const built = process.env.CONNECT_WEB ?? fileURLToPath(new URL('./dist', import.meta.url));
test('connection form preserves permission levels and sends CSRF protection', { skip: !browserModule }, async t => {
  const { chromium } = await import(browserModule);
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  let submitted, origin, asking;
  const server = createServer(async (req, res) => {
    if (req.method === 'POST' && req.url === '/oauth/connect/receive') {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      assert.deepEqual(JSON.parse(Buffer.concat(chunks)), { assertion: 'sintetica' });
      if (asking.refused) return res.writeHead(asking.refused).end('{}');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ marca: 'Marca sintética', client_name: 'Asistente sintético', areas: ['plane', 'anuncios', 'crm', 'tableros', 'context', 'mcp'], ...asking, csrf: 'csrf-sintetico' }));
    }
    if (req.method === 'POST' && req.url === '/oauth/connect/consent') {
      const chunks = []; for await (const chunk of req) chunks.push(chunk);
      submitted = new URLSearchParams(Buffer.concat(chunks).toString()); origin = req.headers.origin;
      return res.end('Solicitud recibida');
    }
    const path = req.url === '/oauth/connect/receive' ? 'index.html' : req.url.replace(/^\/oauth\/connect\//, '');
    if (!/^(?:index\.html|assets\/[A-Za-z0-9_.-]+)$/.test(path)) return res.writeHead(404).end();
    try {
      const data = await readFile(resolve(built, path));
      res.setHeader('Referrer-Policy', 'same-origin');  // CONSENT_HEADERS in pages.py, which test_connect.py pins
      res.setHeader('Content-Type', path.endsWith('.js') ? 'text/javascript' : path.endsWith('.css') ? 'text/css' : 'text/html');
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const open = async () => {
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${server.address().port}/oauth/connect/receive#assertion=sintetica`);
    await page.getByRole('heading', { name: 'Conectar a Marca sintética' }).waitFor();
    return page.locator('.page').innerText();
  };
  let text;
  for (const redirect_host of ['asistente.invalid', 'vuelta.invalid']) {
    asking = { client_host: 'asistente.invalid', verified: true, redirect_host };
    text = await open();
    assert.ok(text.includes(`Asistente sintético solicita acceso. El acceso será para ${redirect_host}.`), text);
    assert.match(text, /Comprobado: el programa es de asistente\.invalid\./);
    assert.doesNotMatch(text, /Nadie ha comprobado/);
  }
  for (const redirect_host of ['localhost', '127.0.0.1', '::1']) {
    asking = { client_host: 'asistente.invalid', verified: true, redirect_host };
    text = await open();
    assert.match(text, /solicita acceso\. El acceso será para un programa de este dispositivo\./);
    assert.match(text, /Dice ser un programa de asistente\.invalid\. Ese sitio está comprobado, pero no que sea su programa/);
    assert.doesNotMatch(text, /Comprobado: el programa es de|Nadie ha comprobado/);
    asking = { client_host: redirect_host, verified: false, redirect_host };
    text = await open();
    assert.match(text, /El acceso será para un programa de este dispositivo\./);
    assert.match(text, /Nadie ha comprobado este programa\..*desde este dispositivo\./);
  }
  assert.match(text, /El agente entrará con la cuenta que tiene abierto el portal en este navegador\. Si no es la tuya/, 'without a name it does not invent one');
  const long = `${'a'.repeat(60)}.${'b'.repeat(60)}.invalid`;
  asking = { client_host: long, verified: false, redirect_host: long };
  text = await open();
  assert.ok(text.includes(`El acceso será para ${long}.`));
  assert.match(text, /Nadie ha comprobado este programa\..*reconoces esa dirección\./);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'a long address widens the page');
  assert.equal(await page.evaluate(() => location.hash), '');
  for (const label of ['Plane', 'Anuncios', 'CRM', 'Tableros', 'Lo que sabemos de cada cliente', 'Agentes']) assert.equal(await page.getByLabel(label, { exact: true }).count(), 1);
  assert.equal(await page.getByRole('combobox').count(), 6);
  assert.deepEqual(await page.getByLabel('Lo que sabemos de cada cliente').getByRole('option').allInnerTexts(), ['Sin acceso', 'Leer', 'Leer y preguntar'], 'it never edits a text');
  assert.match(text, /«Leer y preguntar»: podrá preparar preguntas a otras áreas.*preparar respuestas.*Ninguna pregunta sale sola: te espera en «Te toca», y la envías tú, en tu nombre.*Nunca podrá enviar una pregunta ni aprobar una respuesta\./);
  assert.match(text, /Los permisos de tu panel siguen aplicándose a cada acción\./);
  await page.getByLabel('Plane', { exact: true }).selectOption('read');
  await page.getByRole('button', { name: 'Conectar' }).click();
  await page.getByText('Solicitud recibida').waitFor();
  assert.equal(submitted.get('csrf'), 'csrf-sintetico'); assert.equal(submitted.get('plane'), 'read');
  assert.equal(submitted.get('mcp'), 'none'); assert.equal(submitted.get('decision'), 'allow');
  assert.equal(origin, `http://127.0.0.1:${server.address().port}`, 'the connector refuses a form without its exact origin');

  // A company without applications: nothing to choose and nothing named that it does not have.
  asking = { person: 'Persona Sintética', client_name: 'Claude Code', client_host: 'localhost', verified: false, redirect_host: 'localhost', areas: ['context', 'mcp'] };
  text = await open();
  assert.match(text, /El agente entrará con la cuenta de Persona Sintética\. Si no es la tuya, cancela y sal del portal antes de conectar\./);
  assert.match(text, /Podrá leer lo mismo que puedes ver tú\. Podrá preparar preguntas a otras áreas sobre un cliente, pedir que completen una respuesta y preparar respuestas/);
  assert.match(text, /Ninguna pregunta sale sola: te espera en «Te toca», y la envías tú, en tu nombre, a las personas de esa área que pueden responder sobre ese cliente\./);
  assert.match(text, /También podrá proponerte qué conviene saber de un cliente\. Solo lo ves tú, y no se guarda nada hasta que dices que sí a cada cosa\./);
  assert.match(text, /No podrá enviar preguntas ni aprobar respuestas, ni cambiar ni borrar nada de lo que hay escrito\./);
  assert.doesNotMatch(text, /Plane|Anuncios|CRM|Tableros|MCP|Agentes|panel|borrar, cuando/);
  assert.equal(await page.getByRole('combobox').count() + await page.getByRole('checkbox').count(), 0);
  await page.getByRole('button', { name: 'Conectar' }).click();
  await page.getByText('Solicitud recibida').waitFor();
  assert.deepEqual(Object.fromEntries(submitted), { csrf: 'csrf-sintetico', context: 'write', mcp: 'write', decision: 'allow' });

  // Who may not connect one is told so, and whom to ask. It is not the same as an error.
  for (const [refused, said] of [[403, /no tiene permiso para conectar un agente\. Pídeselo a quien administra/], [503, /No se pudo comprobar tu sesión/]]) {
    asking = { refused };
    await page.goto('about:blank');
    await page.goto(`http://127.0.0.1:${server.address().port}/oauth/connect/receive#assertion=sintetica`);
    assert.match(await page.getByRole('alert').innerText(), said);
    assert.equal(await page.getByRole('heading').innerText(), 'No se ha podido conectar');
  }
});
