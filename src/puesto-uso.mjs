// A role from inside: opened from Puestos, changed, undone, and in every width. In the container.
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const b = await chromium.launch({ headless: true }), U = 'file://' + process.cwd() + '/d/administracion.html'; let ok = 0; const mal = [];
const es = (n, a, w) => JSON.stringify(a) === JSON.stringify(w) ? ok++ : mal.push(`${n}: ${JSON.stringify(a)}, y no ${JSON.stringify(w)}`);
await Promise.all([[3440, 1409, 'dark'], [2560, 1300, 'dark'], [1920, 1000, 'light'], [1440, 900, 'light'], [1280, 720, 'light'], [1024, 768, 'dark'], [390, 850, 'light']].map(async ([w, h, m]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme: m, locale: 'es-ES' }), p = await c.newPage(), n = 'a ' + w;
  p.on('pageerror', e => mal.push(n + ' ERROR ' + e.message));
  const t = s => p.locator(s).first().innerText().then(x => x.replace(/\s+/g, ' ').trim()), ancho = async q => es(`${n}, ${q}: no se sale`, await p.evaluate(() => { const s = document.documentElement.scrollWidth - innerWidth; return s <= 0 ? 0 : [s, [...document.querySelectorAll('.adm *')].filter(e => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 3).map(e => (e.className || e.tagName) + ' ' + Math.round(e.getBoundingClientRect().right))]; }), 0);
  await p.goto(U + '#puestos'); await p.waitForTimeout(250); await ancho('puestos');
  es(n + ' de fuera, dos', await p.locator('.pto:last-child .sw').count(), 2); await p.click('[data-aj=dir]'); await p.waitForTimeout(120); es(n + ' ya no salen', await p.locator('[data-aj=dir]').getAttribute('aria-pressed'), 'false'); es(n + ' y pueden entrar', await p.locator('[data-aj=fue]').getAttribute('aria-pressed'), 'true'); es(n + ' lo dice', (await t('.toast')).startsWith('Las personas de fuera ya no salen en Personas.'), true); await p.locator('.toast button').first().click(); await p.waitForTimeout(120); es(n + ' deshecho', await p.locator('[data-aj=dir]').getAttribute('aria-pressed'), 'true');
  await p.click('.pto a[href="#puesto"]'); await p.waitForTimeout(250);
  es(n + ' título', await t('.pto1 h2.big'), 'Lo que da el puesto de Equipo'); es(n + ' filas', await p.locator('.pto1 .pu>li').count(), 7); await ancho('puesto');
  es(n + ' a quién', await t('.acaras .lin'), 'Lo que cambies aquí les cambia a Bea, Luis y Nora, y a sus agentes.');
  await p.click('[data-pp=campanas]'); es(n + ' antes', await t('.pto1 li.ab small'), 'Ven las piezas y suben versiones'); await ancho('abierta');
  await p.click('[data-pd="campanas|2"]'); await p.waitForTimeout(120); es(n + ' dado', await t('.pto1 li.ab small'), 'Ven las piezas, suben versiones y las aprueban');
  es(n + ' foco', await p.evaluate(() => document.activeElement?.dataset?.pd), 'campanas|2'); es(n + ' aviso', /Dado a Bea, Luis y Nora: aprobar piezas en Campañas/.test(await t('.toast')), true);
  await p.locator('.toast button').first().click(); await p.waitForTimeout(150); es(n + ' deshecho', await t('.pto1 li.ab small'), 'Ven las piezas y suben versiones');
  await p.click('[data-pd="campanas|0"]'); await p.waitForTimeout(120); es(n + ' sin verla', await t('.pto1 li.ab small'), 'No la abren'); es(n + ' lo demás, cerrado', await p.locator('[data-pd="campanas|1"]').isDisabled(), true);
  const chicos = await p.evaluate(() => [...document.querySelectorAll('.pto1 button,.pto1 a,.gente a,.gente button')].filter(e => e.offsetParent).filter(e => e.getBoundingClientRect().height < 32).map(e => e.innerText.trim())); es(n + ' botones que se pueden pulsar', chicos, []);
  await p.click('.secs a[data-s=puestos]'); await p.waitForTimeout(200); es(n + ' vuelve', await p.locator('.pto').count(), 3);
  await p.goto(U + '#agentes'); await p.waitForTimeout(250); es(n + ' agentes', await p.locator('.prog').count(), 5); await ancho('agentes'); await p.click('[data-para=citas]'); await p.waitForTimeout(120); es(n + ' parado', await t('.progs h2.big'), 'Ningún agente entra en Citas');
  await c.close();
}));
await b.close(); console.log(`${ok} bien, ${mal.length} mal`); mal.forEach(x => console.log('  ' + x));
