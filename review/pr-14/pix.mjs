// node pix.mjs a.png b.png ... pairs
import { createRequire } from "node:module"; import { readFileSync } from "node:fs";
const { chromium } = createRequire("/srv/new/package.json")("playwright-core");
const b = await chromium.launch(), p = await b.newPage(); const a = process.argv.slice(2);
for (let i = 0; i < a.length; i += 2) { const [x, y] = [a[i], a[i + 1]].map(f => "data:image/png;base64," + readFileSync(f).toString("base64"));
  console.log(a[i], a[i+1], JSON.stringify(await p.evaluate(async ([x, y]) => { const g = async s => { const im = new Image(); im.src = s; await im.decode(); const c = new OffscreenCanvas(im.width, im.height), k = c.getContext("2d"); k.drawImage(im, 0, 0); return k.getImageData(0, 0, im.width, im.height); };
    const [m, n] = [await g(x), await g(y)]; if (m.width !== n.width || m.height !== n.height) return ["size", m.width, m.height, n.width, n.height]; let c = 0, x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0, max = 0;
    for (let q = 0; q < m.data.length; q += 4) { const d = Math.max(...[0, 1, 2].map(k => Math.abs(m.data[q + k] - n.data[q + k]))); if (d) { c++; max = Math.max(max, d); const X = q / 4 % m.width, Y = Math.floor(q / 4 / m.width); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); } }
    return { px: c, box: [x0, y0, x1, y1], max }; }, [x, y]))); }
await b.close();
