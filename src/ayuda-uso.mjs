// Uses Ayuda as Bea would: looks for an answer, opens it, closes it, reads what she was answered and tells a problem. Runs in the container of the pictures.
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const dir = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true });
let bien = 0; const mal = [];
let libre = 5; const turno = [];
const flow = async (...a) => { if (libre) libre--; else await new Promise(r => turno.push(r)); try { await una(...a); } finally { turno.length ? turno.shift()() : libre++; } };
const una = async (name, url, steps, w = 1440, ht = 900, mode = 'light') => {
  const c = await b.newContext({ viewport: { width: w, height: ht }, colorScheme: mode, locale: 'es-ES', reducedMotion: 'reduce' }), p = await c.newPage();
  p.setDefaultTimeout(8000); p.on('pageerror', e => mal.push(name + ': ERROR ' + e.message));
  const ve = s => p.evaluate(s => [...document.querySelectorAll(s)].filter(e => e.checkVisibility() && e.getClientRects().length).map(e => e.innerText.replace(/\s+/g, ' ').trim()), s);
  const y = (q, a, w) => { JSON.stringify(a) === JSON.stringify(w) ? bien++ : mal.push(`${name}, ${q}: ${JSON.stringify(a)}, y no ${JSON.stringify(w)}`); };
  try { await p.goto(dir + url); await p.waitForTimeout(200); await steps(p, ve, y); } catch (e) { mal.push(name + ': ' + e.message.split('\n')[0]); }
  await c.close();
};
const W = [[360, 800], [390, 844], [1024, 768], [1280, 720], [1440, 900], [1920, 1080], [2560, 1440], [3440, 1409]];
try {
  await Promise.all([
    flow('buscar y abrir', 'ayuda.html', async (p, ve, y) => {
      y('tres grupos', await ve('.y-gs .h2'), ['Lo primero', 'Tu trabajo', 'Tu cuenta']); y('nada abierto', await ve('.y-abre'), []);
      await p.fill('.y-lista .ask1 input', 'IPHONE'); y('una', await ve('.y-lista [data-v=guias] .y-g b'), ['Instalarlo en un iPhone']); await p.click('.y-lista [data-v=guias] .y-g:visible'); y('al lado', await ve('.y-abre h2'), ['Instalarlo en un iPhone']); y('sus pasos', (await ve('.y-abre li')).length, 4);
      y('señalada', await ve('.y-g[aria-current] b'), ['Instalarlo en un iPhone']); await p.keyboard.press('Escape'); await p.waitForTimeout(80); y('Esc la cierra', await ve('.y-abre'), []); y('y el foco vuelve a ella', await p.evaluate(() => document.activeElement.dataset.id), 'iphone'); y('la búsqueda sigue', await p.inputValue('.y-lista .ask1 input'), 'IPHONE'); }),
    flow('otra vez, y se cierra', 'ayuda.html#aprobar', async (p, ve, y) => { y('abierta', (await ve('.y-abre h2')).length, 1); await p.click('.y-g[aria-current]'); await p.waitForTimeout(80); y('cerrada', await ve('.y-abre'), []); }),
    flow('la campana y el cuadrado', 'ayuda.html#sitios', async (p, ve, y) => { y('seis líneas', (await ve('.y-abre li')).length, 6); y('tres con su dibujo', await p.locator('.y-abre .y-m svg.cam, .y-abre .y-m .ag, .y-abre .y-m>.fc').count(), 3); y('y todos se ven', await p.evaluate(() => [...document.querySelectorAll('.y-m>*')].every(e => e.getBoundingClientRect().width > 15)), true); }),
    flow('no está', 'ayuda.html#nada', async (p, ve, y) => { y('lo dice', await ve('.y-nada h2'), ['Nada con esas palabras']); await p.click('.y-nada [data-contar]'); y('y lo que buscaba ya está escrito', await p.inputValue('[name=t]'), 'plotter'); }),
    flow('contarlo', 'ayuda.html', async (p, ve, y) => {
      await p.click('.y-pie [data-contar]'); y('a quién le llega', await ve('.y-cuenta header p'), ['Le llega a Marta. No sale de OikSys.']); await p.click('.y-cuenta .btn.p'); y('vacío, lo pide', await ve('.y-mal'), ['Di qué ha pasado, con una frase.']); y('y el foco, ahí', await p.evaluate(() => document.activeElement.name), 't');
      await p.keyboard.type('No me deja guardar'); await p.keyboard.press('Enter'); await p.waitForTimeout(80); y('enviado', [await p.locator('.y-cuenta').isVisible(), await ve('.toast span')], [false, ['Contado. Cuando te contesten, lo verás aquí y en Inicio.']]); }),
    flow('lo que le contestaron', 'ayuda.html#problemas', async (p, ve, y) => { y('tres grupos', await ve('.y-gs .h2'), ['Te han contestado', 'Sin contestar todavía', 'Resueltos']); await p.click('.y-g[data-id=video]'); y('lo de Marta, lo último', (await ve('.y-dicho li')).at(-1), 'Marta Ayer, 17:05 Pesaba más de lo que dejamos subir. Ya caben vídeos de hasta 100 MB: prueba otra vez.'); y('y se cierra', await ve('.y-abre .btn'), ['Está resuelto', 'Sigue pasando']); }),
    flow('en el móvil', 'ayuda.html', async (p, ve, y) => { await p.click('.y-g[data-id=iphone]'); await p.waitForTimeout(120); y('ocupa la página', await ve('.y-lista, .id h1'), []); y('empieza arriba', await p.evaluate(() => scrollY), 0); await p.click('.y-atras'); await p.waitForTimeout(120); y('y vuelve', (await ve('.y-g')).length > 10, true); }, 390, 844),
    ...W.flatMap(([w, h], i) => ['', '#sitios', '#aprobar', '#video', '#administra', '#contar'].map(u => flow(`${u || 'guías'} a ${w}`, 'ayuda.html' + u, async (p, ve, y) => {
      y('nada se sale', await p.evaluate(() => [document.documentElement.scrollWidth <= innerWidth, ...[...document.querySelectorAll('.ayu *, dialog[open] *')].filter(e => e.checkVisibility() && !e.closest('svg') && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => e.tagName + '.' + e.className)]), [true]);
      y('se puede tocar', await p.evaluate(() => [...document.querySelectorAll('.y-g, .y-abre .btn, .y-pie .btn, .y-cuenta .btn, .y-tabs a')].filter(e => e.checkVisibility() && e.getBoundingClientRect().height < 40).map(e => e.innerText.slice(0, 24))), []); }, w, h, i % 2 ? 'dark' : 'light'))),
  ]);
} finally { await b.close(); }
console.log(`${bien} bien, ${mal.length} mal`); mal.forEach(x => console.log('  ' + x));
