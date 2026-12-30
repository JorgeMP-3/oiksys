// Uses juntas.html as its reader does: every link opens, the arrows move, a picture leads to its page and back.
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const U = `file://${process.cwd()}/d/`, b = await chromium.launch({ headless: true }); let mal = 0; const di = (ok, t) => { if (!ok) mal++; console.log(ok ? 'bien' : 'MAL ', t); };
try {
  const c = await b.newContext({ viewport: { width: 3440, height: 1409 }, colorScheme: 'dark' }), p = await c.newPage(); p.on('pageerror', e => di(false, 'error ' + e.message));
  await p.goto(U + 'juntas.html');
  const L = await p.evaluate(() => ({ dentro: [...document.querySelectorAll('a[href^="#"]')].filter(a => !document.getElementById(a.getAttribute('href').slice(1))).map(a => a.getAttribute('href')), fuera: [...new Set([...document.querySelectorAll('a:not([href^="#"])')].map(a => a.getAttribute('href')))], fotos: document.images.length }));
  di(!L.dentro.length, 'cada foto pequeña lleva a su pareja ' + L.dentro.join(' '));
  const fallan = [], cola = [...L.fuera], uno = async () => { for (let h; (h = cola.shift());) { const q = await c.newPage(); let err = ''; q.on('pageerror', e => err += e.message); try { await q.goto(U + h, { waitUntil: 'domcontentloaded' }); await q.waitForTimeout(120); } catch (e) { err = e.message.split('\n')[0]; } if (err) fallan.push(h + ': ' + err); await q.close(); } };
  await Promise.all([uno(), uno(), uno(), uno()]);
  di(!fallan.length, `${L.fuera.length} enlaces abren ${fallan.join(' | ')}`);
  await p.evaluate(async () => { document.querySelectorAll('img').forEach(i => i.loading = 'eager'); await Promise.all([...document.images].map(i => i.complete || new Promise(r => { i.onload = i.onerror = r; }))); });
  const rotas = await p.evaluate(() => [...document.images].filter(i => !i.naturalWidth).map(i => i.getAttribute('src'))); di(!rotas.length, `${L.fotos} fotos se ven ${rotas.join(' ')}`);
  const donde = () => p.evaluate(() => { const y = scrollY + 60; return [...document.querySelectorAll('.par')].findLastIndex(s => s.offsetTop <= y); });
  const n = await p.evaluate(() => document.querySelectorAll('.par').length);
  await p.evaluate(() => scrollTo(0, 0)); const v = []; for (let i = 0; i <= n; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(30); v.push(await donde()); } di(v.join() === [...Array(n).keys(), n - 1].join(), 'flecha derecha: ' + v.join(' '));
  await p.keyboard.press('ArrowLeft'); di(await donde() === n - 2, 'flecha izquierda: ' + await donde());
  const adm = await p.evaluate(() => [...document.querySelectorAll('.par')].findIndex(s => s.id === 'administracion'));
  await p.goto(U + 'juntas.html'); await p.click('a[href="#administracion"] img'); await p.waitForTimeout(80); di(await donde() === adm, 'pulsar una foto pequeña: ' + await donde());
  await p.click('#administracion figure:last-child a'); await p.waitForTimeout(200); di(p.url().endsWith('administracion.html'), 'pulsar la dibujada la abre'); await p.goBack(); await p.waitForTimeout(250); di(await donde() === adm, 'volver deja donde estaba: ' + await donde());
  const alto = await p.evaluate(() => [...document.querySelectorAll('.par')].map(s => Math.round(s.offsetHeight)).join(' ')); console.log('altos', alto);
} finally { await b.close(); console.log(mal ? mal + ' MAL' : 'todo bien'); }
