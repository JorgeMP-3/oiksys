// The pages of the agents, pressed as somebody would. It runs beside shot.mjs:  node agentes_recorrido.mjs
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const dir = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true });
const walk = async (name, page, f) => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: 'light', locale: 'es-ES' }), p = await c.newPage(), bad = [];
  p.setDefaultTimeout(6000); p.on('pageerror', e => bad.push('ERROR ' + e.message));
  let n = 0; const is = (what, ok, got = '') => { n++; if (!ok) bad.push(`${what} · ${String(got).replace(/\s+/g, ' ').slice(0, 160)}`) };
  const has = async (sel, t, what = t) => { const x = await p.locator(sel).first().innerText().catch(e => 'NO ESTÁ ' + sel); is(what, x.replace(/\u00a0/g, ' ').includes(t), x) };
  try { await p.goto(dir + page); await p.waitForTimeout(300); await f(p, is, has) } catch (e) { bad.push('PARADO ' + e.message.split('\n')[0]) }
  console.log(bad.length ? 'MAL' : 'bien', name, n, bad.join(' | ')); await c.close();
};
const s = 1000;
const diez = quien => async (p, is, has) => {
  const t = () => p.locator('.tt').innerText(), first = await t(); await p.keyboard.press('s'); is('blind key is not heard', await t() === first, await t());
  await p.waitForTimeout(s); await p.keyboard.press('s'); is('next one', await t() !== first, await t()); await has('.facts', 'Se guarda dentro de un momento');
  await p.waitForTimeout(6.4 * s); await has('.facts', 'Lo has confirmado ahora mismo'); is('signed by who looks', await p.locator(`.facts .src .fc[data-p=${quien}]`).count() === 1);
  const two = await t(); await p.keyboard.press('t'); await has('.id .diez', 'Tirado'); await p.locator('.toast button').click(); is('undone', await t() === two, await t());
  await p.waitForTimeout(s); await p.keyboard.press('c'); await p.keyboard.type(' Y algo más.'); await p.keyboard.press('Enter'); await has('.id .diez', 'Corregido'); await has('.facts', 'Y algo más.');
  await p.waitForTimeout(s); const three = await t(); await p.keyboard.press('ArrowDown'); is('down', await t() !== three); await p.keyboard.press('ArrowUp'); is('up', await t() === three, await t());
  for (let i = 0; i < 8; i++) { await p.waitForTimeout(1.05 * s); await p.keyboard.press('s') }
  await has('.fin h2', 'Falta saber'); await p.waitForTimeout(6.4 * s); await has('.cuenta', 'Has guardado diez, uno corregido por ti'); await p.fill('#paga', 'A 30 días'); await p.keyboard.press('Enter'); await has('.fin h2', 'Ya sabemos lo que hacía falta'); await has('.facts', 'A 30 días');
};
try {
  await Promise.all([
    walk('cambios: sí', 'cambios.html#leer', async (p, is, has) => { await p.click('[data-si]'); await has('.lista', 'Se crean dentro de un momento'); await p.waitForTimeout(6.3 * s); await has('.lista h1', 'reando'); await p.waitForTimeout(12 * s); await has('.lista h1', 'Las 8 tareas están en Plane') }),
    walk('cambios: deshacer', 'cambios.html#leer', async (p, is, has) => { await p.click('[data-si]'); await p.click('.toast button'); await has('.toast', 'No se ha creado nada'); await has('.lista [data-si]', 'Sí, crear las ocho'); await p.waitForTimeout(6.5 * s); await has('.lista [data-si]', 'Sí, crear las ocho') }),
    walk('cambios: dejar una fuera', 'cambios.html#mas-adelante', async (p, is, has) => { await has('[data-si]', 'crear 7 de las 8'); await p.locator('.pon').first().click(); await has('[data-si]', 'crear 6 de las 8') }),
    walk('diez datos', 'diez-datos.html#primero', diez('bea')),
    walk('conversación, enviar', 'conversacion.html#te-toca', async (p, is, has) => { await p.locator('.cover:not([hidden]) .paper .btn.p').first().click(); await p.waitForTimeout(500); await has('.toast', 'Luis') }),
    walk('conversación, visto', 'conversacion.html#visto', async (p, is, has) => { await p.locator('.cover:not([hidden]) .btn.w').first().click(); await p.waitForTimeout(500); await has('.toast', 'Nora') }),
    walk('conversación en el cliente', 'conversacion-cliente.html#te-toca', async (p, is, has) => {
      await p.click('[data-c=envia]'); await has('.charla .tu', 'dentro de un momento'); await p.waitForTimeout(6.4 * s); await has('.charla .tu', 'Le toca a Luis'); await p.click('[data-c=cierra]'); await p.waitForTimeout(700); await p.click('[data-c=guarda]'); await has('.fact.nuevo', 'Se guarda dentro de un momento'); await p.waitForTimeout(6.4 * s);
      await has('.fact.nuevo', 'Lo has confirmado ahora mismo'); await p.click('.fact.nuevo summary'); await has('.fact.nuevo', 'La de roscones.'); await p.click('[data-c=visto]'); await has('.toast', 'Nora') }),
  ]);
  await Promise.all([
    walk('agentes', 'agentes.html#todos', async (p, is, has) => {
      await has('.secs:visible [aria-current]', 'Agentes'); is('three agents', await p.locator('.qui:visible').count() === 3); await p.click('[data-g=medias]'); is('one not finished', await p.locator('.pi li:visible').count() === 1); await p.click('[data-g=todo]'); await p.fill('.ped input', 'zzz'); await has('.ped .nof', 'Nada con ese nombre'); await p.fill('.ped input', '');
      await p.locator('.ce button').nth(3).click(); await has('.det', 'El agente de'); await p.click('.qui[data-p=luis]'); await p.waitForTimeout(300); is('its address', p.url().endsWith('#luis'), p.url()); await has('.ficha:visible h1', 'El agente de Luis'); is('only its changes', await p.locator('.pi li:visible').count() === 2);
      await p.click('.ficha:visible [data-fuera]'); await p.waitForTimeout(400); await has('.ficha:visible .queda', 'dentro de un momento'); await p.click('.toast button'); await has('.ficha:visible .queda', 'Deja de leer'); await p.click('.ficha:visible .tod a'); await p.waitForTimeout(300); is('back to all', await p.locator('.qui:visible').count() === 3) }),
    walk('agentes: el mío', 'agentes.html#mio', async (p, is, has) => { await has('.secs:visible [aria-current]', 'tu agente'); await has('.pi li:visible .si', 'Dijiste que sí'); await p.click('.hd:visible [popovertarget=yo]'); await has('#yo', 'Bea') }),
    walk('agentes: Marta', 'agentes.html#apagadas', async (p, is, has) => { await has('.secs:visible [aria-current]', 'Aplicaciones'); await p.click('.hd:visible [popovertarget=yo]'); await has('#yo', 'Marta') }),
    walk('del cliente nuevo a sus diez datos', 'cliente-nuevo.html#propuesta', async (p, is, has) => { await p.locator('a[href*="diez-datos-nuevo"]').click(); await p.waitForTimeout(400); await has('.leen', 'solo lo ves tú'); await has('.cen .hd nav', 'Administración'); is('nothing is replaced', !await p.locator('.antes').isVisible()); await has('.tt', 'Quién aprueba') }),
    walk('diez datos, cliente nuevo', 'diez-datos-nuevo.html#primero', diez('marta')),
  ]);
} finally { await b.close(); }
