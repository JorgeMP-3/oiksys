// uses cliente-mensajes.html as whoever is about to call: what arrives moves nothing, it is understood without pressing, and it opens where it says
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const d = 'file://' + process.cwd() + '/d/cliente-mensajes.html', b = await chromium.launch({ headless: true }); let bien = 0, mal = 0;
const is = (w, a, z) => { if (JSON.stringify(a) === JSON.stringify(z)) bien++; else { mal++; console.log(`  ${w}: ${JSON.stringify(a)}, y no ${JSON.stringify(z)}`); } };
const SITIOS = ['.wait', '.obra', '.wall', '.falta', '.know', '.eq', '.id .when', '.mj-1', '.mj-t', '.mj-m'];
const mide = p => p.evaluate(S => S.map(s => { const e = document.querySelector(s), r = e?.getBoundingClientRect(); return r ? [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)] : null; }), SITIOS);
await Promise.all([[3440, 1409, 'dark'], [1920, 1080, 'light'], [1440, 900, 'light'], [1280, 720, 'dark'], [390, 844, 'light'], [360, 740, 'dark']].map(async ([w, h, colorScheme]) => {
  const c = await b.newContext({ viewport: { width: w, height: h }, colorScheme, locale: 'es-ES', ...(w < 500 ? { isMobile: true, hasTouch: true } : {}) }), n = `a ${w}`, ancha = w >= 2200, movil = w <= 820;
  const abre = async hash => { const p = await c.newPage(); p.setDefaultTimeout(4000); p.on('pageerror', e => { mal++; console.log(`  ${n} ${hash}: error ${e.message}`); }); await p.goto(d + hash); await p.evaluate(() => document.fonts.ready); return p; };
  // it waits, it arrives, and nothing has moved
  let p = await abre(''); const antes = await mide(p); is(`${n}: primero espera`, await p.evaluate(() => document.body.dataset.mj), 'va');
  await p.waitForFunction(() => document.body.dataset.mj === 'llega'); await p.waitForTimeout(350); is(`${n}: al llegar no se mueve nada`, await mide(p), antes);
  const caja = ancha ? '.mj-t' : movil ? '.mj-m' : '.mj-1';
  is(`${n}: solo sale en un sitio`, await p.evaluate(() => ['.mj-t', '.mj-1', '.mj-m'].filter(s => document.querySelector(s).offsetHeight)), [caja]);
  const dice = await p.locator(caja + ' .mj-a').first().innerText(); is(`${n}: se lee quién, cuándo y de qué`, [/Inés te escribió/, /ayer, 18:40/, /Cartel de Reyes/, /¿La corona/].map(r => r.test(dice)), [true, true, true, true]);
  is(`${n}: no se sale por el lado`, await p.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.mj-1,.mj-t,.mj-m')].filter(e => e.offsetHeight).map(e => Math.max(0, Math.round([...e.querySelectorAll('.mj-x,.mj-q,time,.btn')].filter(x => x.offsetHeight).reduce((m, x) => Math.max(m, x.getBoundingClientRect().right), 0) - e.getBoundingClientRect().right)))]), [0, 0]);
  if (!movil) is(`${n}: cabe sin bajar`, await p.evaluate(s => document.querySelector(s).getBoundingClientRect().bottom <= innerHeight, caja), true);
  if (ancha) {
    is(`${n}: cinco líneas`, await p.locator('.mj-t .mj-a a').count(), 5);
    const f = p.locator('.mj-t .mj-a a').first(), ve = async () => (await f.locator('.mj-d').innerText()).trim(), t = await f.boundingBox();
    is(`${n}: la hora`, await ve(), 'ayer, 18:40'); await f.hover(); is(`${n}: con el ratón dice adónde va`, await ve(), 'Abrir tu correo'); is(`${n}: y no cambia de tamaño`, await f.boundingBox(), t);
    await p.locator('.mj-t .mj-a a').nth(2).hover(); is(`${n}: el de Slack`, (await p.locator('.mj-t .mj-a a').nth(2).locator('.mj-d').innerText()).trim(), 'Abrir en Slack');
    await f.click(); is(`${n}: al pulsar`, /Aquí se abre tu correo/.test(await p.locator('.toast').innerText()), true);
    is(`${n}: lo suyo y lo tuyo no se ven igual`, await p.evaluate(() => { const [a, z] = [...document.querySelectorAll('.mj-t .mj-a .mj-q>b')].map(e => getComputedStyle(e).color); return a !== z; }), true);
  } else {
    const q = movil ? p.locator('.mj-m') : p.getByRole('button', { name: 'Los cinco últimos' }); is(`${n}: se pulsa bien`, (await q.boundingBox()).height >= 44, true);
    await q.click(); is(`${n}: salen los cinco`, await p.locator('#cinco:popover-open a').count(), 5);
    const v = await p.evaluate(() => { const r = document.querySelector('#cinco').getBoundingClientRect(), x = [...document.querySelectorAll('#cinco .mj')].map(e => e.getBoundingClientRect()); return [r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1, x.every((e, i) => !i || e.top >= x[i - 1].bottom - 1), document.querySelector('#cinco').scrollWidth <= document.querySelector('#cinco').clientWidth]; }); is(`${n}: la ventana cabe, sus líneas no se pisan y nada se corta al lado`, v, [true, true, true]);
    await p.screenshot({ path: `o/cinco-${w}.png` }); await p.keyboard.press('Escape'); is(`${n}: Esc la cierra`, await p.locator('#cinco:popover-open').count(), 0); is(`${n}: y el foco vuelve`, await p.evaluate(() => document.activeElement?.getAttribute('popovertarget')), 'cinco');
  }
  await p.close();
  p = await abre('#ninguno'); is(`${n}: si no hay, lo dice en el mismo sitio`, [/No tienes mensajes con Inés ni con Pau/.test(await p.locator(caja).innerText()), JSON.stringify(await mide(p)) === JSON.stringify(antes)], [true, true]); await p.screenshot({ path: `o/ninguno-${w}.png` }); await p.close();
  p = await abre('#sin-conectar'); is(`${n}: sin nada conectado no está`, await p.evaluate(() => ['.mj-t', '.mj-1', '.mj-m'].some(s => document.querySelector(s).offsetHeight)), false); await p.screenshot({ path: `o/sin-${w}.png` }); await p.close(); await c.close();
}));
await b.close(); console.log(`${bien} bien, ${mal} mal`);
