import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { promisify } from "node:util";
import { manifest, put } from "../test-support/appointment-application.mjs";
import { disagrees, known, standsAlone, textsOf } from "../test-support/agreement.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { applicationIcon, ICONS } from "../src/icons.mjs";
import { clientNoun } from "../src/installation.mjs";
import { catalogue, clientText } from "../public/_frame/v1/client-words.js";

const patient = { singular: "paciente", plural: "pacientes", gender: "m" };
const community = { singular: "comunidad", plural: "comunidades", gender: "f" };

test("only complete, plain noun forms are accepted", () => {
  assert.equal(clientNoun(undefined), null);
  assert.deepEqual(clientNoun(community), community);
  for (const bad of [null, {}, "paciente", { ...patient, gender: "n" }, { ...patient, singular: "<script>" },
    { ...patient, plural: "dos  palabras" }, { ...patient, singular: "a".repeat(41) }])
    assert.throws(() => clientNoun(bad), /clientNoun/);
  assert.equal(clientText("Nuevo cliente, al cliente, del cliente, ningún cliente, todos los clientes, cliente archivado", community),
    "Nueva comunidad, a la comunidad, de la comunidad, ninguna comunidad, todas las comunidades, comunidad archivada");
  assert.deepEqual(catalogue({ clientes: "Clientes", url: "/next/clientes/?cliente=cl_1", id: "client" }, community),
    { clientes: "Comunidades", url: "/next/clientes/?cliente=cl_1", id: "client" });
});

test("the word sounds right after «y», «o» and an article, and is not looked for inside an address", () => {
  const said = (singular, plural, gender, text) => clientText(text, { singular, plural, gender });
  assert.equal(said("inquilino", "inquilinos", "m", "Trabajo y clientes, un cliente o clientes"), "Trabajo e inquilinos, un inquilino o inquilinos");
  assert.equal(said("obra", "obras", "f", "Trabajo y clientes, webs o clientes, y otros clientes"), "Trabajo y obras, webs u obras, y otras obras");
  assert.equal(said("hierro", "hierros", "m", "Trabajo y clientes"), "Trabajo y hierros");
  for (const [singular, plural] of [["aula", "aulas"], ["área", "áreas"], ["agua", "aguas"], ["hacha", "hachas"], ["aula infantil", "aulas infantiles"]])
    assert.equal(said(singular, plural, "f", "CRM del cliente, al cliente, el cliente, un cliente, ningún cliente, este cliente, nuevo cliente, los clientes, cliente archivado"),
      `CRM del ${singular}, al ${singular}, el ${singular}, un ${singular}, ningún ${singular}, esta ${singular}, nueva ${singular}, las ${plural}, ${singular} archivada`);
  for (const singular of ["academia", "alumna", "actividad", "asesoría", "aldea", "hacienda", "actriz", "ayuda"]) assert.equal(said(singular, singular + "s", "f", "del cliente, el cliente"), `de la ${singular}, la ${singular}`);
  for (const address of ["https://portal.cliente.example/equipo/", "cliente.example", "ana@cliente.example", "cliente@portal.example", "el-cliente-azul", "/clientes/", "?cliente=1"]) assert.equal(clientText(address, patient), address);
  assert.equal(clientText("Lo del cliente. Otro cliente: «cliente».", patient), "Lo del paciente. Otro paciente: «paciente».");
});

/** What the company writes of itself with the word in it: its name, where it lives, its roles, its sections and its news. */
async function ownWords(dir) {
  const site = JSON.parse((await readFile(join(dir, "site.json"), "utf8")).replaceAll("oiksys.example", "cliente.example"));
  Object.assign(site.installation, { name: "El Cliente Azul", origin: "https://portal.cliente.example" });
  await writeFile(join(dir, "site.json"), JSON.stringify(site));
  const news = JSON.parse(await readFile(join(dir, "news.json"), "utf8")), written = [];
  const look = (value) => { if (typeof value === "string") { if (/cliente/i.test(value)) written.push(value); } else for (const one of Object.values(value ?? {})) look(one); };
  for (const one of [site, JSON.parse(await readFile(join(dir, "roles.json"), "utf8")), news]) look(one);
  // Of its news, the page has each piece of the text by itself. And «Cliente», alone, is also a word of ours.
  return { site, written: [...new Set(written.flatMap((text) => text.split(/\n+(?:- )?|\*\*/)))].filter((text) => /cliente/i.test(text) && !/^clientes?$/i.test(text)) };
}

async function installed(t, own) {
  const dir = await tempDir(t, "vocabulary-");
  await cp("deploy/workshop", dir, { recursive: true });
  const site = JSON.parse(await readFile(join(dir, "site.json"), "utf8"));
  Object.assign(site.installation, own);
  await writeFile(join(dir, "site.json"), JSON.stringify(site));
  return dir;
}
const run = async (dir, ...args) => (await promisify(execFile)(process.execPath, args, { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } })).stdout;
const list = async (t, noun) => JSON.parse(await run(await installed(t, { clientNoun: noun }), "test-support/word-list.mjs"));

test("the browser gets the noun written in its file, and the menu an icon of the set and no other", async t => {
  const dir = await installed(t, { clientNoun: community, clientIcon: "shop", applicationIcons: { cita: "calendar", obra: "constructor" } });
  const roles = JSON.parse(await readFile(join(dir, "roles.json"), "utf8")), policy = { roles: ["admin"], agents: false };
  await writeFile(join(dir, "roles.json"), JSON.stringify({ ...roles, applications: { cita: policy, obra: policy } }));
  await put(dir, "cita", manifest);
  await put(dir, "obra", { ...manifest, nombre: "obra", titulo: "Obras", ruta: "/obras/", servidor: { ...manifest.servidor, salud: "/api/obras/salud", protegida: "/api/obras/v1/lista" }, interfaz: { menu: true } });
  const said = JSON.parse(await run(dir, "--input-type=module", "-e", `
    import { build } from "./src/build.mjs";
    import { loadInstallation } from "./src/installation-roles.mjs";
    await build(process.argv[1]);
    const { matrix } = loadInstallation();
    console.log(JSON.stringify([matrix.clientIcon, ...["cita", "obra"].map(id => matrix.sections.find(one => one.id === id).icon)]));
  `, join(dir, "dist")));
  assert.deepEqual(said, ["shop", "calendar", "apps"]);
  const { clientText: inBrowser } = await import(join(dir, "dist/_frame/v1/client-words.js"));
  assert.equal(inBrowser("Nuevo cliente"), "Nueva comunidad");
});

test("each application that comes with OikSys has a drawing of its own, and its company may choose another of the set", async () => {
  const pages = [];
  for (const name of await readdir("deploy")) {
    const written = await readFile(join("deploy", name, "oiksys-modulo.json"), "utf8").catch(() => null);
    if (written && JSON.parse(written).interfaz?.menu) pages.push(JSON.parse(written).nombre);
  }
  assert.ok(pages.length >= 4, "the four of today");
  const drawn = pages.map(id => ICONS[applicationIcon(id)]);
  assert.ok(drawn.every(drawing => typeof drawing === "string" && drawing !== ICONS.apps), "a new one is added to APP_ICONS");
  assert.equal(new Set(drawn).size, pages.length, "no two are the same");
  assert.deepEqual([applicationIcon("appointments", "shop"), applicationIcon("made-here", "paw"), applicationIcon("made-here")], ["shop", "paw", "apps"]);
  // A name that is not of the set is as if there were none: markup, a name every object has, or something that is not a name.
  for (const chosen of ["<svg/>", "constructor", "", 7, ["shop"], null]) assert.deepEqual([applicationIcon("appointments", chosen), applicationIcon("made-here", chosen)], ["calendar", "apps"]);
  assert.equal(applicationIcon("constructor"), "apps");
});

test("all directory phrases in both genders, preserving the original default and names supplied by people", async t => {
  const [original, m, f] = await Promise.all([undefined, patient, community].map(noun => list(t, noun)));
  assert.equal(original["work.clients.new"], "Nuevo cliente");
  assert.equal(m["work.clients.new"], "Nuevo paciente");
  assert.equal(m["work.home.noClient"], "Sin paciente");
  assert.equal(f["work.clients.new"], "Nueva comunidad");
  assert.equal(f["work.clients.list"], "Todas las comunidades");
  assert.equal(f["work.clients.noMatch"], "Ninguna comunidad se llama así.");
  assert.equal(f["work.clients.form.name"], "Nombre de la comunidad");
  assert.equal(f["work.clients.did.create"], "Comunidad creada");
  assert.equal(f["work.clients.did.archive"], "Archivada");
  assert.equal(f["admin.jev.result.failed.1"], "El último análisis falló en 1 de 1 comunidad.");
  assert.equal(m["admin.jev.result.failed.2"], "El último análisis falló en 1 de 2 pacientes.");
  assert.equal(f["profile.can.parts.clients"], "tus comunidades");
  assert.equal(f["frame.search.groups.clientes"], "Comunidades");
  assert.equal(f["frame.local.noClientsNamed"], "Aparecen aquí cuando te dan acceso a una comunidad. Si falta alguna, pídeselo a {who}.");
  assert.equal(f["menu.clients"], "Tus comunidades y el trabajo de cada una.");
  // What came after the first version of this list, and what is written outside the frame.
  assert.equal(f["admin.permits.scopes.all"], "Todas las comunidades, y cada comunidad nueva");
  assert.equal(f["admin.limit.all.2"], "solo de las 5 comunidades de «2»");
  for (const status of [403, 404]) assert.equal(f[`appointments.refused.${status}`], "Ya no puedes apuntar citas de esa comunidad. Lo da quien administra, en Administración.");
  assert.equal(f["campaigns.form.refused"], "Ya no puedes subir piezas de esa comunidad. Lo da quien administra, en Administración.");
  assert.equal(f["campaigns.unknown"], "Esa pieza no está, o es de una comunidad que no ves.");
  assert.equal(f["reader.client"], "Comunidad");
  assert.equal(f["reader.choose"], "Elige una comunidad");
  assert.equal(f["reader.errors.inactive"], "Elige una comunidad activa.");
  assert.equal(f["adverts.anyClient"], "Todas las comunidades");
  assert.equal(f["adverts.gone.advert"], "Ese anuncio no está, o es de una comunidad que no ves.");
  // A person from outside who signs in is not one of the list: a work, or a community, does not come in.
  assert.deepEqual([original, m, f].map(one => one["settings.clientes_pueden_entrar.label"]), ["Los clientes pueden entrar", ...Array(2).fill("Las personas invitadas pueden entrar")]);
  for (const one of [m, f]) assert.match(one["frame.guestPage.alone.text"], /^Has entrado con tu cuenta de invitado\./);
  assert.equal(f.userInput, "Cliente Nuevo · Comunidades · {marca}");
  const lines = ["| Key | Masculine | Feminine |", "|---|---|---|"];
  for (const [key, text] of Object.entries(original)) {
    if (key === "userInput") continue;
    if (/\bclientes?\b/i.test(text)) {
      assert.doesNotMatch(m[key], /\bclientes?\b/i, key);
      assert.doesNotMatch(f[key], /\bclientes?\b/i, key);
    }
    // What agrees with the word in another part of the phrase is not seen by whoever changes the word.
    if (text !== f[key]) assert.doesNotMatch(f[key], /\b(?:alguno|ninguno|los que|enlazado|lo comparte)\b/i, key);
    if (text !== m[key] || text !== f[key]) lines.push(`| ${key} | ${m[key]} | ${f[key]} |`);
  }
  assert.ok(lines.length > 65);
  if (process.env.OIKSYS_WORDS_PREVIEW) await writeFile(process.env.OIKSYS_WORDS_PREVIEW, lines.join("\n") + "\n");
});

test("every text of ours written with the word agrees with it, also the ones that are hardly ever seen", async () => {
  // The files whose texts get the word, read as they are written: what a page shows only once in a while is here too.
  const files = [...(await readdir("public/_frame/v1")).filter(file => /^es.*\.js$/.test(file)).map(file => "public/_frame/v1/" + file), ...(await readdir("content", { recursive: true })).filter(file => /\.(?:json|md)$/.test(file)).map(file => "content/" + file),
    ...["admin-settings", "connect.es", "es", "modules", "person-menu.es", "render-frame-sheets"].map(file => `src/${file}.mjs`), "deploy/example/app-pages.es.mjs", "deploy/appointments/server/es.mjs", "deploy/campaigns/server/es.mjs", "deploy/adverts/server/es.mjs", "deploy/server/way-out/es.mjs"];
  const texts = new Set();
  for (const file of files) for (const [, , inside] of (await readFile(file, "utf8")).replace(/^\s*\/\/.*$/gm, "").matchAll(file.endsWith(".md") ? /()(.+)/g : /(["'`])((?:\\.|(?!\1)[^\\])*)\1/g))
    for (const text of inside.split(/\$\{[^}]*\}/)) if (/(?<![\w./-])clientes?(?![\w./:-])/i.test(text) && /\s/.test(text.trim())) {
        texts.add(text);
      }
  assert.ok(texts.size > 90, `${texts.size} texts`);
  for (const noun of [{ singular: "aula", plural: "aulas", gender: "f" }, { singular: "obra", plural: "obras", gender: "f" }, { singular: "inquilino", plural: "inquilinos", gender: "m" }]) {
    const wrong = disagrees(noun);
    assert.deepEqual([...texts].map(text => clientText(text, noun)).filter(wrong), [], noun.plural);
  }
});

test("a masculine word that stands alone names something else, and not the clients: «Obra: Todas»", async t => {
  // The pages read with a feminine noun: what was not written with `agree` is left in the masculine.
  const dir = await installed(t, { clientNoun: community }), found = JSON.parse(await run(dir, "--input-type=module", "-e", `
    import { agree, clientText, invited, phrase } from "./public/_frame/v1/client-words.js";
    import { CLIENT_NOUN } from "./src/installation.mjs";
    import { known, standsAlone, textsOf } from "./test-support/agreement.mjs";
    globalThis.oiksysWords = { clientText, phrase, agree, invited };
    const files = ["public/_frame/v1/es.js", "public/_frame/v1/es-work.js", "public/_frame/v1/es-help.js", "public/_frame/v1/es-context.js", "public/_frame/v1/es-requests.js", "public/_frame/v1/es-admin.js", "public/_frame/v1/es-profile.js", "src/person-menu.es.mjs", "deploy/appointments/server/es.mjs", "deploy/campaigns/server/es.mjs", "deploy/adverts/server/es.mjs", "deploy/server/way-out/es.mjs"], found = { read: 0, left: [] };
    for (const file of files) {
      const { default: all } = await import("./" + file);
      // Each page has its part of the catalogue. The ones that never speak of the clients are not looked at.
      for (const [part, value] of Object.entries(typeof all === "function" ? { menu: all(CLIENT_NOUN) } : all)) {
        const texts = textsOf(value, part);
        if (!texts.some(([, text]) => /comunidad|cliente/i.test(text))) continue;
        found.read += texts.length;
        for (const [place, text] of texts) if (standsAlone(text) && !known(place + ": " + text)) found.left.push(file + " " + place + ": " + text);
      }
    }
    console.log(JSON.stringify(found));
  `));
  assert.deepEqual(found.left, []);
  assert.ok(found.read > 700, `${found.read} texts`);
  // The three that were wrong, as they were.
  for (const text of ["Todos", "Ver todos", "Las cifras no lo incluyen."]) assert.ok(standsAlone(text) && !known(text), text);
  const written = textsOf((names) => `Las cifras no ${names.length === 1 ? "lo incluyen" : "los incluyen"}.`);
  assert.ok(written.some(([, text]) => standsAlone(text)), JSON.stringify(written));
});

test("what the company writes is read letter by letter, whatever its word: its name, its addresses, its roles and its news", async t => {
  const dirs = {}, files = {};
  let written;
  for (const [name, noun] of [["plain", undefined], ["worded", { singular: "obra", plural: "obras", gender: "f" }]]) {
    const dir = dirs[name] = await tempDir(t, "letter-by-letter-");
    await cp("deploy/example", dir, { recursive: true });
    const own = await ownWords(dir);
    written = own.written;
    Object.assign(own.site.installation, { clientNoun: noun });
    await writeFile(join(dir, "site.json"), JSON.stringify(own.site));
    await run(dir, "deploy/server/build-site.mjs", join(dir, "dist"));
    files[name] = (await readdir(join(dir, "dist"), { recursive: true })).filter(file => /\.(?:html|js|json|webmanifest|css|txt|md)$/.test(file)).sort();
  }
  assert.deepEqual(files.worded, files.plain);
  const icon = JSON.parse(await readFile(join(dirs.worded, "dist/manifest.webmanifest"), "utf8"));
  assert.equal(icon.description, "Lo que te espera y tus obras, en tu ordenador y en tu móvil.");
  const found = new Set();
  for (const file of files.plain) {
    const [plain, worded] = await Promise.all(["plain", "worded"].map(name => readFile(join(dirs[name], "dist", file), "utf8")));
    // The texts of these are put together in the browser: they are looked at below.
    if (/client-words\.js/.test(worded) && file.endsWith(".js")) continue;
    for (const own of written) {
      const [was, is] = [plain, worded].map(text => text.split(own).length - 1);
      assert.ok(is >= was, `${file}: «${own}» is read ${is} times of ${was}`);
      if (was) found.add(own);
    }
    assert.doesNotMatch(worded, /[\w-]\.obras?\.|obras?\.example|la obra azul|\{(?:company|COMPANY|marca|MARCA)\}/i, file);
  }
  for (const own of ["El Cliente Azul", "https://portal.cliente.example"]) assert.ok(found.has(own), own);
  assert.ok(found.size > 6, [...found].join("\n"));
  // In the browser the word is put when the page asks for its texts, and the name goes in after it.
  const T = (await import(join(dirs.worded, "dist/_frame/v1/es.js"))).default, left = [];
  assert.deepEqual([T.frame.themes.company, T.search.groups.clientes], ["El Cliente Azul", "Obras"]);
  assert.match(T.guestPage.closed.text, /a tu contacto en El Cliente Azul\./);
  for (const file of files.worded.filter(one => /^_frame\/v1\/es[^/]*\.js$/.test(one)))
    (function look(value, at) {
      if (["string", "function"].includes(typeof value)) { if (/\{(?:company|COMPANY|marca|MARCA)\}|la obra azul/i.test(String(value))) left.push(at); }
      else for (const [key, one] of Object.entries(value ?? {})) look(one, `${at}.${key}`);
    })((await import(join(dirs.worded, "dist", file))).default, file);
  assert.deepEqual(left, []);
});
