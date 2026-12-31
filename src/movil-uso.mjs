// What every page has on a phone: below, the words of the bar and the search; above, your agent and your face. Says what does not answer as it should. Runs in the shared browser: movil-uso.sh
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const d = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true }); let bad = 0, good = 0;
const P = ['index.html', 'cliente.html', 'clientes.html', 'clientes-vacio.html', 'oficina.html', 'aplicaciones.html', 'administracion.html', 'perfil.html', 'agentes.html', 'primer-dia.html', 'cliente-nuevo.html', 'cambios.html#leer', 'diez-datos.html#cuarto', 'diez-datos-nuevo.html#primero', 'conversacion.html#te-toca', 'conversacion-cliente.html#te-toca', 'cliente-equipo.html'];
if (process.argv[2]) P.splice(0, P.length, ...process.argv.slice(2)); // only some pages: movil-uso.sh cliente.html perfil.html
const uno = async (pg, w, h, mode) => {
  const name = `${pg} ${w} ${mode}`, c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: mode, locale: 'es-ES', reducedMotion: 'reduce' }), p = await c.newPage(); p.setDefaultTimeout(5000);
  const is = (what, ok, got = '') => { ok ? good++ : (bad++, console.log(`MAL ${name}: ${what} ${got}`)); }; p.on('pageerror', e => is('error de la página', false, e.message));
  try {
    await p.goto(d + pg, { timeout: 20000 }); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
    const m = await p.evaluate(() => {
      const r = e => e.getBoundingClientRect(), vis = e => e.checkVisibility(), W = document.documentElement.clientWidth, t = [...document.querySelectorAll('.tabs>*')].filter(vis);
      const word = e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
      const [ag, yo] = [...document.querySelectorAll('.arriba>button')], sq = ag.querySelector('.ag'), br = [...document.querySelectorAll('.brand')].find(vis), up = document.querySelector('.arriba');
      const rgb = s => (s.match(/[\d.]+/g) || []).map(Number), lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
      const s = r(sq); up.style.visibility = 'hidden'; let g = document.elementFromPoint(s.left + 6, s.top + 6), bg; while (g && (bg = rgb(getComputedStyle(g).backgroundColor), bg.length === 4 && bg[3] === 0)) g = g.parentElement; up.style.visibility = '';
      const L = [lum(bg), lum(rgb(getComputedStyle(sq).backgroundColor === 'rgba(0, 0, 0, 0)' ? getComputedStyle(sq).borderColor || getComputedStyle(sq).color : getComputedStyle(sq).backgroundColor))].sort((x, y) => y - x);
      return { words: t.map(e => e.textContent.trim()), out: t.some(e => r(e).left < 0 || r(e).right > W + .5), low: Math.min(...t.map(e => r(e).height)), gap: Math.min(...t.slice(1).map((e, i) => word(e).left - word(t[i]).right)), wide: document.documentElement.scrollWidth > W,
        lit: t.filter(e => e.hasAttribute('aria-current')).map(e => e.textContent.trim()).join(), brand: br ? r(ag).left - Math.max(...[...br.querySelectorAll('b,i')].map(x => word(x).right)) : null, size: Math.min(r(ag).width, r(ag).height, r(yo).width, r(yo).height), con: (L[0] + .05) / (L[1] + .05), find: [...document.querySelectorAll('.hd [data-find]')].filter(vis).length, bg: getComputedStyle(sq).backgroundColor + ' sobre ' + bg, day: [...document.querySelectorAll('.me')].filter(vis).length };
    });
    is('las palabras de abajo', m.words.join() === 'Inicio,Clientes,Aplicaciones,Buscar', m.words.join()); is('abajo cabe', !m.out && m.gap >= 8, `hueco ${m.gap}`); is('abajo se puede pulsar', m.low >= 48, m.low); is('nada se sale', !m.wide);
    is('arriba no pisa el nombre', m.brand !== null && m.brand >= 8, m.brand); is('arriba se puede pulsar', m.size >= 44, m.size); is('el cuadrado de tu agente se ve', m.con >= 3, `${m.con.toFixed(2)} ${m.bg}`); is('una sola lupa', m.find === 0, m.find); is('una sola cara arriba', m.day === 0, m.day);
    const lit = { 'index.html': 'Inicio', 'clientes.html': 'Clientes', 'aplicaciones.html': 'Aplicaciones' }[pg] || ''; is('la palabra encendida', m.lit === lit, m.lit);
    await p.screenshot({ path: `${pg.replace(/\.html.*/, '')}-${w}-${mode}.png` });
    for (const [n, id] of [[0, 'ag'], [1, 'yo']]) {
      await p.locator('.arriba>button').nth(n).tap(); await p.waitForTimeout(80);
      const o = await p.evaluate(i => { const e = document.getElementById(i), r = e.getBoundingClientRect(); return e.matches(':popover-open') && r.top >= 60 && r.top < 130 && r.left >= 0 && r.right <= innerWidth && (r.bottom <= innerHeight || getComputedStyle(e).overflowY !== 'visible') ? '' : `${e.matches(':popover-open')} ${JSON.stringify(r)}`; }, id);
      is(id === 'ag' ? 'tu agente se abre debajo' : 'tu cara se abre debajo', !o, o); if (id === 'yo') await p.screenshot({ path: `cara-${pg.replace(/\.html.*/, '')}-${w}-${mode}.png` }); await p.keyboard.press('Escape');
    }
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight)); await p.waitForTimeout(80);
    const f = p.locator('.tabs [data-find]'); is('abajo del todo, Buscar sigue a la vista', await p.evaluate(() => { const e = document.querySelector('.tabs [data-find]'), r = e.getBoundingClientRect(); return e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)); }));
    await f.tap(); await p.waitForTimeout(120); is('Buscar abre el buscador', await p.evaluate(() => [...document.querySelectorAll('dialog')].some(x => x.open && x.querySelector('input')?.checkVisibility())));
  } catch (e) { is('se para', false, e.message.split('\n')[0]); } await c.close();
};
const cola = P.flatMap(pg => [[pg, 390, 844, 'dark'], [pg, 390, 844, 'light'], [pg, 360, 740, 'dark']]); await Promise.all(Array.from({ length: 8 }, async () => { for (let x; x = cola.shift();) await uno(...x); }));
await b.close(); console.log(`${good} bien, ${bad} mal`);
