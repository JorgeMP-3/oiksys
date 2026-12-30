import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
import fs from 'node:fs';
// node shot.mjs file[~hash]:name:width:height:mode[:whole] ...
const dir = process.cwd() + '/d/', out = process.cwd() + '/o/'; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ headless: true });
try {
  const all = process.argv.slice(2); for (let i = 0; i < all.length; i += 4) await Promise.all(all.slice(i, i + 4).map(async a => {
    const [f, n, w, h, mode = 'light', full] = a.split(':');
    const c = await b.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: +w < 500 ? 2 : 1, isMobile: +w < 500, hasTouch: +w < 500, colorScheme: mode, locale: 'es-ES' });
    const p = await c.newPage(); p.on('pageerror', e => console.log(n, 'ERROR', e.message)); 
    const [file, hash] = f.split('~'); await p.goto('file://' + dir + file + (hash ? '#' + hash : '')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
    const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight }));
    if (o.sw > o.cw) { const bad = await p.evaluate(() => [...document.querySelectorAll('body *')].filter(e => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 5).map(e => e.tagName + '.' + (e.className.baseVal ?? e.className))); console.log(n, 'SE SALE', o.sw, bad.join(' ')); }
    await p.screenshot({ path: out + n + '.png', fullPage: !!full }); console.log(n, o.h); await c.close();
  }));
} finally { await b.close(); }
