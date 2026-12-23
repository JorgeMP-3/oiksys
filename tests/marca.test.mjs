// Nombre visible (oiksys#10): una salida por nombre y el BFF sirve la del ajuste de Plane.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { buildAll } from "../src/build.mjs";
import { NOMBRES, POR_DEFECTO, TTL, carpeta, conMarcadores, marcar, nombreVisible } from "../src/marca.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";

test("los marcadores conservan la caja de hoy", () => {
  assert.equal(marcar("Tu {marca} · EMPRESA EJEMPLO {MARCA}", "OikSys"), "Tu OikSys · EMPRESA EJEMPLO OIKSYS");
  assert.equal(marcar("Tu {marca} · EMPRESA EJEMPLO {MARCA}", "Nexo"), "Tu Nexo · EMPRESA EJEMPLO NEXO");
  assert.equal(conMarcadores("NEXO conserva; se llama «Nexo»; /nexo/ y nexo-bff no"), "{MARCA} conserva; se llama «{marca}»; /nexo/ y nexo-bff no");
  assert.throws(() => marcar("x", "nexo"));
});

// Lo que puede decir el otro nombre sin ser texto del portal: el pie que Incidencias escribe en GitHub y
// lee de vuelta, los subtítulos de vídeos ya grabados y los SVG de marca de cada nombre.
const AJENO = file => /\.(?:vtt|srt)$/.test(file) || file.startsWith("brand/") || file.startsWith("vendor/");
const MARCADOR_DE_INCIDENCIAS = /Creada desde NEXO por/g;

test("dist/oiksys y dist/nexo: cada una dice solo su nombre, con su logo y sus propias versiones", async t => {
  const dist = await tempDir(t, "marca-");  const pluginsFile = new URL("../test-support/plugins-fixture.json", import.meta.url).pathname;
  await buildAll(dist, { basePath: "/", pluginsFile });
  const otro = { OikSys: /\b(?:Nexo|NEXO)\b/, Nexo: /\b(?:OikSys|OIKSYS)\b/ };
  const pages = {};
  for (const nombre of NOMBRES) {
    const root = join(dist, carpeta(nombre));
    for (const file of await readdir(root, { recursive: true })) {
      if (!/\.(?:html|js|json|css|webmanifest)$/.test(file) || AJENO(file)) continue;
      // Los comentarios del código publicado no los lee nadie.
      const text = (await readFile(join(root, file), "utf8")).replace(MARCADOR_DE_INCIDENCIAS, "")
        .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
      assert.doesNotMatch(text, /\{(?:marca|MARCA)\}/, `${nombre}: marcador sin poner en ${file}`);
      const found = text.match(new RegExp(`.{0,40}${otro[nombre].source}.{0,20}`));
      assert.equal(found, null, `${nombre}: ${file}: ${found?.[0]}`);
    }
    // El póster de «Así funciona» enseña el nombre (#443): cada salida lleva el suyo, sin las versiones por marca.
    for (const video of ["nexo", "nexo-mini"]) {
      const suyo = await readFile(new URL(`../public/guias/video/${video}.${carpeta(nombre)}.webp`, import.meta.url));
      assert.ok((await readFile(join(root, `guias/video/${video}.webp`))).equals(suyo), `${nombre}: ${video}.webp`);
    }
    assert.deepEqual((await readdir(join(root, "guias/video"))).filter(f => /\.(?:oiksys|nexo)\.webp$/.test(f)), []);
    pages[nombre] = { home: await readFile(join(root, "index.html"), "utf8"), shell: await readFile(join(root, "shell/index.html"), "utf8") };
    // The guest's page («Tu proyecto»): the name as it is written, in capitals only in the lockup and the footer, which
    // are set in capitals by design; and its «Inicio» and its logo lead to the guest's own address, not to «/».
    const guest = await readFile(join(root, "tu-proyecto/index.html"), "utf8");
    const running = guest.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<footer[\s\S]*?<\/footer>/g, "");
    assert.equal(running.match(new RegExp(`.{0,40}\\b${nombre.toUpperCase()}\\b.{0,20}`))?.[0], undefined, `${nombre}: capitals in the text of Tu proyecto`);
    assert.ok(running.includes(`<title>Tu proyecto · Empresa Ejemplo ${nombre}</title>`) && running.includes(`Bienvenido a ${nombre}<`) && running.includes(`Abre Plane desde ${nombre},`));
    assert.match(guest, /<a class="logo" href="\/tu-proyecto\/"/);
    assert.match(guest, /<a href="\/tu-proyecto\/">Inicio<\/a>/);
    assert.doesNotMatch(guest, /href="\/"/);
    // Los módulos toman el nombre de /_shell/v1/marca.js (oiksys-shell.v1): el de esta salida.
    assert.match(await readFile(join(root, "_shell/v1/marca.js"), "utf8"), new RegExp(`const nombre = "${nombre}";`));
    for (const id of Object.keys(IDENTITY_MODULES)) {
      const page = await readFile(join(root, `_shell/sin-acceso/${id}/index.html`), "utf8");
      const body = page.match(/<section class="ox-down"[\s\S]*?<\/section>/)?.[0];
      assert.ok(body, id);
      assert.match(body, /es solo para el equipo/);
      assert.ok(body.includes(`pídeselo a quien administra ${nombre}`));
      assert.match(body, /href="\/#home">Ir a Inicio/);
      assert.doesNotMatch(body, /Reintentar|href="\/incidencias\//i);
      assert.ok(page.includes(`Empresa Ejemplo ${nombre.toUpperCase()}`));
      assert.match(page, /<header class="top">/);
      assert.doesNotMatch(page, /\box-app\b|data-chrome|<nav\b|\/_shell\/v1\/shell\.css|\/paginas\.css/);
      for (const module of Object.keys(IDENTITY_MODULES)) assert.doesNotMatch(page, new RegExp(`href="/${module}(?:/|"|\\?)`));
      assert.doesNotMatch(page, /href="\/(?:incidencias|conexiones)\//);
    }
  }
  assert.match(pages.OikSys.home, /aria-label="Empresa Ejemplo OIKSYS"/);
  assert.match(pages.Nexo.home, /aria-label="Empresa Ejemplo NEXO"/);
  assert.match(pages.OikSys.shell, /<title>Inicio · Empresa Ejemplo OIKSYS<\/title>/);
  assert.match(pages.Nexo.shell, /<title>Inicio · Empresa Ejemplo NEXO<\/title>/);
  // El mismo script con otro nombre es otro fichero: una caché del nombre anterior no puede servirlo.
  const version = html => html.match(/"\/chrome\.js\?v=([0-9a-f]+)"/)?.[1];
  assert.ok(version(pages.OikSys.shell) && version(pages.Nexo.shell));
  assert.notEqual(version(pages.OikSys.shell), version(pages.Nexo.shell));
});

function mcp(answer) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push(url);
    assert.equal(url, `${INTERNAL_ORIGIN}/marca`);
    assert.equal(options.redirect, "error");
    if (answer.down) throw new TypeError("fetch failed");
    return new Response(JSON.stringify({ nombre: answer.nombre }), { status: answer.status ?? 200 });
  };
  return { fetchImpl, calls };
}

test("el nombre se lee del MCP una vez por minuto; si falla o dice otra cosa, OikSys", async () => {
  let clock = 0;
  const answer = { nombre: "Nexo" }, { fetchImpl, calls } = mcp(answer);
  const nombre = nombreVisible({ fetchImpl, now: () => clock });
  assert.equal(await nombre(), "Nexo");
  answer.nombre = "OikSys";
  assert.equal(await nombre(), "Nexo");
  assert.equal(calls.length, 1);
  clock += TTL;
  assert.equal(await nombre(), "OikSys");
  for (const odd of [{ down: true }, { status: 503, nombre: "Nexo" }, { nombre: "nexo" }, { nombre: null }]) {
    clock += TTL;
    Object.assign(answer, { down: false, status: 200 }, odd);
    assert.equal(await nombreVisible({ fetchImpl, now: () => clock })(), POR_DEFECTO);
  }
});

test("el BFF sirve la salida del nombre vigente y cambia sin reiniciar", async t => {
  const temp = await tempDir(t, "marca-bff-");  const dist = join(temp, "dist");
  for (const nombre of NOMBRES) {
    await mkdir(join(dist, carpeta(nombre)), { recursive: true });
    await writeFile(join(dist, carpeta(nombre), "index.html"), `portada ${nombre}`);
  }
  let clock = Date.now();
  const answer = { nombre: "Nexo" }, { fetchImpl } = mcp(answer);
  const matrix = JSON.parse(await readFile(new URL("../content/roles.json", import.meta.url), "utf8"));
  const server = createBffServer({ formatApprovalsEnabled: false, key: randomBytes(32), secret: "synthetic-" + "s".repeat(40),
    ownerIds: ["00000000-0000-4000-8000-000000000001"], matrix, workspace: "demo", dist },
  { db: await testDb(t), fetchImpl, now: () => clock });
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(() => new Promise(resolve => { server.close(resolve); server.closeAllConnections(); }));
  const home = async () => (await fetch(`http://127.0.0.1:${server.address().port}/`)).text();
  assert.equal(await home(), "portada Nexo");
  answer.nombre = "OikSys"; clock += TTL;
  assert.equal(await home(), "portada OikSys");
  answer.down = true; clock += TTL;
  assert.equal(await home(), "portada OikSys");
});

test("Guías y Conexiones nombran el producto como el resto del marco, no en mayúsculas", async () => {
  const guides = JSON.parse(await readFile(new URL("../content/guides.json", import.meta.url), "utf8")), map = JSON.parse(await readFile(new URL("../content/nexo-map.json", import.meta.url), "utf8"));
  assert.equal(guides.tools.nexo, "{marca}");
  assert.equal(guides.guides.find((guide) => guide.id === "nexo").title, "Así funciona {marca}");
  assert.ok(JSON.stringify(map).includes('"name":"{marca} web"'));
});
