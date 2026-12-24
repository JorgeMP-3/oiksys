// Widgets of pieces, ads and a client's results. The data is synthetic.
// - Always: the normalization in datos.js, datos-anuncios.js and resultados.js, with node --test.
// - With PROFILE_BROWSER_MODULE (Playwright from the synthetic environment) and WIDGET_HTML (the piezas.html built in
//   the image; anuncios.html and resultados.html are looked for next to it): a synthetic host that does what the
//   2026-01-26 spec asks (isolated iframe, default CSP, ui/initialize, tool-result, theme change). WIDGET_SHOTS, if it
//   exists, receives the screenshots.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { once } from 'node:events';
import { piezas, visible } from './src/widgets/datos.js';
import { anuncios } from './src/widgets/datos-anuncios.js';
import { resultados } from './src/widgets/resultados.js';

const UUID = '0b6f7f6e-5d1c-4a7e-9a55-1f7f0e6b2c11';
const resultado = {
  results: [
    { id: UUID, sequence_id: 12, project__identifier: 'NORTE', name: 'Creatividad VN noviembre',
      state: { id: UUID, name: 'En diseño', group: 'started', color: '#3366ff' },
      assignees: [{ id: UUID, display_name: 'Ana Sintética', email: 'ana@example.test' }, { id: UUID, first_name: 'Luis', last_name: 'Prueba' }] },
    { id: UUID, sequence_id: 7, name: 'Vídeo VO con un título bastante largo para que tenga que partirse en dos líneas en el móvil',
      state: { id: UUID, name: 'En revisión', group: 'started', color: 'url(x)' }, assignees: [] },
    { id: UUID, name: 'Sin expandir', state: UUID, assignees: [UUID, { id: UUID, email: 'solo@example.test' }] },
    // Free text from Plane with an email or a UUID inside: it is never painted.
    { id: UUID, sequence_id: 9, project__identifier: 'NORTE', name: `Enviar a ana@example.test el ${UUID}`,
      state: { id: UUID, name: UUID, group: 'started', color: '#3366ff' },
      assignees: [{ id: UUID, display_name: 'ana@example.test' }, { id: UUID, display_name: UUID }, { id: UUID, display_name: `id_${UUID}` },
                  { id: UUID, display_name: '  ', first_name: 'Eva', last_name: 'eva@example.test' }] },
  ],
  next_cursor: '10:1:0',
};
const LARGA = 'x'.repeat(200);
const largo = { results: [{ id: UUID, sequence_id: 3, project__identifier: 'NORTE', name: `Título ${LARGA}`,
  state: { id: UUID, name: `Estado${LARGA}`, group: 'started' }, assignees: [{ id: UUID, display_name: `Responsable${LARGA}` }] }],
  next_cursor: null };
const vacia = { results: [], next_cursor: '10:5:0' };
// An empty last page: the call may have come in with a cursor, so it does not speak of the whole project either.
const ultima = { results: [], next_cursor: null };

test('datos: solo nombres visibles, nunca UUID ni correos', () => {
  const { filas, hayMas } = piezas(resultado);
  assert.equal(hayMas, true);
  assert.deepEqual(filas.map(f => f.referencia), ['NORTE-12', '#7', '', 'NORTE-9']);
  assert.deepEqual(filas[0].responsables, ['Ana Sintética', 'Luis Prueba']);
  assert.deepEqual(filas[0].estado, { nombre: 'En diseño', color: '#3366ff', tono: 'learn' });
  assert.equal(filas[1].estado.color, null);
  assert.equal(filas[2].estado, null);
  assert.deepEqual(filas[2].responsables, []);
  assert.equal(filas[3].nombre, 'Enviar a … el …');
  assert.equal(filas[3].estado, null);
  assert.deepEqual(filas[3].responsables, ['id_…', 'Eva …']);
  assert.doesNotMatch(JSON.stringify(filas), /[0-9a-f]{8}-[0-9a-f]{4}|@example/);
});

test('datos: un correo o un UUID como nombre no se pinta', () => {
  for (const nombre of ['ana@example.test', ` ${UUID} `, UUID.replaceAll('-', '').toUpperCase(), '<ana@example.test>', '… @', ''])
    assert.equal(visible(nombre), '', nombre);
  // A UUID stuck to `_` or to another letter is hidden too (`\b` did not see it).
  for (const [nombre, limpio] of [[`id_${UUID}`, 'id_…'], [`x${UUID}y`, 'x…y'], [`${UUID}_n`, '…_n'],
                                  [`Pieza ${UUID.replaceAll('-', '')}_2`, 'Pieza …_2']])
    assert.equal(visible(nombre), limpio, nombre);
  // A UUID the connector cut with «…» does not leave its start in sight either; a normal word that was cut does.
  for (const [nombre, limpio] of [[`Para … ${UUID.slice(0, 26)}…`, 'Para … …'], [`Anuncio ${UUID.slice(0, 8)}…`, 'Anuncio …'],
                                  ['Ladera renting particular…', 'Ladera renting particular…']])
    assert.equal(visible(nombre), limpio, nombre);
  assert.equal(visible('Ana  Sintética'), 'Ana Sintética');
  assert.equal(visible('Revisar con luis@example.test'), 'Revisar con …');
  const fila = piezas({ results: [{ name: 'ana@example.test', state: { name: 'luis@example.test' }, assignees: [{ display_name: UUID }] }] }).filas[0];
  assert.deepEqual([fila.nombre, fila.estado, fila.responsables], ['Sin título', null, []]);
});

test('datos: una página vacía con cursor no dice que no haya más', () => {
  assert.deepEqual(piezas(vacia), { filas: [], hayMas: true });
  assert.deepEqual(piezas(ultima), { filas: [], hayMas: false });
});

test('datos: entradas raras no rompen la tabla', () => {
  assert.deepEqual(piezas(undefined), { filas: [], hayMas: false });
  assert.deepEqual(piezas({ results: 'x', next_cursor: null }), { filas: [], hayMas: false });
  assert.equal(piezas({ results: Array.from({ length: 80 }, () => ({ name: 'p' })) }).filas.length, 50);
  assert.equal(piezas({ results: [null, 3, { name: 5 }] }).filas[0].nombre, 'Sin título');
});

const CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'self'";

// The fonts a chat gives. The default one of the machine, which can be of any width, and one that is always wider than
// Arial by the same amount, so that the narrowest case does not depend on the machine.
const FUENTES = ['system-ui, sans-serif', '"Ancha", sans-serif'];
const ANCHA = '@font-face { font-family: "Ancha"; src: local("Liberation Sans"), local("Arial"); size-adjust: 110%; }';

function host(widget, tema, resultado, fuente) {
  const html = widget.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${CSP}"><style>${ANCHA}</style>`);
  const datos = JSON.stringify({ html, tema, resultado, fuente }).replace(/</g, '\\u003c');
  return `<!doctype html><html><body style="margin:0;background:${tema === 'dark' ? '#262624' : '#f5f4ed'}">
<iframe id="app" title="Widget" sandbox="allow-scripts" style="border:0;width:100%;height:40px"></iframe>
<script>
const { html, tema, resultado, fuente } = ${datos};
const marco = document.getElementById('app');
window.registro = [];
window.addEventListener('message', ({ source, data }) => {
  if (source !== marco.contentWindow) return;
  window.registro.push(data.method || 'respuesta');
  const enviar = m => marco.contentWindow.postMessage({ jsonrpc: '2.0', ...m }, '*');
  if (data.method === 'ui/initialize') enviar({ id: data.id, result: { protocolVersion: '2026-01-26', hostInfo: { name: 'host-sintetico', version: '1' }, hostCapabilities: {}, hostContext: { theme: tema, displayMode: 'inline', styles: { variables: { '--font-sans': fuente } } } } });
  if (data.method === 'ui/notifications/initialized') {
    enviar({ method: 'ui/notifications/tool-input', params: { arguments: { workspace_slug: 'demo' } } });
    enviar({ method: 'ui/notifications/tool-result', params: { content: [{ type: 'text', text: '{}' }], structuredContent: resultado } });
  }
  if (data.method === 'ui/notifications/size-changed') marco.style.height = data.params.height + 'px';
});
marco.srcdoc = html;
</script></body></html>`;
}

const navegador = process.env.PROFILE_BROWSER_MODULE, construido = process.env.WIDGET_HTML;
const sinNavegador = !(navegador && construido);

const PIEZAS = { fichero: 'piezas.html', columnas: ['Pieza', 'Estado', 'Responsable'] };
// Below 420 px the verdict goes inside the ad's cell and its column is not seen.
const ANUNCIOS = { fichero: 'anuncios.html', columnas: ancho => ['Anuncio', 'Gasto', 'Leads', 'CPL', ...(ancho < 420 ? [] : ['Veredicto'])] };

async function abrirHost(t, { fichero, columnas } = PIEZAS) {
  const { chromium } = await import(navegador);
  const widget = (await readFile(join(dirname(construido), fichero), 'utf8')).replaceAll('__OIKSYS_MARCA__', 'Marca sintética');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const caso = { tema: 'light', resultado, fuente: FUENTES[0] };
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(host(widget, caso.tema, caso.resultado, caso.fuente));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const origen = `http://127.0.0.1:${server.address().port}/`;

  // Opens the host with a result and a theme, waits for the table and checks what every case shares.
  return async function abrir({ tema, ancho, datos, espera, nombre, fuente = FUENTES[0] }) {
    Object.assign(caso, { tema, resultado: datos, fuente });
    const page = await browser.newPage({ viewport: { width: ancho, height: 700 } });
    const peticiones = [], avisos = [];
    page.on('request', r => { if (r.url() !== origen) peticiones.push(r.url()); });
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) avisos.push(m.text()); });
    await page.goto(origen);
    const app = page.frameLocator('#app');
    const tabla = app.getByRole('table');
    await tabla.getByRole('cell', { name: espera }).waitFor();
    assert.deepEqual(await tabla.getByRole('columnheader').allInnerTexts(), typeof columnas === 'function' ? columnas(ancho) : columnas);
    const texto = await app.locator('body').innerText();
    assert.doesNotMatch(texto, /[0-9a-f]{8}-[0-9a-f]{4}|@example|__OIKSYS/);
    assert.ok(texto.includes('Marca sintética'));
    assert.equal(await app.locator('html').getAttribute('data-theme'), tema);
    const desborde = Math.max(...await Promise.all(['html', '[data-slot="table-container"]'].map(sel =>
      app.locator(sel).evaluate(e => e.scrollWidth - e.clientWidth))));
    assert.ok(desborde <= 0, `desborde horizontal de ${desborde}px a ${ancho}px`);
    const registro = await page.evaluate(() => window.registro);
    assert.deepEqual(registro.slice(0, 2), ['ui/initialize', 'ui/notifications/initialized']);
    assert.ok(registro.includes('ui/notifications/size-changed'));
    assert.ok(!registro.some(m => m === 'tools/call' || m === 'resources/read'), registro.join());
    assert.deepEqual(peticiones, []);
    assert.deepEqual(avisos, []);
    if (process.env.WIDGET_SHOTS) await page.screenshot({ path: join(process.env.WIDGET_SHOTS, `${fichero.replace('.html', '')}-${nombre}-${tema}-${ancho}.png`), fullPage: true });
    return { page, app, tabla, texto };
  };
}

test('widget: tabla accesible, tema del host, sin red', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t);
  for (const [tema, ancho] of [['light', 640], ['dark', 640], ['dark', 360]]) {
    const { page, app, tabla, texto } = await abrir({ tema, ancho, datos: resultado, espera: /Creatividad VN noviembre/, nombre: 'base' });
    assert.equal(await tabla.locator('tbody tr').count(), 4);
    for (const visto of ['NORTE-12', 'En diseño', 'Ana Sintética, Luis Prueba', 'Sin asignar', 'Enviar a … el …', 'id_…, Eva …', 'página siguiente', 'en esta página'])
      assert.ok(texto.includes(visto), visto);
    // A normal word (fewer than 12 letters) is never broken: each one takes a single line.
    const partidas = await tabla.locator('tbody td').evaluateAll(celdas => celdas.flatMap(celda => {
      const fuera = [], recorrido = document.createTreeWalker(celda, NodeFilter.SHOW_TEXT);
      for (let nodo; (nodo = recorrido.nextNode());) {
        for (const m of nodo.data.matchAll(/\S{2,11}/g)) {
          const r = document.createRange(); r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length);
          if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) fuera.push(m[0]);
        }
      }
      return fuera;
    }));
    assert.deepEqual(partidas, [], `palabras partidas a ${ancho}px`);
    const fondo = await app.locator('[data-slot="table-container"]').evaluate(e => getComputedStyle(e).backgroundColor);
    assert.equal(fondo, tema === 'dark' ? 'rgb(21, 21, 23)' : 'rgb(255, 255, 255)');
    await page.close();
  }
});

test('widget: título, estado y responsable de una sola palabra larga no desbordan', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t);
  for (const ancho of [640, 360]) {
    const { page, tabla, texto } = await abrir({ tema: 'light', ancho, datos: largo, espera: /Título x+/, nombre: 'largo' });
    for (const visto of ['NORTE-3', 'Estadoxxx', 'Responsablexxx']) assert.ok(texto.includes(visto), visto);
    // No cell, nor the state's badge, goes out of its box.
    const salidas = await tabla.locator('td, td [data-slot="badge"], td span').evaluateAll(nodos => nodos.map(e => e.scrollWidth - e.clientWidth));
    assert.ok(Math.max(...salidas) <= 0, `contenido más ancho que su caja: ${salidas}`);
    await page.close();
  }
});

test('widget: una página vacía con cursor solo habla de esa página', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t);
  const { page, texto } = await abrir({ tema: 'light', ancho: 640, datos: vacia, espera: /En esta página no hay piezas en curso/, nombre: 'vacia' });
  assert.ok(texto.includes('Hay más resultados'));
  assert.doesNotMatch(texto, /No hay piezas en curso|proyecto/);
  await page.close();
});

test('widget: una última página vacía tampoco habla del proyecto entero', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t);
  const { page, texto } = await abrir({ tema: 'light', ancho: 360, datos: ultima, espera: /No hay piezas en curso en estos resultados/, nombre: 'ultima' });
  assert.doesNotMatch(texto, /proyecto|Hay más resultados|página siguiente/);
  await page.close();
});

// Ads: the compact result of get_analysis_wall, as `project_report` leaves it (figures as text, the currency in
// `contexts`, several groups of metrics in `metrics` without adding them up) and a row of detail=true.
const muro = {
  schema: 'analysis.wall.v1', mode: 'ads', project_id: UUID, project_name: 'Norte Sintética', count: 9, next_cursor: 'signed-abc',
  results: [
    { id: UUID, name: '08/10 Cendra Ladera 203,52€ renting', client: 'Norte Sintética', status: 'ACTIVE',
      spend: '1234.50', leads: 40, cpl: '30.86', cpl_change_pct: -12.5, verdict: 'good',
      effective_verdict: { class: 'good', source: 'jev', read_at: '2026-10-14T08:00:00Z' }, ai: { judgement: 'watch', action: 'Revisar' }, context: 0 },
    { id: UUID, name: `Vídeo VO para ana@example.test ${UUID}`, status: 'PAUSED', spend: '0.00', leads: 0, cpl: null, verdict: 'insufficient', context: 0 },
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
const muroDetalle = { project_name: 'Norte Sintética', next_cursor: null, results: [{ id: UUID, name: 'Detalle',
  verdict: { class: 'warn', source: 'jev' }, metrics: [{ currency: 'EUR', current: { spend: '99.40', leads: 3, cpl: '33.13' } }] }] };
const muroVacio = { project_name: 'Norte Sintética', results: [], next_cursor: 'signed-abc' };
// The worst case at 360 px: a word of 200 letters, nine-digit figures and the widest badge («Sin lectura»).
const muroLargo = { project_name: 'Norte Sintética', next_cursor: null, results: [
  { id: UUID, name: `Anuncio ${LARGA}`, spend: '123456789.00', leads: 123456, cpl: '99999.99', verdict: 'insufficient', context: 0 },
  { id: UUID, name: `Otro${LARGA}`, spend: '987654321.00', leads: 987654, cpl: '88888.88', verdict: 'unknown', context: 0 }],
  contexts: [{ currency: 'EUR' }] };

// Intl separates the figure from the currency with a hard space; the tests compare with normal spaces.
const plano = valor => JSON.parse(JSON.stringify(valor).replaceAll('\u00a0', ' '));

test('anuncios: gasto, leads, CPL y veredicto tal como vienen, con su moneda', () => {
  const { filas, cliente, ventana, hayMas } = plano(anuncios(muro));
  assert.equal(cliente, 'Norte Sintética');
  assert.equal(ventana, '1 oct 2026 – 14 oct 2026');
  assert.equal(hayMas, true);
  assert.deepEqual(filas[0], { clave: 0, nombre: '08/10 Cendra Ladera 203,52€ renting',
    grupos: [{ gasto: '1235 €', leads: '40', cpl: '30,86 €' }], veredicto: { nombre: 'Bien', tono: 'good' } });
  assert.deepEqual(filas[1].grupos, [{ gasto: '0 €', leads: '0', cpl: null }]);
  assert.deepEqual(filas[1].veredicto, { nombre: 'Sin datos', tono: 'neutral' });
  // Two groups (EUR and USD): one on each line, never added up.
  assert.deepEqual(filas[2].grupos, [{ gasto: '100 €', leads: '4', cpl: '25,00 €' }, { gasto: '50 US$', leads: '1', cpl: '50,00 US$' }]);
  assert.equal(filas[2].veredicto.nombre, 'Malo');
  // A context that does not exist leaves the figure without a currency; what is not a number is not painted.
  assert.deepEqual(filas[3].grupos, [{ gasto: '12', leads: null, cpl: null }]);
  assert.equal(filas[3].veredicto.nombre, 'Vigilar');
  assert.equal(filas[4].veredicto.nombre, 'Sin lectura');
  assert.equal(filas[5].veredicto, null);
});

test('anuncios: ni UUID ni correos, ni en el nombre ni en ningún otro sitio', () => {
  const { filas } = anuncios(muro);
  assert.equal(filas[1].nombre, 'Vídeo VO para … …');
  assert.equal(filas[3].nombre, 'Sin nombre');
  assert.doesNotMatch(JSON.stringify(anuncios(muro)), /[0-9a-f]{8}-[0-9a-f]{4}|@example|signed-|jev|ACTIVE/);
});

test('anuncios: detail=true, páginas vacías y entradas raras', () => {
  assert.deepEqual(plano(anuncios(muroDetalle)).filas[0].grupos, [{ gasto: '99 €', leads: '3', cpl: '33,13 €' }]);
  assert.equal(anuncios(muroDetalle).filas[0].veredicto.nombre, 'Vigilar');
  assert.equal(anuncios(muroDetalle).ventana, '');
  assert.deepEqual(anuncios(muroVacio).filas, []);
  assert.equal(anuncios(muroVacio).hayMas, true);
  assert.equal(anuncios({ results: [], has_more: true }).hayMas, true);
  assert.deepEqual(anuncios(undefined), { filas: [], cliente: '', ventana: '', hayMas: false });
  assert.equal(anuncios({ results: Array.from({ length: 80 }, () => ({ name: 'a' })) }).filas.length, 50);
  // Without any figure (fields without metrics): the row comes out with «—», not with zeros.
  assert.deepEqual(anuncios({ results: [null, 3, { name: 'Solo nombre' }] }).filas[0].grupos, [{ gasto: null, leads: null, cpl: null }]);
  // Windows with different dates: none is chosen.
  assert.equal(anuncios({ results: [], windows: [{ from: '2026-10-01', to: '2026-10-14' }, { from: '2026-10-02', to: '2026-10-15' }] }).ventana, '');
});

test('widget anuncios: tabla accesible, tema del host, 360 px y sin red', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t, ANUNCIOS);
  for (const [tema, ancho] of [['light', 640], ['dark', 640], ['light', 420], ['dark', 360]]) {
    const { page, tabla, texto: crudo } = await abrir({ tema, ancho, datos: muro, espera: /Cendra Ladera/, nombre: 'base' });
    const texto = crudo.replaceAll('\u00a0', ' ');
    assert.equal(await tabla.locator('tbody tr').count(), 6);
    for (const visto of ['Anuncios · Norte Sintética', '1 oct 2026', '6 anuncios en esta página', '1235 €', '30,86 €',
                         'Bien', 'Malo', 'Vigilar', 'Sin datos', 'Sin lectura', '50 US$', 'Vídeo VO para … …', 'página siguiente'])
      assert.ok(texto.includes(visto), visto);
    // Figures never break into two lines, not even at 360 px.
    const partidas = await tabla.locator('tbody td[class*="text-right"] span').evaluateAll(nodos =>
      nodos.filter(e => e.getClientRects().length > 1 || e.getBoundingClientRect().height > 2 * parseFloat(getComputedStyle(e).lineHeight)).map(e => e.textContent));
    assert.deepEqual(partidas, [], `cifras partidas a ${ancho}px`);
    // The verdict always has its word, not only a colour.
    assert.deepEqual(await tabla.locator('tbody [data-slot="badge"]:visible').allInnerTexts(), ['Bien', 'Sin datos', 'Malo', 'Vigilar', 'Sin lectura']);
    await page.close();
  }
});

test('widget anuncios: un nombre de una sola palabra larga y cifras grandes no desbordan a 360 px', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t, ANUNCIOS);
  for (const tema of ['light', 'dark']) for (const [n, fuente] of FUENTES.entries()) {
    const { page, tabla, texto } = await abrir({ tema, ancho: 360, datos: muroLargo, espera: /Anuncio x+/, nombre: `largo-${n}`, fuente });
    for (const visto of ['123.456.789', '123.456', '99.999,99', '987.654.321', 'Sin datos', 'Sin lectura']) assert.ok(texto.includes(visto), visto);
    const salidas = await tabla.locator('td, td [data-slot="badge"]').evaluateAll(nodos => nodos.map(e => e.scrollWidth - e.clientWidth));
    assert.ok(Math.max(...salidas) <= 0, `contenido más ancho que su caja: ${salidas}`);
    // The four useful columns are still there, and the verdict, below the name.
    assert.deepEqual(await tabla.locator('tbody [data-slot="badge"]:visible').allInnerTexts(), ['Sin datos', 'Sin lectura']);
    await page.close();
  }
});

test('widget anuncios: una página vacía con cursor solo habla de esa página', { skip: sinNavegador }, async t => {
  const abrir = await abrirHost(t, ANUNCIOS);
  const { page, texto } = await abrir({ tema: 'dark', ancho: 360, datos: muroVacio, espera: /En esta página no hay anuncios/, nombre: 'vacia' });
  assert.ok(texto.includes('Hay más resultados'));
  assert.doesNotMatch(texto, /No hay anuncios en estos/);
  await page.close();
});

// Summary of a client's results: get_analysis_dealer_results, in its compact shape
// (plane_mcp/tools/_analysis_compact.py, kind="dealer"). It paints several tables: sales and one for each account.
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const PROYECTO = id(1);

// The compact shape of get_analysis_dealer_results (plane_mcp/tools/_analysis_compact.py, kind="dealer").
const compacto = {
  project_id: PROYECTO, project_name: 'Concesionario Sintético',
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
const grande = { project_id: PROYECTO, project_name: 'Concesionario Sintético', connector: { configured: true },
  current: { month: '2026-10', orders: { pedidos: 123456, source: 'crm-navegador-concesionario-sintetico', observed_at: '2026-10-14T10:00:00Z' },
    groups: [{ context: 0, totals: { account: { spend: '123456789.99', leads: 987654, cpl: '99999.99' } } }] },
  previous: { month: '2026-09', orders: { pedidos: 99999, source: 'manual', observed_at: '2026-09-30T10:00:00Z' },
    groups: [{ context: 0, totals: { account: { spend: '987654321.00', leads: 123456, cpl: '88888.88' } } }] },
  contexts: [{ account_id: id(100), currency: 'USD', data_origin: 'real' }] };
const sinNada = { project_id: PROYECTO, project_name: id(1), connector: { configured: false },
  current: { month: '2026-10', orders: null, groups: [] }, previous: { month: '2026-09', orders: null, groups: [] } };

test('resultados: pedidos, leads, gasto y CPL tal como llegan, sin sumar ni inventar ceros', () => {
  const d = plano(resultados(compacto));
  assert.equal(d.cliente, 'Concesionario Sintético');
  assert.deepEqual([d.actual.mes, d.anterior.mes, d.actual.corto], ['octubre de 2026', 'septiembre de 2026', 'oct 2026']);
  assert.equal(d.actual.pedidos.valor, '8');
  assert.match(d.actual.pedidos.fuente, /^manual · 14 oct 2026$/);
  assert.deepEqual(d.anterior.pedidos, { valor: '—', fuente: '' });  // no orders is not zero
  assert.equal(d.cuentas.length, 2);
  const [eur, usd] = d.cuentas;
  assert.deepEqual([eur.nombre, eur.moneda, eur.prueba, eur.nivel], ['Cuenta 1', 'EUR', false, 'cuenta']);
  assert.deepEqual(eur.filas.map(f => [f.etiqueta, f.actual, f.anterior]), [
    ['Leads', '41', '30'], ['Gasto', '1234,50 €', '900,00 €'], ['CPL', '30,11 €', '30,00 €']]);
  assert.deepEqual(eur.avisos, ['Cobertura incompleta en octubre de 2026.', 'Anuncios y campañas: conciliación incompleta en octubre de 2026.']);
  assert.deepEqual([usd.nombre, usd.prueba], ['Cuenta 2', true]);
  assert.deepEqual(usd.filas.map(f => [f.actual, f.anterior]), [['0', '—'], ['50,00 US$', '—'], ['—', '—']]);
  assert.equal(d.sinConector, false);
});

test('resultados: nunca un UUID ni un correo', () => {
  const raro = structuredClone(compacto);
  raro.project_name = `Cliente ana@example.test ${id(9)}`;
  raro.current.orders.source = `import_${id(5)}`;
  const texto = JSON.stringify(resultados(raro));
  assert.doesNotMatch(texto, /[0-9a-f]{8}-[0-9a-f]{4}|@example/);
  assert.equal(resultados(raro).cliente, 'Cliente … …');
  assert.equal(resultados(sinNada).cliente, '');
});

test('resultados: sin cuentas ni conector lo dice; fields solo pinta lo que llega', () => {
  const d = resultados(sinNada);
  assert.deepEqual([d.cuentas, d.sinConector], [[], true]);
  const solo = structuredClone(compacto);
  for (const g of [...solo.current.groups, ...solo.previous.groups]) for (const k of Object.keys(g.totals)) g.totals[k] = { spend: g.totals[k].spend };
  assert.deepEqual(resultados(solo).cuentas[0].filas.map(f => f.etiqueta), ['Gasto']);
});

test('resultados: detail=true trae los grupos nativos y también se pinta', () => {
  const nativo = { project_id: PROYECTO, project_name: 'Concesionario Sintético', current: { month: '2026-10',
    orders: { pedidos: 2, source: 'csv', observed_at: '2026-10-02T00:00:00Z' },
    metrics: { connector: { configured: true }, unqueried_accounts: [id(7)], groups: [{ account_id: id(100), currency: 'EUR', data_origin: 'real',
      definition: { timezone_name: 'Europe/Madrid' }, totals: { account: { spend: '5.00', leads: 1, cpl: '5.00', delivery_coverage: { status: 'complete' } } },
      coverage: { account: { requested_days: 31, queried_days: 31, failed_days: 0, partial_days: 0, retained_rows: 0 } } }] } },
    previous: { month: '2026-09', orders: null, metrics: { groups: [] } } };
  const d = plano(resultados(nativo));
  assert.deepEqual(d.cuentas[0].filas.map(f => f.actual), ['1', '5,00 €', '5,00 €']);
  assert.deepEqual(d.cuentas[0].avisos, []);
  assert.equal(d.sinConsultar, 1);
});

test('resultados: entradas raras no rompen el resumen', () => {
  for (const raro of [undefined, null, 'x', { current: 'x', previous: [] }, { current: { groups: [null, 3, { totals: 'x' }] } },
    { current: { month: '2026-13', orders: { pedidos: -1 } } }]) {
    const d = resultados(raro);
    assert.equal(typeof d.actual.mes, 'string');
    assert.ok(Array.isArray(d.cuentas));
  }
  assert.equal(resultados({ current: { orders: { pedidos: -1 } } }).actual.pedidos.valor, '—');
  const muchas = { current: { groups: Array.from({ length: 30 }, (_, i) => ({ context: i, totals: { account: { leads: 1 } } })) },
    contexts: Array.from({ length: 30 }, (_, i) => ({ account_id: id(i) })) };
  assert.equal(resultados(muchas).cuentas.length, 10);
});

test('resultados: resumen accesible, tema del host, 360 px y sin red', { skip: sinNavegador }, async t => {
  const { chromium } = await import(navegador);
  const widget = (await readFile(join(dirname(construido), 'resultados.html'), 'utf8')).replaceAll('__OIKSYS_MARCA__', 'Marca sintética');
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const caso = {};
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.end(host(widget, caso.tema, caso.datos));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(done => { server.close(done); server.closeAllConnections(); }));
  const origen = `http://127.0.0.1:${server.address().port}/`;

  for (const [nombre, datos, tema, ancho] of [['base', compacto, 'light', 640], ['base', compacto, 'dark', 640], ['base', compacto, 'dark', 360],
                                              ['grande', grande, 'light', 360], ['grande', grande, 'dark', 360], ['vacio', sinNada, 'light', 360]]) {
    Object.assign(caso, { tema, datos });
    const page = await browser.newPage({ viewport: { width: ancho, height: 900 } });
    const peticiones = [], avisos = [];
    page.on('request', r => { if (r.url() !== origen) peticiones.push(r.url()); });
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) avisos.push(m.text()); });
    await page.goto(origen);
    const app = page.frameLocator('#app');
    await app.getByRole('heading', { name: 'Ventas' }).waitFor();
    const texto = plano(await app.locator('body').innerText());
    assert.doesNotMatch(texto, /[0-9a-f]{8}-[0-9a-f]{4}|@example|__OIKSYS/);
    assert.ok(texto.includes('Marca sintética'));
    assert.equal(await app.locator('html').getAttribute('data-theme'), tema);
    const ventas = app.getByRole('table', { name: /Pedidos del mes/ });
    assert.deepEqual(await ventas.getByRole('columnheader').allInnerTexts(), ['Concepto', 'Oct 2026', 'Sept 2026']);
    assert.equal(await ventas.getByRole('rowheader').innerText(), 'Pedidos');
    if (nombre === 'base') {
      for (const visto of ['Concesionario Sintético', '1234,50 €', 'manual · 14 oct 2026', 'Meta · Cuenta 2 · USD', 'Datos de prueba',
                           'Cobertura incompleta en octubre de 2026.', 'Totales a nivel de cuenta.'])
        assert.ok(texto.includes(visto), visto);
      const cuenta = app.getByRole('table', { name: /Meta · Cuenta 1 · EUR/ });
      assert.deepEqual(await cuenta.getByRole('rowheader').allInnerTexts(), ['Leads', 'Gasto', 'CPL']);
    } else if (nombre === 'grande') {
      for (const visto of ['123.456.789,99 US$', '987.654.321,00 US$', '99.999,99 US$', '987.654']) assert.ok(texto.includes(visto), visto);
    } else {
      assert.ok(texto.includes('La conexión con Meta no está configurada'));
    }
    const desborde = Math.max(...await app.locator('html, [data-slot="table-container"], td, th').evaluateAll(nodos => nodos.map(e => e.scrollWidth - e.clientWidth)));
    assert.ok(desborde <= 0, `desborde horizontal de ${desborde}px a ${ancho}px`);
    const registro = await page.evaluate(() => window.registro);
    assert.deepEqual(registro.slice(0, 2), ['ui/initialize', 'ui/notifications/initialized']);
    assert.ok(registro.includes('ui/notifications/size-changed'));
    assert.ok(!registro.some(m => m === 'tools/call' || m === 'resources/read'), registro.join());
    assert.deepEqual(peticiones, []);
    assert.deepEqual(avisos, []);
    if (process.env.WIDGET_SHOTS) await page.screenshot({ path: join(process.env.WIDGET_SHOTS, `resultados-${nombre}-${tema}-${ancho}.png`), fullPage: true });
    await page.close();
  }
});
