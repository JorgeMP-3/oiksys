// Widgets of pieces, ads and a client's results. The data is synthetic.
// - Always: the normalization in ad-data.js and result-data.js, with node --test.
// - With PROFILE_BROWSER_MODULE (Playwright from the synthetic environment) and WIDGET_HTML (the anuncios.html built in
//   the image; anuncios.html and resultados.html are looked for next to it): a synthetic host that does what the
//   2026-01-26 spec asks (isolated iframe, default CSP, ui/initialize, tool-result, theme change). WIDGET_SHOTS, if it
//   exists, receives the screenshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { ads } from './src/widgets/ad-data.js';
import { results } from './src/widgets/result-data.js';

const UUID = '0b6f7f6e-5d1c-4a7e-9a55-1f7f0e6b2c11';
const LONG = 'x'.repeat(200);
const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'";

// The fonts a chat gives. The default one of the machine, which can be of any width, and one that is always wider than
// Arial by the same amount, so that the narrowest case does not depend on the machine.
const FONTS = ['system-ui, sans-serif', '"Ancha", sans-serif'];
const WIDE = '@font-face { font-family: "Ancha"; src: local("Liberation Sans"), local("Arial"); size-adjust: 110%; }';

function host(widget, theme, result, font) {
  const html = widget.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>${WIDE}</style>`);
  const data = JSON.stringify({ html, theme, result, font }).replace(/</g, '\\u003c');
  return `<!doctype html><html><body style="margin:0;background:${theme === 'dark' ? '#262624' : '#f5f4ed'}">
<iframe id="app" title="Widget" sandbox="allow-scripts" style="border:0;width:100%;height:40px"></iframe>
<script>
const { html, theme, result, font } = ${data};
const frame = document.getElementById('app');
window.messages = [];
window.addEventListener('message', ({ source, data }) => {
  if (source !== frame.contentWindow) return;
  window.messages.push(data.method || 'response');
  const send = m => frame.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
  if (data.method === 'ui/initialize') send({ id: data.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'synthetic-host', version: '1' }, hostCapabilities: {}, hostContext: { theme, displayMode: 'inline', styles: { variables: { '--font-sans': font } } } } });
  if (data.method === 'ui/notifications/initialized') {
    send({ method: 'ui/notifications/tool-input', params: { arguments: { workspace_slug: 'demo' } } });
    send({ method: 'ui/notifications/tool-result', params: { content: [{ type: 'text', text: '{}' }], structuredContent: result } });
  }
  if (data.method === 'ui/notifications/size-changed') frame.style.height = data.params.height + 'px';
});
frame.srcdoc = html;
</script></body></html>`;
}

const browserModule = process.env.PROFILE_BROWSER_MODULE, built = process.env.WIDGET_HTML;
const skipBrowser = !(browserModule && built);

const ADS = { file: 'anuncios.html', columns: width => ['Anuncio', 'Gasto', 'Leads', 'CPL', ...(width < 420 ? [] : ['Veredicto'])] };

async function openHost(t, { file, columns }) {
  const { chromium } = await import(browserModule);
  const widget = (await readFile(join(dirname(built), file), 'utf8')).replaceAll('__OIKSYS_MARCA__', 'Marca sintética');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const scenario = { theme: 'light', result: wall, font: FONTS[0] };
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(host(widget, scenario.theme, scenario.result, scenario.font));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const origin = `http://127.0.0.1:${server.address().port}/`;

  // Opens the host with a result and a theme, waits for the table and checks what every case shares.
  return async function openPage({ theme, width, data, expected, name, font = FONTS[0] }) {
    Object.assign(scenario, { theme, result: data, font });
    const page = await browser.newPage({ viewport: { width, height: 700 } });
    const requests = [], notices = [];
    page.on('request', r => { if (r.url() !== origin) requests.push(r.url()); });
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) notices.push(m.text()); });
    await page.goto(origin);
    const app = page.frameLocator('#app');
    const table = app.getByRole('table');
    await table.getByRole('cell', { name: expected }).waitFor();
    assert.deepEqual(await table.getByRole('columnheader').allInnerTexts(), typeof columns === 'function' ? columns(width) : columns);
    const text = await app.locator('body').innerText();
    assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}|@example|__OIKSYS/);
    assert.ok(text.includes('Marca sintética'));
    assert.equal(await app.locator('html').getAttribute('data-theme'), theme);
    const overflow = Math.max(...await Promise.all(['html', '[data-slot="table-container"]'].map(sel =>
      app.locator(sel).evaluate(e => e.scrollWidth - e.clientWidth))));
    assert.ok(overflow <= 0, `horizontal overflow of ${overflow}px at ${width}px`);
    const messages = await page.evaluate(() => window.messages);
    assert.deepEqual(messages.slice(0, 2), ['ui/initialize', 'ui/notifications/initialized']);
    assert.ok(messages.includes('ui/notifications/size-changed'));
    assert.ok(!messages.some(m => m === 'tools/call' || m === 'resources/read'), messages.join());
    assert.deepEqual(requests, []);
    assert.deepEqual(notices, []);
    if (process.env.WIDGET_SHOTS) await page.screenshot({ path: join(process.env.WIDGET_SHOTS, `${file.replace('.html', '')}-${name}-${theme}-${width}.png`), fullPage: true });
    return { page, app, table, text };
  };
}

const wall = {
  schema: 'analysis.wall.v1', mode: 'ads', project_id: UUID, project_name: 'Norte Sintética', count: 9, next_cursor: 'signed-abc',
  results: [
    { id: UUID, name: '08/10 Curso de diseño 203,52€ al mes', client: 'Norte Sintética', status: 'ACTIVE',
      spend: '1234.50', leads: 40, cpl: '30.86', cpl_change_pct: -12.5, verdict: 'good',
      effective_verdict: { class: 'good', source: 'jev', read_at: '2026-10-14T08:00:00Z' }, ai: { judgement: 'watch', action: 'Revisar' }, context: 0 },
    { id: UUID, name: `Vídeo para ana@example.test ${UUID}`, status: 'PAUSED', spend: '0.00', leads: 0, cpl: null, verdict: 'insufficient', context: 0 },
    { id: UUID, name: 'Dos monedas', spend: null, leads: null, cpl: null, verdict: 'bad',
      metrics: [{ spend: '100.00', leads: 4, cpl: '25.00', context: 0 }, { spend: '50', leads: 1, cpl: '50', context: 1 }] },
    { id: UUID, name: UUID, spend: 12, leads: 'x', cpl: 'NaN', verdict: 'warn', context: 7 },
    { id: UUID, name: 'Sin lectura de Jev', spend: '10.00', leads: 1, cpl: '10.00', verdict: 'unknown', context: 0 },
    { id: UUID, name: 'Clase inventada', spend: '10.00', leads: 1, cpl: '10.00', verdict: 'excellent', context: 0 },
  ],
  contexts: [{ account_id: UUID, currency: 'EUR', definition: 0, window: 0 }, { account_id: UUID, currency: 'USD', window: 0 }],
  windows: [{ from: '2026-10-01', to: '2026-10-14', timezone: 'Europe/Madrid' }], definitions: [{ id: UUID }],
};
// detail=true: the native row, with the figures in metrics[].current and the effective verdict as an object.
const detailedWall = { project_name: 'Norte Sintética', next_cursor: null, results: [{ id: UUID, name: 'Detalle',
  verdict: { class: 'warn', source: 'jev' }, metrics: [{ currency: 'EUR', current: { spend: '99.40', leads: 3, cpl: '33.13' } }] }] };
const emptyWall = { project_name: 'Norte Sintética', results: [], next_cursor: 'signed-abc' };
// The worst case at 360 px: a word of 200 letters, nine-digit figures and the widest badge («Sin lectura»).
const longWall = { project_name: 'Norte Sintética', next_cursor: null, results: [
  { id: UUID, name: `Anuncio ${LONG}`, spend: '123456789.00', leads: 123456, cpl: '99999.99', verdict: 'insufficient', context: 0 },
  { id: UUID, name: `Otro${LONG}`, spend: '987654321.00', leads: 987654, cpl: '88888.88', verdict: 'unknown', context: 0 }],
  contexts: [{ currency: 'EUR' }] };

// Intl separates the figure from the currency with a hard space; the tests compare with normal spaces.
const normalize = value => JSON.parse(JSON.stringify(value).replaceAll('\u00a0', ' '));

test('ads preserve spend, leads, CPL, currency and verdict', () => {
  const { rows, client, dateRange, hasMore } = normalize(ads(wall));
  assert.equal(client, 'Norte Sintética');
  assert.equal(dateRange, '1 oct 2026 – 14 oct 2026');
  assert.equal(hasMore, true);
  assert.deepEqual(rows[0], { key: 0, name: '08/10 Curso de diseño 203,52€ al mes',
    groups: [{ spend: '1235 €', leads: '40', cpl: '30,86 €' }], verdict: { name: 'Bien', tone: 'good' } });
  assert.deepEqual(rows[1].groups, [{ spend: '0 €', leads: '0', cpl: null }]);
  assert.deepEqual(rows[1].verdict, { name: 'Sin datos', tone: 'neutral' });
  // Two groups (EUR and USD): one on each line, never added up.
  assert.deepEqual(rows[2].groups, [{ spend: '100 €', leads: '4', cpl: '25,00 €' }, { spend: '50 US$', leads: '1', cpl: '50,00 US$' }]);
  assert.equal(rows[2].verdict.name, 'Malo');
  // A context that does not exist leaves the figure without a currency; what is not a number is not painted.
  assert.deepEqual(rows[3].groups, [{ spend: '12', leads: null, cpl: null }]);
  assert.equal(rows[3].verdict.name, 'Vigilar');
  assert.equal(rows[4].verdict.name, 'Sin lectura');
  assert.equal(rows[5].verdict, null);
});

test('ads hide UUIDs and emails in every field', () => {
  const { rows } = ads(wall);
  assert.equal(rows[1].name, 'Vídeo para … …');
  assert.equal(rows[3].name, 'Sin nombre');
  assert.doesNotMatch(JSON.stringify(ads(wall)), /[0-9a-f]{8}-[0-9a-f]{4}|@example|signed-|jev|ACTIVE/);
});

test('ads handle full detail, empty pages and unexpected input', () => {
  assert.deepEqual(normalize(ads(detailedWall)).rows[0].groups, [{ spend: '99 €', leads: '3', cpl: '33,13 €' }]);
  assert.equal(ads(detailedWall).rows[0].verdict.name, 'Vigilar');
  assert.equal(ads(detailedWall).dateRange, '');
  assert.deepEqual(ads(emptyWall).rows, []);
  assert.equal(ads(emptyWall).hasMore, true);
  assert.equal(ads({ results: [], has_more: true }).hasMore, true);
  assert.deepEqual(ads(undefined), { rows: [], client: '', dateRange: '', hasMore: false });
  assert.equal(ads({ results: Array.from({ length: 80 }, () => ({ name: 'a' })) }).rows.length, 50);
  // Without any figure (fields without metrics): the row comes out with «—», not with zeros.
  assert.deepEqual(ads({ results: [null, 3, { name: 'Solo nombre' }] }).rows[0].groups, [{ spend: null, leads: null, cpl: null }]);
  // Windows with different dates: none is chosen.
  assert.equal(ads({ results: [], windows: [{ from: '2026-10-01', to: '2026-10-14' }, { from: '2026-10-02', to: '2026-10-15' }] }).dateRange, '');
});

test('the ad table is accessible offline at 360 px and follows the host theme', { skip: skipBrowser }, async t => {
  const openPage = await openHost(t, ADS);
  for (const [theme, width] of [['light', 640], ['dark', 640], ['light', 420], ['dark', 360]]) {
    const { page, table, text: raw } = await openPage({ theme, width, data: wall, expected: /Curso de diseño/, name: 'base' });
    const text = raw.replaceAll('\u00a0', ' ');
    assert.equal(await table.locator('tbody tr').count(), 6);
    for (const expectedText of ['Anuncios · Norte Sintética', '1 oct 2026', '6 anuncios en esta página', '1235 €', '30,86 €',
                         'Bien', 'Malo', 'Vigilar', 'Sin datos', 'Sin lectura', '50 US$', 'Vídeo para … …', 'página siguiente'])
      assert.ok(text.includes(expectedText), expectedText);
    // Figures never break into two lines, not even at 360 px.
    const brokenWords = await table.locator('tbody td[class*="text-right"] span').evaluateAll(nodes =>
      nodes.filter(e => e.getClientRects().length > 1 || e.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(e).lineHeight)).map(e => e.textContent));
    assert.deepEqual(brokenWords, [], `broken figures at ${width}px`);
    // The verdict always has its word, not only a colour.
    assert.deepEqual(await table.locator('tbody [data-slot="badge"]:visible').allInnerTexts(), ['Bien', 'Sin datos', 'Malo', 'Vigilar', 'Sin lectura']);
    await page.close();
  }
});

test('long ad names and large figures fit at 360 px', { skip: skipBrowser }, async t => {
  const openPage = await openHost(t, ADS);
  for (const theme of ['light', 'dark']) for (const [n, font] of FONTS.entries()) {
    const { page, table, text } = await openPage({ theme, width: 360, data: longWall, expected: /Anuncio x+/, name: `long-${n}`, font });
    for (const expectedText of ['123.456.789', '123.456', '99.999,99', '987.654.321', 'Sin datos', 'Sin lectura']) assert.ok(text.includes(expectedText), expectedText);
    const overflows = await table.locator('td, td [data-slot="badge"]').evaluateAll(nodes => nodes.map(e => e.scrollWidth - e.clientWidth));
    assert.ok(Math.max(...overflows) <= 0, `content exceeds container by ${overflows}`);
    // The four useful columns are still there, and the verdict, below the name.
    assert.deepEqual(await table.locator('tbody [data-slot="badge"]:visible').allInnerTexts(), ['Sin datos', 'Sin lectura']);
    await page.close();
  }
});

test('an empty ad page with a cursor describes only that page', { skip: skipBrowser }, async t => {
  const openPage = await openHost(t, ADS);
  const { page, text } = await openPage({ theme: 'dark', width: 360, data: emptyWall, expected: /En esta página no hay anuncios/, name: 'empty' });
  assert.ok(text.includes('Hay más resultados'));
  assert.doesNotMatch(text, /No hay anuncios en estos/);
  await page.close();
});

// The client results widget shows orders and one table per account.
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PROJECT = id(1);

// Compact response from get_analysis_dealer_results.
const compact = {
  project_id: PROJECT, project_name: 'Estudio Brumela',
  connector: { configured: true },
  current: {
    month: '2026-10', orders: { pedidos: 8, source: 'manual', observed_at: '2026-10-14T10:00:00Z' },
    groups: [
      { context: 0, totals: { ad: { spend: '10.00', leads: 3, cpl: '3.33', ctr: '1.00' },
        campaign: { spend: '11.00', leads: 3, cpl: '3.67', ctr: '1.00' },
        account: { spend: '1234.50', leads: 41, cpl: '30.11', ctr: '1.00', coverage: { requested_days: 31, queried_days: 30, failed_days: 1 } } },
        reconciliation: { status: 'incomplete' } },
      { context: 1, totals: { account: { spend: '50.00', leads: 0, cpl: null, ctr: '0.00' } } },
    ],
  },
  previous: {
    month: '2026-09', orders: null,
    groups: [{ context: 2, totals: { account: { spend: '900.00', leads: 30, cpl: '30.00', ctr: '1.00' } } }],
  },
  contexts: [
    { account_id: id(100), currency: 'EUR', data_origin: 'real', definition: 0, window: 0 },
    { account_id: id(101), currency: 'USD', data_origin: 'synthetic', definition: 0, window: 0 },
    { account_id: id(100), currency: 'EUR', data_origin: 'real', definition: 0, window: 1 },
  ],
  definitions: [{ id: id(200), timezone_name: 'Europe/Madrid' }],
  windows: [{ from: '2026-10-01', to: '2026-10-31' }, { from: '2026-09-01', to: '2026-09-30' }],
};
// The worst case at 360 px: nine-figure amounts in dollars in both months and a long source without spaces.
const large = { project_id: PROJECT, project_name: 'Estudio Brumela', connector: { configured: true },
  current: { month: '2026-10', orders: { pedidos: 123456, source: 'crm-navegador-estudio-brumela-pedidos', observed_at: '2026-10-14T10:00:00Z' },
    groups: [{ context: 0, totals: { account: { spend: '123456789.99', leads: 987654, cpl: '99999.99' } } }] },
  previous: { month: '2026-09', orders: { pedidos: 99999, source: 'manual', observed_at: '2026-09-30T10:00:00Z' },
    groups: [{ context: 0, totals: { account: { spend: '987654321.00', leads: 123456, cpl: '88888.88' } } }] },
  contexts: [{ account_id: id(100), currency: 'USD', data_origin: 'real' }] };
const empty = { project_id: PROJECT, project_name: id(1), connector: { configured: false },
  current: { month: '2026-10', orders: null, groups: [] }, previous: { month: '2026-09', orders: null, groups: [] } };

test('results preserve orders, leads, spend and CPL without totals or invented zeros', () => {
  const d = normalize(results(compact));
  assert.equal(d.client, 'Estudio Brumela');
  assert.deepEqual([d.current.monthText, d.previous.monthText, d.current.short], ['octubre de 2026', 'septiembre de 2026', 'oct 2026']);
  assert.equal(d.current.orders.value, '8');
  assert.match(d.current.orders.source, /^manual · 14 oct 2026$/);
  assert.deepEqual(d.previous.orders, { value: '—', source: '' });  // no orders is not zero
  assert.equal(d.accounts.length, 2);
  const [eur, usd] = d.accounts;
  assert.deepEqual([eur.name, eur.currency, eur.isTest, eur.level], ['Cuenta 1', 'EUR', false, 'cuenta']);
  assert.deepEqual(eur.rows.map(f => [f.label, f.current, f.previous]), [
    ['Leads', '41', '30'], ['Gasto', '1234,50 €', '900,00 €'], ['CPL', '30,11 €', '30,00 €']]);
  assert.deepEqual(eur.notices, ['Cobertura incompleta en octubre de 2026.', 'Anuncios y campañas: conciliación incompleta en octubre de 2026.']);
  assert.deepEqual([usd.name, usd.isTest], ['Cuenta 2', true]);
  assert.deepEqual(usd.rows.map(f => [f.current, f.previous]), [['0', '—'], ['50,00 US$', '—'], ['—', '—']]);
  assert.equal(d.noConnector, false);
});

test('results hide UUIDs and emails', () => {
  const odd = structuredClone(compact);
  odd.project_name = `Cliente ana@example.test ${id(9)}`;
  odd.current.orders.source = `import_${id(5)}`;
  const text = JSON.stringify(results(odd));
  assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}|@example/);
  assert.equal(results(odd).client, 'Cliente … …');
  assert.equal(results(empty).client, '');
});

test('results flag missing accounts and connector and display only requested fields', () => {
  const d = results(empty);
  assert.deepEqual([d.accounts, d.noConnector], [[], true]);
  const only = structuredClone(compact);
  for (const g of [...only.current.groups, ...only.previous.groups]) for (const k of Object.keys(g.totals)) g.totals[k] = { spend: g.totals[k].spend };
  assert.deepEqual(results(only).accounts[0].rows.map(f => f.label), ['Gasto']);
});

test('detailed results display native groups', () => {
  const native = { project_id: PROJECT, project_name: 'Estudio Brumela', current: { month: '2026-10',
    orders: { pedidos: 2, source: 'csv', observed_at: '2026-10-02T00:00:00Z' },
    metrics: { connector: { configured: true }, unqueried_accounts: [id(7)], groups: [{ account_id: id(100), currency: 'EUR', data_origin: 'real',
      definition: { timezone_name: 'Europe/Madrid' }, totals: { account: { spend: '5.00', leads: 1, cpl: '5.00', delivery_coverage: { status: 'complete' } } },
      coverage: { account: { requested_days: 31, queried_days: 31, failed_days: 0, partial_days: 0, retained_rows: 0 } } }] } },
    previous: { month: '2026-09', orders: null, metrics: { groups: [] } } };
  const d = normalize(results(native));
  assert.deepEqual(d.accounts[0].rows.map(f => f.current), ['1', '5,00 €', '5,00 €']);
  assert.deepEqual(d.accounts[0].notices, []);
  assert.equal(d.unqueried, 1);
});

test('results tolerate unexpected input', () => {
  for (const odd of [undefined, null, 'x', { current: 'x', previous: [] }, { current: { groups: [null, 3, { totals: 'x' }] } },
    { current: { month: '2026-13', orders: { pedidos: -1 } } }]) {
    const d = results(odd);
    assert.equal(typeof d.current.monthText, 'string');
    assert.ok(Array.isArray(d.accounts));
  }
  assert.equal(results({ current: { orders: { pedidos: -1 } } }).current.orders.value, '—');
  const many = { current: { groups: Array.from({ length: 30 }, (_, i) => ({ context: i, totals: { account: { leads: 1 } } })) },
    contexts: Array.from({ length: 30 }, (_, i) => ({ account_id: id(i) })) };
  assert.equal(results(many).accounts.length, 10);
});

test('the results summary is accessible offline at 360 px and follows the host theme', { skip: skipBrowser }, async t => {
  const { chromium } = await import(browserModule);
  const widget = (await readFile(join(dirname(built), 'resultados.html'), 'utf8')).replaceAll('__OIKSYS_MARCA__', 'Marca sintética');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const scenario = {};
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(host(widget, scenario.theme, scenario.data));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const origin = `http://127.0.0.1:${server.address().port}/`;

  for (const [name, data, theme, width] of [['base', compact, 'light', 640], ['base', compact, 'dark', 640], ['base', compact, 'dark', 360],
                                              ['large', large, 'light', 360], ['large', large, 'dark', 360], ['empty', empty, 'light', 360]]) {
    Object.assign(scenario, { theme, data });
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    const requests = [], notices = [];
    page.on('request', r => { if (r.url() !== origin) requests.push(r.url()); });
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) notices.push(m.text()); });
    await page.goto(origin);
    const app = page.frameLocator('#app');
    await app.getByRole('heading', { name: 'Ventas' }).waitFor();
    const text = normalize(await app.locator('body').innerText());
    assert.doesNotMatch(text, /[0-9a-f]{8}-[0-9a-f]{4}|@example|__OIKSYS/);
    assert.ok(text.includes('Marca sintética'));
    assert.equal(await app.locator('html').getAttribute('data-theme'), theme);
    const sales = app.getByRole('table', { name: /Pedidos del mes/ });
    assert.deepEqual(await sales.getByRole('columnheader').allInnerTexts(), ['Concepto', 'Oct 2026', 'Sept 2026']);
    assert.equal(await sales.getByRole('rowheader').innerText(), 'Pedidos');
    if (name === 'base') {
      for (const expectedText of ['Estudio Brumela', '1234,50 €', 'manual · 14 oct 2026', 'Meta · Cuenta 2 · USD', 'Datos de prueba',
                           'Cobertura incompleta en octubre de 2026.', 'Totales a nivel de cuenta.'])
        assert.ok(text.includes(expectedText), expectedText);
      const account = app.getByRole('table', { name: /Meta · Cuenta 1 · EUR/ });
      assert.deepEqual(await account.getByRole('rowheader').allInnerTexts(), ['Leads', 'Gasto', 'CPL']);
    } else if (name === 'large') {
      for (const expectedText of ['123.456.789,99 US$', '987.654.321,00 US$', '99.999,99 US$', '987.654']) assert.ok(text.includes(expectedText), expectedText);
    } else {
      assert.ok(text.includes('La conexión con Meta no está configurada'));
    }
    const overflow = Math.max(...await app.locator('html, [data-slot="table-container"], td, th').evaluateAll(nodes => nodes.map(e => e.scrollWidth - e.clientWidth)));
    assert.ok(overflow <= 0, `horizontal overflow of ${overflow}px at ${width}px`);
    const messages = await page.evaluate(() => window.messages);
    assert.deepEqual(messages.slice(0, 2), ['ui/initialize', 'ui/notifications/initialized']);
    assert.ok(messages.includes('ui/notifications/size-changed'));
    assert.ok(!messages.some(m => m === 'tools/call' || m === 'resources/read'), messages.join());
    assert.deepEqual(requests, []);
    assert.deepEqual(notices, []);
    if (process.env.WIDGET_SHOTS) await page.screenshot({ path: join(process.env.WIDGET_SHOTS, `resultados-${name}-${theme}-${width}.png`), fullPage: true });
    await page.close();
  }
});
