// The example server with the tray in place of the clients block, served with real HTTP caching (no request interception).
// One port per variant: 5401 native, 5402 kit, 5403 Basecoat with its ready-made sheet and the placement fix, 5404 Basecoat with our own CSS and the same placement fix.
import http from "node:http";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
const P = "/srv/probe/prepared", split = readFileSync(`${P}/split.css`);
const probeMenu = readFileSync("/srv/oiksys/review/pr-4/tray-check.mjs", "utf8").match(/const extra = (".*");/)[1];
const VARIANTS = {
  5401: { js: ["dist-native/app.js"], css: [], extra: JSON.parse(probeMenu) },
  5402: { js: ["kit-focus/app.js"], css: ["kit-focus/app.css", "kit-focus/extras.css"] },
  5403: { js: ["dist-basecoat/app.js"], css: ["basecoat.cdn.min.css", "map.css", "position.css"], defer: ["basecoat.min.js", "dropdown-menu.min.js", "position.js"], extra: split.toString() },
  5404: { js: ["dist-basecoat/app.js"], css: ["map.css", "local.css"], defer: ["basecoat.min.js", "dropdown-menu.min.js", "position.js"], extra: split.toString() + readFileSync(new URL("own.css", import.meta.url)) },
};
for (const [port, v] of Object.entries(VARIANTS)) http.createServer((req, res) => {
  const path = new URL(req.url, "http://x").pathname;
  if (path.startsWith("/probe/")) {
    const file = path.slice(7), known = [...v.js, ...v.css, ...(v.defer ?? [])].includes(file);
    if (file !== "extra.css" && !known) return res.writeHead(404).end();
    const body = gzipSync(file === "extra.css" ? v.extra : readFileSync(`${P}/${file}`), { level: 9 });
    return res.writeHead(200, { "content-type": file.endsWith(".css") ? "text/css" : "text/javascript", "content-encoding": "gzip", "cache-control": "public, max-age=31536000, immutable", "content-length": body.length }).end(body);
  }
  if (path === "/_frame/v1/clients.js") return res.writeHead(200, { "content-type": "text/javascript", "cache-control": "public, max-age=31536000, immutable" }).end(`import "./page.js"; ${v.js.map(f => `import "/probe/${f}";`).join("")}`);
  const headers = { ...req.headers, host: "localhost:5393", "accept-encoding": "identity" };
  for (const h of ["origin", "referer"]) if (headers[h]) headers[h] = headers[h].replace(`localhost:${port}`, "localhost:5393");
  const up = http.request({ host: "localhost", port: 5393, path: req.url, method: req.method, headers }, r => {
    const h = { ...r.headers }; if (h.location) h.location = h.location.replace("localhost:5393", `localhost:${port}`);
    if (path === "/next/clientes/" && r.statusCode === 200) {
      let html = ""; r.setEncoding("utf8"); r.on("data", d => html += d); r.on("end", () => {
        const css = [...v.css, ...(v.extra ? ["extra.css"] : [])].map(f => `<link rel="stylesheet" href="/probe/${f}">`).join(""), js = (v.defer ?? []).map(f => `<script defer src="/probe/${f}"></script>`).join("");
        const pre = v.js.map(f => `<link rel="modulepreload" href="/probe/${f}">`).join("");
        delete h["content-length"]; delete h.etag; res.writeHead(200, h).end(html.replace("</head>", css + pre + js + "</head>"));
      }); return;
    }
    res.writeHead(r.statusCode, h); r.pipe(res);
  });
  up.on("error", () => res.writeHead(502).end()); req.pipe(up);
}).listen(Number(port));
console.log("ready");
