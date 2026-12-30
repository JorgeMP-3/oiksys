// The pictures of juntas.html. node juntas.mjs lista.json: each drawn page at the window of the owner (3440 x 1409, dark) and each picture of today, both at 1720 px wide.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const { dibujo, hoy } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')), dir = process.cwd();
fs.mkdirSync(dir + '/o', { recursive: true });
const b = await chromium.launch({ headless: true });
try {
  const canvas = await b.newPage();
  const mini = async (png, n) => {
    const r = await canvas.evaluate(async u => { const i = new Image(); i.src = u; await i.decode(); const w = Math.min(1720, i.naturalWidth), c = Object.assign(document.createElement('canvas'), { width: w, height: Math.round(i.naturalHeight * w / i.naturalWidth) }), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(i, 0, 0, c.width, c.height); return c.toDataURL('image/webp', .87); }, 'data:image/png;base64,' + png.toString('base64'));
    fs.writeFileSync(`${dir}/o/${n}.webp`, Buffer.from(r.split(',')[1], 'base64'));
  };
  for (const n of Object.keys(hoy)) await mini(fs.readFileSync(`${dir}/hoy/${n}.png`), n);
  const cola = [...dibujo], uno = async () => { for (let x; (x = cola.shift());) {
    const [n, a] = x, [f, hash] = a.split('#'), p = await b.newPage({ viewport: { width: 3440, height: 1409 }, colorScheme: 'dark', locale: 'es-ES' });
    p.on('pageerror', e => console.log(a, 'ERROR', e.message));
    try { await p.goto(`file://${dir}/d/${f}${hash ? '#' + hash : ''}`); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(350); await mini(await p.screenshot(), n); } catch (e) { console.log(a, 'FALLA', e.message.split('\n')[0]); }
    await p.close();
  } };
  await Promise.all([uno(), uno(), uno(), uno()]);
} finally { await b.close(); }
