// reads every text of the pages, in light and in dark, and says which ones stand out too little from what is behind them
import { createRequire } from 'node:module';
const require = createRequire('/srv/oiksys/node_modules/.pnpm/playwright-core@1.62.1/node_modules/playwright-core/package.json');
const { chromium } = require('playwright-core');
const d = 'file://' + process.cwd() + '/d/', b = await chromium.launch({ headless: true }), seen = new Map(); let n = 0, over = 0;
const read = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const cx = cv.getContext('2d', { willReadFrequently: true }), memo = new Map();
  const rgba = c => { if (!memo.has(c)) { cx.clearRect(0, 0, 1, 1); cx.fillStyle = c; cx.fillRect(0, 0, 1, 1); const q = cx.getImageData(0, 0, 1, 1).data; memo.set(c, [q[0], q[1], q[2], q[3] / 255]); } return memo.get(c); };
  const mix = (a, z) => { const k = a[3] + z[3] * (1 - a[3]); return k ? [0, 1, 2].map(i => (a[i] * a[3] + z[i] * z[3] * (1 - a[3])) / k).concat(k) : [0, 0, 0, 0]; };
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const list = [], put = (e, text) => {
    if (e.closest('svg,script,style,[disabled]') || !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) return;
    let back = [0, 0, 0, 0], op = 1, image = false; for (let x = e; x && back[3] < .999; x = x.parentElement) { const s = getComputedStyle(x); if (s.backgroundImage !== 'none') image = true; back = mix(back, rgba(s.backgroundColor)); op *= +s.opacity; }
    if (back[3] < .999) back = mix(back, rgba(getComputedStyle(document.body).backgroundColor));
    const s = getComputedStyle(e), ph = text === null, c = rgba(ph ? getComputedStyle(e, '::placeholder').color : s.color), ink = mix([c[0], c[1], c[2], c[3] * op], back), l = [lum(ink), lum(back)].sort((a, z) => z - a), size = parseFloat(s.fontSize), big = size >= 24 || (size >= 18.66 && +s.fontWeight >= 700);
    list.push({ r: (l[0] + .05) / (l[1] + .05), need: big ? 3 : 4.5, image, t: (ph ? e.placeholder : text).slice(0, 40), who: (e.closest('[class]')?.getAttribute('class') || e.tagName).slice(0, 24) + '>' + e.tagName.toLowerCase(), c: ink.slice(0, 3).map(Math.round).join(), z: back.slice(0, 3).map(Math.round).join() });
  };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) put(w.currentNode.parentElement, t); }
  document.querySelectorAll('input,textarea').forEach(e => { if (e.placeholder && !e.value) put(e, null); }); return list;
};
const look = async (p, where) => { for (const x of await p.evaluate(read)) { n++; if (x.image) over++; else if (x.r < x.need) { const k = x.who + x.c + x.z; if (!seen.has(k)) seen.set(k, `${x.r.toFixed(2)} (pide ${x.need})  ${where}  «${x.t}»  ${x.who}  ${x.c} sobre ${x.z}`); } } };
const files = [...new Set(process.argv.slice(2).map(a => a.split(':')[0]))];
await Promise.all(['dark', 'light'].map(async mode => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: mode, locale: 'es-ES', reducedMotion: 'reduce' });
  for (const f of files) { const [file, hash] = f.split('~'), p = await c.newPage(); p.setDefaultTimeout(5000); try { await p.goto(d + file + (hash ? '#' + hash : '')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); await look(p, mode + ' ' + f); } catch (e) { console.log('SE PARA ' + mode + ' ' + f + ': ' + e.message.split('\n')[0]); } await p.close(); }
  await c.close();
}));
await b.close(); console.log(`${n} textos leídos, ${seen.size} se leen poco, ${over} van sobre un dibujo y no se miden`); for (const x of [...seen.values()].sort()) console.log('  ' + x);
