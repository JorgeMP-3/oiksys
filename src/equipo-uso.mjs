// Uses «También lo ven» of the page of a client: what was accepted does not move, a face opens the list at that person, and all of it fits. Runs in the container of the pictures.
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const dir = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true });
let bien = 0; const mal = [];
const es = (que, a, c) => { JSON.stringify(a) === JSON.stringify(c) ? bien++ : mal.push(`${que}: ${JSON.stringify(a)}, y no ${JSON.stringify(c)}`); };
// five at a time: the machine is shared
const cola = [], flow = (...a) => { cola.push(a); };
const una = async (name, steps, w = 1440, ht = 900, mode = 'light') => {
  const c = await b.newContext({ viewport: { width: w, height: ht }, colorScheme: mode, locale: 'es-ES' }), p = await c.newPage();
  p.setDefaultTimeout(12000); p.on('pageerror', e => mal.push(name + ': ERROR ' + e.message));
  const G = {
    ir: async u => { await p.goto('about:blank'); await p.goto(dir + u); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(120); },
    ve: s => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.checkVisibility() && e.getClientRects().length).map(e => e.innerText.replace(/\s+/g, ' ').trim()), s),
    abierta: () => p.evaluate(() => document.querySelector('#equipo').matches(':popover-open')), foco: () => p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.innerText.replace(/\s+/g, ' ').trim()),
    // where each thing of the accepted page is
    sitio: () => p.evaluate(() => [...document.querySelectorAll('.cli *')].filter(e => !e.closest('.eq, svg, .carp, .ask1, .busca > .btn') && !e.matches('.alto, .busca, .id > span') && e.checkVisibility()).map(e => { const r = e.getBoundingClientRect(); return [e.tagName + (e.closest('.id') ? ' id' : '') + ' ' + (e.innerText ?? '').trim().slice(0, 24), Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })),
  };
  try { await steps(p, G, (q, a, c) => es(name + ', ' + q, a, c)); } catch (e) { mal.push(name + ': ' + e.message.split('\n')[0]); }
  await c.close();
};
const E = ['uno', 'tres', 'nueve', 'solo'];
try {
  [
    ...[[3440, 1409], [2560, 1440], [1920, 1080], [1440, 900], [1366, 768], [1280, 720]].map(([w, h], i) => flow('a ' + w, async (p, G, y) => {
      await G.ir('cliente.html'); const antes = await G.sitio();
      for (const u of E) { await G.ir('cliente-equipo.html#' + u); const r = await G.sitio(), malo = r.map((x, n) => [x, antes[n]]).filter(([a, c]) => JSON.stringify(a.slice(1)) !== JSON.stringify(c?.slice(1))); y(`${u}: lo aceptado no se mueve`, [r.length, malo.slice(0, 2)], [antes.length, []]);
        y(`${u}: no pisa a nadie`, await p.evaluate(() => { const e = document.querySelector('.eq').getBoundingClientRect(), a = document.querySelector('.per.two').getBoundingClientRect(), c = document.querySelector('.when a').getBoundingClientRect(); return e.top >= a.bottom && e.bottom <= c.top && e.left >= a.left - 1; }), true); } }, w, h, i % 2 ? 'dark' : 'light')),
    flow('su carpeta y preguntar', async (p, G, y) => {
      await G.ir('cliente-equipo.html#tres'); const t = () => p.evaluate(() => document.querySelector('.toast:not([hidden]) span')?.textContent ?? '');
      await p.click('.carp'); y('la carpeta', await t(), 'Aquí se abre su carpeta, en el Drive de la agencia.');
      await p.fill('.busca input', 'horno'); await p.click('[data-pregunta]'); y('pregunta con lo escrito', (await t()).includes('«horno»'), true); }, 1440, 900),
    flow('en el móvil', async (p, G, y) => {
      await G.ir('cliente.html'); const antes = await G.sitio();
      for (const u of E) { await G.ir('cliente-equipo.html#' + u); const r = await G.sitio(), baja = [...new Set(r.map((x, n) => x[2] - antes[n][2]))].sort((a, c) => a - c).filter((x, n, l) => !n || x - l[n - 1] > 1), alto = r.filter((x, n) => x[4] !== antes[n][4]).map(x => x[0].split(' ')[0]); y(`${u}: lo de arriba no se mueve, y lo de debajo baja lo mismo`, [baja[0], baja.length, new Set(alto).size <= 2], [0, 2, true]); console.log(`  móvil, ${u}: lo de debajo baja ${baja.at(-1)} px`); } }, 390, 844),
    flow('una cara', async (p, G, y) => {
      await G.ir('cliente-equipo.html#nueve'); y('las nueve, con su nombre', await G.ve('.eq-g button>span:last-child'), ['Nora', 'Luis', 'Marta', 'Iris', 'Dani', 'Alba', 'Óscar', 'Sara', 'Tomás']);
      await p.click('[data-de=dani]'); y('abre', await G.abierta(), true); y('señala a Dani', await G.ve('#equipo .es b'), ['Dani Cruz']); y('el foco va a su fila', await G.foco(), 'Dani Cruz Contestó a Luis el 12 dic'); y('están todos', (await G.ve('#equipo li')).length, 9);
      y('ni dirección ni teléfono de nadie', await p.evaluate(() => [document.querySelectorAll('#equipo a, #equipo button').length, /@|\d{3} \d{3}/.test(document.querySelector('#equipo').innerText)]), [0, false]);
      await p.keyboard.press('Escape'); y('Esc la cierra', await G.abierta(), false); await p.click('[data-de=alba]'); y('quien no ha hecho nada, solo su nombre', await G.ve('#equipo .es'), ['Alba Nieto']); await p.mouse.click(2600, 1200); y('fuera, se cierra', await G.abierta(), false); }, 3440, 1409, 'dark'),
    flow('la línea', async (p, G, y) => {
      await G.ir('cliente-equipo.html#nueve'); y('dice dos y cuántos más', await G.ve('.eq-l'), ['También lo ven Nora, Luis y 7 más']); await p.click('.eq-l'); y('abre sin señalar', [await G.abierta(), await G.ve('#equipo .es')], [true, []]); y('empieza por quien estuvo el último', (await G.ve('#equipo .q'))[0], 'Nora Vidal Subió «Cartel de Reyes» hoy');
      await G.ir('cliente-equipo.html#tres'); y('tres, por su nombre', await G.ve('.eq-l b'), ['Nora, Luis y Marta']); await G.ir('cliente-equipo.html#uno'); y('una, con su apellido', await G.ve('.eq-l'), ['También lo ve Nora Vidal']); await G.ir('cliente-equipo.html#solo'); y('nadie más', await G.ve('.eq'), ['Solo lo ves tú Marta puede dárselo a alguien más.']); }),
    flow('solo con el teclado', async (p, G, y) => {
      await G.ir('cliente-equipo.html#tres'); await p.focus('.id .tel >> nth=1'); await p.keyboard.press('Tab'); y('tras el último contacto', await G.foco(), 'Nora'); await p.keyboard.press('Tab'); await p.keyboard.press('Enter'); y('Intro abre en Luis', await G.foco(), 'Luis Pardo Te ha preguntado hoy');
      await p.keyboard.press('Escape'); y('al cerrar se vuelve a su cara', await G.foco(), 'Luis'); }, 3440, 1409),
    ...[[360, 800], [390, 844], [820, 1180], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [3440, 1409]].map(([w, h], i) => flow('cabe a ' + w, async (p, G, y) => {
      for (const u of [...E, 'uno.nora', 'tres.luis', 'nueve.tomas']) { await G.ir('cliente-equipo.html#' + u);
        y(`${u}: nada se sale`, await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('.eq *, #equipo, #equipo *')].filter(e => e.checkVisibility() && !e.closest('svg')).filter(e => { const r = e.getBoundingClientRect(); return r.right > innerWidth + 1 || r.left < -1 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.matches('.fc, .fc *'); }).slice(0, 3).map(e => e.tagName + '.' + e.className)]), [true]);
        if (!u.includes('.')) continue;
        y(`${u}: la lista, entera en la ventana, con esa persona a la vista`, await p.evaluate(() => { const h = document.querySelector('#equipo').getBoundingClientRect(), l = document.querySelector('#equipo .es').getBoundingClientRect(); return h.top >= 0 && h.bottom <= innerHeight + 1 && l.top >= h.top - 1 && l.bottom <= h.bottom + 1; }), true);
        y(`${u}: las caras y la línea se pueden tocar`, await p.evaluate(() => [...document.querySelectorAll('.eq button')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < (innerHeight <= 830 && innerWidth >= 1000 ? 31 : 35.5)).length), 0); } }, w, h, i % 2 ? 'dark' : 'light')),
  ];
  await Promise.all([1, 2, 3, 4, 5].map(async () => { for (let a; (a = cola.shift());) await una(...a); }));
} finally { await b.close(); }
console.log(`${bien} bien, ${mal.length} mal`); mal.forEach(x => console.log('  ' + x));
