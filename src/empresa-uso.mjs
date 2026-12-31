// uses administracion.html#empresa as Marta: what she writes is seen at once in the five places, nothing is saved until she says so, and it can be undone
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const d = 'file://' + process.cwd() + '/d/administracion.html', b = await chromium.launch({ headless: true }); let bien = 0, mal = 0;
const is = (w, a, z) => { if (JSON.stringify(a) === JSON.stringify(z)) bien++; else { mal++; console.log(`  ${w}: ${JSON.stringify(a)}, y no ${JSON.stringify(z)}`); } };
const LARGO = 'Gestoría Hermanos Fernández de la Vega y Asociados, S.L.P.';
await Promise.all([[3440, 1409, 'dark'], [1920, 1080, 'light'], [1440, 900, 'light'], [1280, 720, 'dark'], [390, 844, 'light'], [360, 740, 'dark']].map(async ([w, h, colorScheme]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme, locale: 'es-ES', ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) }), n = `a ${w}`, movil = w <= 820;
  const abre = async hash => { const p = await c.newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => { mal++; console.log(`  ${n} ${hash}: error ${e.message}`); }); await p.goto(d + hash); await p.evaluate(() => document.fonts.ready); return p; };
  const fuera = p => p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('[data-scr=empresa] :is(h2,figure,.pta>*,.ebar,.en1,.ecar,.e4 li,.datos>*,.elogo,.epie .btn)')].filter(e => e.offsetHeight).filter(e => { const r = e.getBoundingClientRect(), q = e.parentElement.getBoundingClientRect(); return r.right > q.right + 1 || r.left < q.left - 1 || r.right > innerWidth + 1; }).map(e => e.className || e.tagName)]);
  const p = await abre('#empresa'), pie = () => p.locator('.epie p').innerText(), sale = () => p.evaluate(() => [...document.querySelectorAll('[data-scr=empresa] [data-en]')].map(e => e.textContent));
  is(`${n}: la pestaña abierta se ve`, await p.evaluate(() => { const r = document.querySelector('.secs a[aria-current]').getBoundingClientRect(); return [document.querySelector('.secs a[aria-current]').textContent, r.left >= 0 && r.right <= innerWidth + 1]; }), ['Empresa', true]);
  is(`${n}: nada se sale`, await fuera(p), [0]);
  if (!movil) is(`${n}: el formulario entero y su pie, sin bajar`, await p.evaluate(() => { const f = document.querySelector('.datos'), u = document.querySelector('[data-w=otra]').getBoundingClientRect(), g = document.querySelector('.epie').getBoundingClientRect(); return [f.scrollHeight <= f.clientHeight + 1, u.bottom <= g.top + 1, g.bottom <= innerHeight + 1]; }), [true, true, true]);
  const caja = movil ? null : await p.locator('.epie').boundingBox();
  await p.fill('#en', 'Tejado y Compañía'); is(`${n}: el nombre cambia en los siete sitios a la vez`, [...new Set(await sale())].concat((await sale()).length), ['Tejado y Compañía', 7]);
  is(`${n}: sin guardar, y la barra de verdad no cambia`, [await pie(), await p.locator('.adm>.hd .brand i').innerText()], ['Sin guardar: el nombre.', 'Agencia Tejado']);
  if (!movil) is(`${n}: el pie no se mueve`, await p.locator('.epie').boundingBox(), caja);
  await p.click('[data-w="4"]'); is(`${n}: la palabra, con su género`, (await p.locator('.e4 li').allInnerTexts()).join(' / '), 'Nueva obra / Todas las obras / ¿De qué obra es? / Ninguna obra se llama así.');
  await p.click('[data-logo]'); is(`${n}: lo que falta por guardar`, await pie(), 'Sin guardar: el nombre, el logotipo y la palabra.'); is(`${n}: con el logo ancho nada se sale`, await fuera(p), [0]); await p.screenshot({ path: `o/cambia-${w}.png` });
  is(`${n}: Guardar y Descartar a la vista, y nada encima`, await p.evaluate(() => ['[data-eg]', '[data-ed]'].map(s => { const e = document.querySelector(s), r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + r.width / 2, r.bottom - 3)); })), [true, true]);
  await p.locator('[data-eg]').click(); is(`${n}: guardado`, [/^Guardado/.test(await p.locator('.toast').innerText()), await p.locator('.adm>.hd .brand i').innerText(), await pie()], [true, 'Tejado y Compañía', 'Ahora mismo cambiaste el nombre, el logotipo y la palabra.']);
  if (!movil) is(`${n}: la barra de verdad dice la palabra`, await p.locator('.adm>.hd nav a').nth(1).innerText(), 'Obras');
  await p.locator('.toast button').click(); is(`${n}: deshacer`, [await p.inputValue('#en'), await p.locator('.adm>.hd .brand i').innerText(), await p.locator('.pal [aria-pressed=true]').first().innerText()], ['Agencia Tejado', 'Agencia Tejado', 'Clientes']);
  await p.waitForTimeout(700); await p.fill('#en', '  '); is(`${n}: sin nombre no se guarda, y lo dice`, [await p.locator('.datos .mal').isVisible(), await (async () => { await p.locator('[data-eg]').click(); return p.evaluate(() => document.activeElement.id); })()], [true, 'en']);
  await p.locator('[data-ed]').click(); is(`${n}: descartar`, [await p.inputValue('#en'), await p.locator('[data-eg]').count()], ['Agencia Tejado', 0]);
  await p.click('[data-w=otra]'); await p.waitForTimeout(60); is(`${n}: lo que se abre se ve`, await p.evaluate(() => { const e = document.querySelector('#e1'), r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.x + 9, r.bottom - 5)); }), true); await p.fill('#e1', 'reparación'); is(`${n}: otra palabra`, [await p.inputValue('#e2'), await p.locator('[data-ge=f]').getAttribute('aria-pressed'), await p.locator('.e4 li').first().innerText()], ['reparaciones', 'true', 'Nueva reparación']); await p.locator('[data-ed]').click();
  await p.fill('#en', LARGO); is(`${n}: un nombre de 58 letras cabe`, await fuera(p), [0]); is(`${n}: y no se corta en la puerta`, await p.evaluate(() => [...document.querySelectorAll('.pz,.pd')].every(e => e.scrollHeight <= e.clientHeight + 1)), true); await p.screenshot({ path: `o/largo-${w}.png` });
  await p.locator('[data-ed]').click(); if (!movil) { await p.click('.secs a[data-s=registro]'); is(`${n}: y sale en Registro lo que se guardó`, await p.locator('.adm>.hd .brand i').innerText(), 'Agencia Tejado'); }
  is(`${n}: los botones se pueden tocar`, await p.evaluate(() => [...document.querySelectorAll('[data-scr=empresa] button')].filter(e => e.offsetHeight && e.getBoundingClientRect().height < 37).length), 0); await c.close();
}));
await b.close(); console.log(`${bien} bien, ${mal} mal`);
