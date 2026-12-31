// Uses «Lo que le dejas» of Mi perfil as Bea would: what the button of a group gives, what it leaves out, its undoing, and that all of it fits. Runs in the container of the pictures.
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const dir = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true });
let bien = 0; const mal = [];
const es = (que, a, c) => { JSON.stringify(a) === JSON.stringify(c) ? bien++ : mal.push(`${que}: ${JSON.stringify(a)}, y no ${JSON.stringify(c)}`); };
// five at a time: the machine is shared
let libre = 5; const turno = [];
const flow = async (...a) => { if (libre) libre--; else await new Promise(r => turno.push(r)); try { await una(...a); } finally { turno.length ? turno.shift()() : libre++; } };
const una = async (name, url, steps, w = 1440, ht = 900, mode = 'light') => {
  const c = await b.newContext({ viewport: { width: w, height: ht }, colorScheme: mode, locale: 'es-ES' }), p = await c.newPage();
  p.setDefaultTimeout(12000); p.on('pageerror', e => mal.push(name + ': ERROR ' + e.message));
  const G = {
    ve: s => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.checkVisibility() && e.getClientRects().length).map(e => e.innerText.replace(/\s+/g, ' ').trim()), s),
    dado: g => p.evaluate(g => [...document.querySelectorAll(`#${g} .sw`)].filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.deja), g),
    no: g => p.evaluate(g => [...document.querySelectorAll(`#${g} .sw`)].filter(x => x.getAttribute('aria-pressed') !== 'true').map(x => x.dataset.deja), g),
    abre: g => p.click(`#${g} summary`), todo: g => p.click(`#${g} [data-todo]`), pausa: (ms = 700) => p.waitForTimeout(ms), undo: () => p.locator('.toast button').first().click(),
  };
  try { await p.goto(dir + url); await p.waitForTimeout(150); await steps(p, G, (q, a, c) => es(name + ', ' + q, a, c)); } catch (e) { mal.push(name + ': ' + e.message.split('\n')[0]); }
  await c.close();
};
const CORREO = 'Leer en tu correo lo que te ha escrito alguien en los últimos 90 días', PIDE = 'Para contestar, también tiene que poder leer tu correo.';
try {
  await Promise.all([
    flow('sin agente', 'perfil.html#sin-agente', async (p, G, y) => {
      y('tres para elegir', await G.ve('.cual h3'), ['Claude', 'ChatGPT', 'El terminal']); y('nada más todavía', await G.ve('.pasos'), []); y('sin lo que le dejas', await p.locator('.deja').isVisible(), false);
      await p.click('[data-prog=claude] .btn'); y('Claude: tres gestos', await G.ve('.pasos ol b'), ['Doble clic en el archivo', 'Pulsa «Instalar»', 'Di que sí en el navegador']); y('señalada', await G.ve('.cual .es h3'), ['Claude']); y('el foco va a los pasos', await p.evaluate(() => document.activeElement.className), 'pasos'); y('los pasos, a la vista', await p.evaluate(() => { const r = document.querySelector('.pasos ol').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), true);
      await p.click('[data-prog=terminal] .btn'); y('el terminal: su línea', (await G.ve('.lineas code'))[0].slice(0, 14), 'claude mcp add'); await p.click('[data-linea=codex]'); y('o la de Codex', (await G.ve('.lineas code'))[0].slice(0, 13), 'codex mcp add'); y('dos gestos', (await G.ve('.pasos ol li')).length, 2);
      await p.click('[data-prog=chatgpt] .btn'); y('ChatGPT abre su guía', [await G.ve('.pasos'), await G.ve('.toast span')], [[], ['Aquí se abre la guía de ChatGPT, con la dirección para copiar.']]);
      await p.click('[data-prog=claude] h3'); y('la tarjeta entera vale', await G.ve('.cual .es h3'), ['Claude']); await p.click('[data-mira]'); await p.waitForFunction(() => document.body.classList.contains('recien')); y('conectado, se elige qué puede', await G.ve('.con h2'), ['¿Qué le dejas a tu agente?']); }),
    flow('sin agente, en el móvil', 'perfil.html#sin-agente', async (p, G, y) => { y('se dice dónde', await G.ve('.alli'), ['Se conecta desde el ordenador donde lo usas. Abre allí esta página.']); y('sin botones', await G.ve('.cual .btn'), []); y('las tres', (await G.ve('.cual h3')).length, 3); }, 390, 844),
    flow('al cortarlo', 'perfil.html#cortar', async (p, G, y) => { await p.click('[data-si]'); y('se elige otra vez', await G.ve('.agente h2'), ['¿Qué programa usas?']); }),
    ...[[390, 844], [820, 1180], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1409]].flatMap(([w, h], i) => ['sin-agente', 'sin-agente-claude', 'sin-agente-terminal'].map(s => flow(`${s} a ${w}`, 'perfil.html#' + s, async (p, G, y) => {
      y('nada se sale', await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('.sin *')].filter(e => e.checkVisibility() && !e.closest('svg')).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.matches('.sig, .fc, .fc *, .ag, .ag *, .ven, .ven *'); }).slice(0, 3).map(e => e.tagName + '.' + e.className)]), [true]);
      if (w >= 1280) y('los tres programas, sin bajar', await p.evaluate(() => document.querySelector('.cual').getBoundingClientRect().bottom <= innerHeight), true); }, w, h, i % 2 ? 'dark' : 'light'))),
    flow('un día cualquiera', 'perfil.html', async (p, G, y) => {
      y('cerrados', await p.evaluate(() => [...document.querySelectorAll('.gr')].map(g => g.open)), [false, false]);
      y('dicen cuántos', await G.ve('.gr summary'), ['Leer 3 de 6 Inicio, Citas y Plane', 'Preparar cambios 3 de 10 Citas y Plane']);
      await G.abre('leer'); y('el botón', await G.ve('#leer [data-todo]'), ['Permitir los 2 que faltan']);
      const antes = await G.dado('leer'), faltan = await G.no('leer'); y('faltan escritos debajo', faltan.length, 3); y('el correo, el último', faltan.at(-1), CORREO);
      await G.todo('leer'); await G.pausa(100); y('da los dos, y no el correo', await G.no('leer'), [CORREO]); y('cuenta', await G.ve('#leer .cu'), ['5 de 6']); y('sin botón', await G.ve('#leer [data-todo]'), []);
      y('avisa', await G.ve('.toast span'), ['Tu agente ya puede 2 cosas más.']); y('el foco no se pierde', await p.evaluate(() => document.activeElement.tagName + ' ' + document.activeElement.closest('.gr')?.id), 'SUMMARY leer');
      await G.undo(); await G.pausa(100); y('deshacer lo deja como estaba', await G.dado('leer'), antes); y('vuelve el botón', await G.ve('#leer [data-todo]'), ['Permitir los 2 que faltan']);
      await G.pausa(); await G.abre('preparar'); await G.todo('preparar'); await G.pausa(100); y('los siete', await G.ve('#preparar .cu'), ['10 de 10']); y('contestar pide leer', (await G.ve('#preparar small')).filter(Boolean), [PIDE]);
      await p.click('[data-aparte]'); await G.pausa(100); y('con el correo, ya no lo pide', (await G.ve('#preparar small')).filter(Boolean), []); y('cuenta el correo', await G.ve('#leer .cu'), ['4 de 6']);
      await p.locator('#preparar .sw').nth(3).click(); await G.pausa(100); y('quitar uno', await G.ve('#preparar .cu, #preparar [data-todo]'), ['9 de 10', 'Permitir el que falta']); y('lo dice', await G.ve('.toast span'), ['Tu agente ya no puede: preparar tareas tuyas para darlas por terminadas.']); }),
    flow('recién conectado', 'perfil.html#recien', async (p, G, y) => {
      y('abiertos', await p.evaluate(() => [...document.querySelectorAll('.gr')].map(g => g.open)), [true, true]); y('cuentan', await G.ve('.gr .cu'), ['Nada todavía', 'Nada todavía']);
      y('dos botones', await G.ve('[data-todo]'), ['Permitir los 5 que faltan', 'Permitir los 10 que faltan']); y('sin lo que ha hecho', await G.ve('.hoy, .todo'), []);
      await G.todo('leer'); await G.pausa(); await G.todo('preparar'); await G.pausa(100); y('dos veces, y está', await G.ve('.gr .cu'), ['5 de 6', '10 de 10']); y('solo queda el correo', [...await G.no('leer'), ...await G.no('preparar')], [CORREO]); }),
    flow('Plane parado', 'perfil.html#plane-parado', async (p, G, y) => {
      await G.abre('leer'); await G.abre('preparar'); y('no cuenta lo de Plane', await G.ve('[data-todo]'), ['Permitir los 2 que faltan', 'Permitir los 4 que faltan']); y('lo dice una vez en cada grupo', (await G.ve('.pa')).length, 2);
      const plane = () => p.evaluate(() => [...document.querySelectorAll('[data-de=plane]')].map(x => x.getAttribute('aria-pressed'))), antes = await plane();
      await G.todo('preparar'); await G.pausa(100); y('no toca lo de Plane', await plane(), antes); y('cuenta', await G.ve('#preparar .cu'), ['7 de 10']);
      await G.pausa(); await p.locator('#preparar [data-de=plane]').first().click(); await G.pausa(100); y('se puede elegir para luego', await G.ve('.toast span'), ['Guardado: podrá en cuanto la empresa active Plane.']); y('y se guarda', await G.ve('#preparar .cu'), ['8 de 10']); }),
    flow('uno no se guarda', 'perfil.html#uno-no', async (p, G, y) => {
      await G.pausa(100); y('dice cuál, bajo el botón', await G.ve('.queda'), ['No se ha podido permitir «Preparar un mensaje tuyo en un canal». Lo demás, sí.']); y('los demás, dados', await G.ve('#preparar .cu, #preparar [data-todo]'), ['9 de 10', 'Permitir el que falta']); y('avisa', await G.ve('.toast span'), ['Tu agente ya puede 6 cosas más.']);
      await G.pausa(); await G.todo('preparar'); await G.pausa(100); y('a la segunda', await G.ve('#preparar .cu, .queda'), ['10 de 10']); }),
    flow('solo con el teclado', 'perfil.html', async (p, G, y) => {
      await p.focus('#leer summary'); await p.keyboard.press('Enter'); await p.keyboard.press('Tab'); y('del título al botón', await p.evaluate(() => document.activeElement.textContent), 'Permitir los 2 que faltan'); await p.keyboard.press('Enter'); await G.pausa(100); y('lo da', await G.ve('#leer .cu'), ['5 de 6']);
      await p.keyboard.press('Tab'); y('y sigue por la primera línea', await p.evaluate(() => document.activeElement.dataset.deja?.slice(0, 20)), 'Leer lo que te esper'); await G.pausa(); await p.keyboard.press('Space'); await G.pausa(100); y('una se quita con el espacio', await G.ve('#leer .cu'), ['4 de 6']); }),
    flow('la segunda página', 'perfil.html', async (p, G, y) => {
      await p.click('.p2v a'); await p.waitForFunction(() => document.querySelector('.dos-p')); y('encendida', await G.ve('.p2 [aria-current]'), ['Qué puedes ver y por qué']); y('lo de antes, fuera', await G.ve('.agente, .deja, .know .sc'), []);
      y('cada programa, con su porqué', (await G.ve('.p2a i')).filter(Boolean).length, 6); y('los clientes, por su nombre', (await G.ve('.p2l b')).length, 31); y('quién soy, sigue', await G.ve('.id h1'), ['Bea Soto']);
      await p.click('.p2 .y-tabs a >> nth=0'); await p.waitForFunction(() => !document.querySelector('.dos-p')); y('y se vuelve', (await G.ve('.agente h2')).length, 1); }),
    ...[[360, 800], [390, 844], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1409]].map(([w, h], i) => flow('la segunda, a ' + w, 'perfil.html#permisos', async (p, G, y) => {
      y('nada se sale', await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('.p2 *')].filter(e => e.checkVisibility() && !e.closest('svg') && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.tagName + '.' + e.className)]), [true]);
      y('ningún nombre cortado', await p.evaluate(() => [...document.querySelectorAll('.p2 b, .p2 small, .p2 i')].filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => e.innerText.slice(0, 24))), []); }, w, h, i % 2 ? 'dark' : 'light')),
    flow('en su ventana, sin bajar', 'perfil.html', async (p, G, y) => {
      for (const u of ['', '#recien', '#uno-no', '#cortar']) { await p.goto('about:blank'); await p.goto(dir + 'perfil.html' + u); await G.pausa(150);
        y('abiertos ' + u, await p.evaluate(() => [...document.querySelectorAll('.gr')].map(g => g.open)), [true, true]);
        y('cabe ' + u, await p.evaluate(() => ['.cen', '.know .sc'].map(s => { const e = document.querySelector(s); return Math.max(0, e.scrollHeight - e.clientHeight); })), [0, 0]); } }, 3440, 1409, 'dark'),
    ...[[360, 800], [390, 844], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1409]].map(([w, h], i) => flow('a ' + w, 'perfil.html', async (p, G, y) => {
      for (const u of ['', '#recien', '#plane-parado', '#cortar', '#uno-no']) { await p.goto('about:blank'); await p.goto(dir + 'perfil.html' + u); await p.evaluate(() => document.querySelectorAll('.gr').forEach(g => g.open = true)); await G.pausa(260);
        y('nada se sale ' + u, await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('.mio *')].filter(e => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.tagName + '.' + (e.className.baseVal ?? e.className))]), [true]);
        y('se puede tocar ' + u, await p.evaluate(() => [...document.querySelectorAll('.deja button, .deja summary')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 44).map(e => e.innerText.slice(0, 30))), []);
        y('nada se corta ni se pisa ' + u, await p.evaluate(() => { const l = [...document.querySelectorAll('.deja .sw, .deja summary, .deja .cab, .deja .pa, .deja>header, .corta')].filter(e => e.checkVisibility()).map(e => [e, e.getBoundingClientRect()]), r = []; for (let i = 0; i < l.length; i++) { if (l[i][0].scrollWidth > l[i][0].clientWidth + 1) r.push('corta ' + l[i][0].innerText.slice(0, 20)); for (let j = i + 1; j < l.length; j++) { const a = l[i][1], b = l[j][1]; if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) r.push(l[i][0].innerText.slice(0, 20) + ' × ' + l[j][0].innerText.slice(0, 20)); } } return r.slice(0, 3); }), []); } }, w, h, i % 2 ? 'dark' : 'light')),
  ]);
} finally { await b.close(); }
console.log(`${bien} bien, ${mal.length} mal`); mal.forEach(x => console.log('  ' + x));
