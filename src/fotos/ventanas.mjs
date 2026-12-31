// Each drawn screen in the four windows, once for everybody: node ventanas.mjs lista.json. One page for each window, one screen after another.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const L = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), dir = process.cwd(), t0 = Date.now(); fs.mkdirSync(dir + '/o', { recursive: true });
const V = { wide: [3440, 1409, 'dark'], desk: [1440, 900, 'light'], low: [1280, 720, 'dark'], phone: [390, 844, 'light'] };
const b = await chromium.launch({ headless: true });
try {
  await Promise.all(Object.entries(V).map(async ([v, [width, height, colorScheme]]) => {
    const phone = v === 'phone', c = await b.newContext({ viewport: { width, height }, colorScheme, locale: 'es-ES', isMobile: phone, hasTouch: phone, deviceScaleFactor: 1 });
    const p = await c.newPage(); let n = 0; p.on('pageerror', e => console.log(v, p.url().split('/').pop(), 'ERROR', e.message)); p.setDefaultTimeout(25000);
    const mine = L.filter(x => x[2].includes(v)); for (const [name, a] of mine) {
      const [f, h] = a.split('#');
      try { await p.goto('about:blank'); await p.goto(`file://${dir}/d/${f}${h ? '#' + h : ''}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200); await p.screenshot({ path: `${dir}/o/${name}-${v}.png`, fullPage: phone }); n++; }
      catch (e) { console.log(v, name, 'FALLA', e.message.split('\n')[0]); }
    }
    console.log(v, n, 'of', mine.length, Math.round((Date.now() - t0) / 1000) + ' s'); await c.close();
  }));
} finally { await b.close(); }
