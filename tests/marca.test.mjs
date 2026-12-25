// Visible name: one output per name and the BFF serves that of the Plane setting.
import { test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { buildAll, posterOf } from "../test-support/build.mjs";
import { NOMBRES, POR_DEFECTO, TTL, carpeta, marcar, nombreVisible } from "../src/marca.mjs";
import { createBffServer } from "../src/server.mjs";
import { testDb } from "../test-support/pg.mjs";
import { INTERNAL_ORIGIN } from "../src/oauth-client.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { IDENTITY_MODULES } from "../src/identity/jwt.mjs";

test("the markers keep the letter case of the text", () => {
  assert.equal(marcar("Tu {marca} · EMPRESA EJEMPLO {MARCA}", "OikSys"), "Tu OikSys · EMPRESA EJEMPLO OIKSYS");
  assert.equal(marcar("Tu {marca} · EMPRESA EJEMPLO {MARCA}", "Nexo"), "Tu Nexo · EMPRESA EJEMPLO NEXO");
  assert.equal(marcar("Entra en {company} · {COMPANY}", "Nexo"), "Entra en Empresa Ejemplo · EMPRESA EJEMPLO");
  assert.throws(() => marcar("x", "nexo"));
});

// What may say the other name without being text of the portal: the foot that Incidencias writes in GitHub and reads
// back, the subtitles of videos already recorded and the brand SVGs of each name.
const FOREIGN = file => /\.(?:vtt|srt)$/.test(file) || file.startsWith("brand/") || file.startsWith("vendor/");
const INCIDENCIAS_MARKER = /Creada desde NEXO por/g;

test("dist/oiksys and dist/nexo: each one says only its name, with its logo and its own versions", async t => {
  const dist = await tempDir(t, "marca-");
  await buildAll(dist, { basePath: "/" });
  const other = { OikSys: /\b(?:Nexo|NEXO)\b/, Nexo: /\b(?:OikSys|OIKSYS)\b/ };
  const pages = {};
  for (const name of NOMBRES) {
    const root = join(dist, carpeta(name));
    for (const file of await readdir(root, { recursive: true })) {
      if (!/\.(?:html|js|json|css|webmanifest)$/.test(file) || FOREIGN(file)) continue;
      // Nobody reads the comments of the published code.
      const text = (await readFile(join(root, file), "utf8")).replace(INCIDENCIAS_MARKER, "")
        .replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
      assert.doesNotMatch(text, /\{(?:marca|MARCA|company|COMPANY)\}/, `${name}: marker left without a value in ${file}`);
      const found = text.match(new RegExp(`.{0,40}${other[name].source}.{0,20}`));
      assert.equal(found, null, `${name}: ${file}: ${found?.[0]}`);
    }
    // The poster of «Así funciona» shows the name: each output carries its own, without the versions by brand.
    for (const video of ["nexo", "nexo-mini"]) {
      const own = posterOf(`${video}.${carpeta(name)}.webp`);
      assert.ok((await readFile(join(root, `guias/video/${video}.webp`))).equals(own), `${name}: ${video}.webp`);
    }
    assert.deepEqual((await readdir(join(root, "guias/video"))).filter(f => /\.(?:oiksys|nexo)\.webp$/.test(f)), []);
    pages[name] = { home: await readFile(join(root, "index.html"), "utf8"), shell: await readFile(join(root, "shell/index.html"), "utf8") };
    // The guest's page («Tu proyecto»): the name as it is written, in capitals only in the lockup and the footer, which
    // are set in capitals by design; and its «Inicio» and its logo lead to the guest's own address, not to «/».
    const guest = await readFile(join(root, "tu-proyecto/index.html"), "utf8");
    const running = guest.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<footer[\s\S]*?<\/footer>/g, "");
    assert.equal(running.match(new RegExp(`.{0,40}\\b${name.toUpperCase()}\\b.{0,20}`))?.[0], undefined, `${name}: capitals in the text of Tu proyecto`);
    assert.ok(running.includes(`<title>Tu proyecto · Empresa Ejemplo ${name}</title>`) && running.includes(`Bienvenido a ${name}<`) && running.includes(`Abre Plane desde ${name},`));
    assert.match(guest, /<a class="logo" href="\/tu-proyecto\/"/);
    assert.match(guest, /<a href="\/tu-proyecto\/">Inicio<\/a>/);
    assert.doesNotMatch(guest, /href="\/"/);
    // The modules take the name from /_shell/v1/marca.js (oiksys-shell.v1): that of this output.
    assert.match(await readFile(join(root, "_shell/v1/marca.js"), "utf8"), new RegExp(`const nombre = "${name}";`));
    for (const id of Object.keys(IDENTITY_MODULES)) {
      const page = await readFile(join(root, `_shell/sin-acceso/${id}/index.html`), "utf8");
      const body = page.match(/<section class="ox-down"[\s\S]*?<\/section>/)?.[0];
      assert.ok(body, id);
      assert.match(body, /es solo para el equipo/);
      assert.ok(body.includes(`pídeselo a quien administra ${name}`));
      assert.match(body, /href="\/#home">Ir a Inicio/);
      assert.doesNotMatch(body, /Reintentar|href="\/incidencias\//i);
      assert.ok(page.includes(`Empresa Ejemplo ${name.toUpperCase()}`));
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
  // The same script with another name is another file: a cache of the earlier name cannot serve it.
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

test("the name is read from the MCP once a minute; if it fails or says something else, OikSys", async () => {
  let clock = 0;
  const answer = { nombre: "Nexo" }, { fetchImpl, calls } = mcp(answer);
  const name = nombreVisible({ fetchImpl, now: () => clock });
  assert.equal(await name(), "Nexo");
  answer.nombre = "OikSys";
  assert.equal(await name(), "Nexo");
  assert.equal(calls.length, 1);
  clock += TTL;
  assert.equal(await name(), "OikSys");
  for (const odd of [{ down: true }, { status: 503, nombre: "Nexo" }, { nombre: "nexo" }, { nombre: null }]) {
    clock += TTL;
    Object.assign(answer, { down: false, status: 200 }, odd);
    assert.equal(await nombreVisible({ fetchImpl, now: () => clock })(), POR_DEFECTO);
  }
});

test("the BFF serves the output of the name in force and changes without restarting", async t => {
  const temp = await tempDir(t, "marca-bff-");  const dist = join(temp, "dist");
  for (const name of NOMBRES) {
    await mkdir(join(dist, carpeta(name)), { recursive: true });
    await writeFile(join(dist, carpeta(name), "index.html"), `portada ${name}`);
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

test("Guías and Conexiones name the product like the rest of the frame, not in capitals", async () => {
  const guides = JSON.parse(await readFile(new URL("../content/guides.json", import.meta.url), "utf8")), map = JSON.parse(await readFile(new URL("../content/nexo-map.json", import.meta.url), "utf8"));
  assert.equal(guides.tools.nexo, "{marca}");
  assert.equal(guides.guides.find((guide) => guide.id === "nexo").title, "Así funciona {marca}");
  assert.ok(JSON.stringify(map).includes('"name":"{marca} web"'));
});
