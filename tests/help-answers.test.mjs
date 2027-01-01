// Every answer of Ayuda, followed as somebody would who has just read it: what it names is there, where it says, and with
// that name. In a company with every application, in one with a single tool and in one that has just been installed; for
// who administers and for who does not; on a computer and on a phone. An answer with nobody to follow it here fails.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";
import { chromium } from "playwright-core";
import T from "../public/_frame/v1/es-help.js";
import { startCompany } from "../test-support/start-company.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const HELP = "/next/guias/", HOME = "/next/", ALL = "/next/todo/", PROFILE = "/next/perfil/", CLIENTS = "/next/clientes/", ADMIN = "/equipo/";
const COMPANIES = { agency: ["admin", "paid"], workshop: ["admin", "carpentry"], "new-company": ["admin", "member"] };
// Controls of the browser itself.
const OUTSIDE = ["Añadir a pantalla de inicio", "Añadir", "Instalar aplicación", "Instalar", "Archivo", "Añadir al Dock"];
const personMark = async page => await page.locator("[data-ok-who]:visible summary img").count() ? "tu foto" : "tus iniciales";
// Of the application itself, by its guide: its own screens, and the space of the company there.
const THEIRS = { "app-plane": ["ejemplo", "Elementos de trabajo"], "app-vault": ["Accediendo a", "Autoalojado"] };
// Of a page that only comes later: the one where the program of the agent asks for a yes, which the terminal opens; and
// what the sheet of somebody says once they have been taken out, which tests/departures-page.test.mjs follows.
const LATER = { agente: ["Conectar", "Desconectar", "Permitir", "Leer", "Preparar cambios", "Cortar mi agente"], baja: ["Ya está fuera"] };

/** What a person has to find to follow each answer. `s`: { page, go, see, person, also, found, wide, said }: `see` notes
 * the name it finds, and `also` follows another answer that this one goes through, once for each person. `own` opens the
 * answer at its own address, as a link to it does: for the ones that wait until the session says whose they are. */
const FOLLOW = {
  "primer-dia": async (s) => { await s.also("inicio"); await s.also("falta"); await s.go(PROFILE); await s.page.getByRole("link", { name: "Qué puedes ver y por qué" }).waitFor(); },
  sitios: async (s) => {
    await s.also("inicio");
    await s.go(CLIENTS);
    const one = s.page.locator("[data-client-row] a").first();
    // The day a company is installed there is none yet, and the page says so.
    if (await Promise.race([one.waitFor().then(() => true), s.page.getByText("Todavía no").first().waitFor().then(() => false)])) {
      // Enter goes straight to the client. A click on a computer only selects the preview.
      await one.press("Enter");
      await s.page.locator("#ok-client-title").waitFor();
    }
    // What is known of a client is written in OikSys, and comes from no application.
    const given = s.page.locator('[data-block]:not([data-block="context"])');
    if (/venga de la aplicación/.test(s.said)) await given.first().waitFor();
    else { await s.page.waitForLoadState("networkidle"); assert.equal(await given.count(), 0, "it has applications, and the answer does not say so"); }
    await s.also("falta");
    await s.also("aspecto");
    for (const name of ["Mi perfil", "Salir"]) await s.page.locator(".ok-who-menu:visible").getByText(name, { exact: true }).waitFor();
  },
  buscar: async (s) => {
    // The box is in the bar of every page. In Inicio what comes late takes the focus from it here, because openOn() presses it.
    await s.go(HELP);
    const box = s.page.locator("[data-ok-search-input]");
    if (s.wide) {
      await s.see("Buscar", s.page.locator(".ok-search-open"));
      await s.page.keyboard.press("/");
      await box.waitFor();
      s.found.add("/");
      await s.page.keyboard.press("Escape");
      await box.waitFor({ state: "hidden" });
      await s.page.keyboard.press("Control+k");
    }
    else await s.see("Buscar", s.page.locator(".ok-bar .ok-search-open:visible"), true);
    await s.page.waitForFunction(() => document.activeElement?.getAttribute("role") === "combobox");
    await box.fill("perf");
    await s.page.getByRole("option", { name: /^Mi perfil/ }).first().click();
    await s.page.waitForURL((url) => url.pathname === PROFILE);
  },
  falta: async (s) => {
    await s.go(HOME);
    // The name the answer gives is the one of the menu on this screen.
    assert.match(s.said, /Aplicaciones/);
    await s.see("Aplicaciones", s.page.locator("nav:visible").getByRole("link", { name: "Aplicaciones", exact: true }), true);
    await s.page.locator(".ok-all").waitFor();
    if (/Dátelo en Administración/.test(s.said)) { await s.page.locator("[data-ok-who]:visible summary").click(); await s.page.locator(".ok-who-menu:visible").getByRole("link", { name: /^Administración/ }).click(); await s.person(); }
  },
  problema: async (s) => {
    await s.go(HELP);
    assert.ok(s.said.includes(`Pulsa ${await personMark(s.page)}, arriba, y elige «Contar un problema»`));
    await s.page.locator("[data-ok-who]:visible summary").click();
    await s.see("Contar un problema", s.page.locator(".ok-who-menu:visible").getByRole("link", { name: /^Contar un problema/ }), true);
    await s.page.getByLabel("Qué ha pasado").waitFor();
    if (/«Enviar»/.test(s.said)) await s.see("Enviar", s.page.getByRole("button", { name: "Enviar", exact: true }));
    await s.page.keyboard.press("Escape");
    await s.see("Problemas", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Problemas/ }));
    if (/en Inicio/.test(s.said)) await s.also("inicio");
  },
  pedir: async (s) => {
    await s.go(`${HELP}?abrir=pedir`);
    await s.see(T.toolForm.open, s.page.getByRole("button", { name: T.toolForm.open }), true);
    for (const label of [T.toolForm.title, T.toolForm.body]) await s.page.getByLabel(label).first().waitFor();
    await s.go(HELP);
    await s.see("Problemas", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Problemas/ }));
    if (/en Inicio/.test(s.said)) await s.also("inicio");
  },
  iphone: async (s) => {
    await s.go(HOME);
    const found = await s.page.evaluate(async () => { const from = document.querySelector("link[rel=manifest]").href, { icons, display } = await (await fetch(from)).json(); return { display, icons: await Promise.all(icons.map(async ({ src }) => (await fetch(new URL(src, from))).status)), apple: (await fetch(document.querySelector("link[rel=apple-touch-icon]").href)).status }; });
    assert.deepEqual([found.display, found.apple, [...new Set(found.icons)]], ["standalone", 200, [200]]);
  },
  android: (s) => FOLLOW.iphone(s),
  ordenador: (s) => FOLLOW.iphone(s),
  inicio: async (s) => {
    await s.go(HOME);
    // Whoever has nothing waiting has nothing to leave for later.
    if (await s.page.locator(".ok-turn").count()) await s.see("Más tarde", s.page.locator(".ok-lead-do").getByRole("button", { name: /^Más tarde/ })); else s.found.add("Más tarde");
    // On a computer, the bell of the bar.
    await s.see("Avisos", s.page.locator('[data-ok-view="arrived"]:visible'), true);
    if (/«Visto»/.test(s.said)) await s.page.locator('.ok-turn[data-key^="agents:"] .ok-row-main').first().click();
    if (/«Visto»/.test(s.said)) await s.see("Visto", s.page.getByRole("button", { name: /^Visto/ }).first());
  },
  herramienta: async (s) => {
    await s.also("falta");
    await s.go(ALL);
    const group = s.page.locator("section, .ok-all-group", { has: s.page.getByRole("heading", { name: "Herramientas del equipo" }) }).last();
    await s.see("Herramientas del equipo", group.getByRole("heading", { name: "Herramientas del equipo" }));
    await group.getByRole("link").first().click();
    await s.page.waitForURL((url) => url.pathname.startsWith("/m/") || url.pathname.startsWith("/next/"));
  },
  crear: async (s) => {
    await s.go(`${HELP}?abrir=crear`);
    await s.page.locator(".ok-panel-title").waitFor();
    const kit = s.page.getByRole("link", { name: "Abrir el kit" });
    if (/carpeta «devkit»/.test(s.said)) { assert.equal(await kit.count(), 0); assert.ok(existsSync(new URL("../devkit/README.md", import.meta.url))); s.found.add("devkit"); }
    else assert.match(await kit.getAttribute("href"), /^https:/);
    await s.also("falta");
  },
  aspecto: async (s) => {
    await s.go(PROFILE);
    const who = s.page.locator("[data-ok-who]:visible summary");
    assert.equal(await who.locator(".ok-who-name").isVisible(), false);
    assert.ok(s.said.includes(`Pulsa ${await personMark(s.page)}, arriba a la derecha`));
    await who.click();
    for (const name of ["Claro", "Oscuro"]) await s.see(name, s.page.locator(".ok-who-menu:visible").getByRole("button", { name }));
  },
  menu: async (s) => { await s.own(); await s.go(PROFILE); await s.see("Qué puedes ver y por qué", s.page.locator("[data-part=permisos]"), true); },
  "cuenta-plane": async (s) => { await s.go(HOME); await s.see("Conectar", s.page.getByRole("link", { name: "Conectar" })); },
  agente: async (s) => {
    const lead = (await s.own()).getByRole("link", { name: "Abrir Tu agente" });
    await lead.click();
    await s.page.waitForURL((url) => url.pathname === PROFILE);
    // Its part of Mi perfil is open, with the programs to choose from and the line to copy.
    const part = s.page.getByRole("region", { name: "Tu agente" });
    await s.see("Tu agente", part);
    // On a phone the instructions send the person to their computer. Follow them there too.
    const size = s.page.viewportSize();
    if (!s.wide) {
      await part.getByText("Se conecta desde el ordenador donde lo usas.", { exact: false }).waitFor();
      assert.match(s.said, /en el ordenador donde usas el programa/);
      await s.page.setViewportSize({ width: 1440, height: 900 });
    }
    try {
      await s.see("Descargar para Claude", part.getByRole("link", { name: "Descargar para Claude" }));
      if (/«Ver los pasos»/.test(s.said)) await s.see("Ver los pasos", part.getByRole("link", { name: "Ver los pasos" }));
      await s.see("Ver la línea", part.getByRole("button", { name: "Ver la línea" }), true);
      await s.see("Copiar", part.getByRole("button", { name: "Copiar" }));
      await s.see("Ver si ya está conectado", part.getByRole("button", { name: "Ver si ya está conectado" }));
    } finally { if (!s.wide) await s.page.setViewportSize(size); }
  },
  clave: async (s) => {
    await s.own();
    await s.go(PROFILE);
    await s.see("Claves de acceso", s.page.locator("[data-part=claves]"), true);
    // To enter again is asked only when it is needed.
    await s.page.route("**/api/bff/v1/personal-tokens", (route) => route.request().method() === "POST" ? route.fulfill({ status: 403, json: { error: { code: "reauth_required" } } }) : route.fallback());
    await s.see("Crear clave", s.page.locator(".ok-panel").getByRole("button", { name: "Crear clave" }), true);
    await s.see("Volver a entrar", s.page.getByRole("link", { name: "Volver a entrar" }));
  },
  // The link is sent from the server, and nothing here does it: it is said as the installer does it (docs/install.md).
  entrar: async (s) => {
    assert.match(await readFile(new URL("../docs/install.md", import.meta.url), "utf8"), /recovery links expire in 24 hours and work once/);
    assert.match(s.said, /Sirve una vez, durante 24 horas/);
  },
  alta: async (s) => {
    await s.go(CLIENTS);
    const add = s.page.getByRole("button", { name: "Nuevo cliente", exact: true });
    const { x, y } = await add.evaluate((one) => { const { right, top } = one.getBoundingClientRect(); return { x: right / innerWidth, y: top / innerHeight }; });
    // Beside the search on a computer and just below it on a phone.
    assert.ok(s.wide ? x > 0.7 && y < 0.25 : y < 0.4, "at the top of the list");
    assert.equal(await add.locator("svg").count(), 1, "with its +");
    await s.see("Nuevo cliente", add, true);
    await s.see("Crear cliente", s.page.getByRole("button", { name: /^Crear cliente/ }));
    await s.go(ADMIN);
    await s.person();
  },
  "sin-cliente": async (s) => { await s.go(CLIENTS); await s.page.locator("main").waitFor(); assert.equal(await s.page.getByRole("button", { name: "Nuevo cliente", exact: true }).count(), 0, "whoever has the button reads the other one"); },
  // Each client is a button of the page of a person: pressed, it asks. Nobody gains or loses one here.
  reparto: async (s) => {
    await (await s.own()).locator(`a[href$="${ADMIN}"]`).click();
    await s.page.locator(".adp-row").first().waitFor();
    const people = await s.page.locator(".adp-group", { hasText: "Equipo" }).locator("+ ul > li").locator(".ok-row-main").evaluateAll((all) => all.map((one) => new URL(one.href).search));
    const wanted = new Map([["Quitárselo", ".adp-tile:not([data-none])"], ["Dárselo", ".adp-tile[data-none]"]]);
    for (const search of people) {
      await s.go(ADMIN + search);
      const list = s.page.locator(".adp-its").getByRole("button", { name: "Cambiar la lista" });
      if (!await list.waitFor({ timeout: 5000 }).then(() => true, () => false)) continue;
      for (const [name, tile] of wanted) if (await s.page.locator(tile).count()) {
        await s.page.locator(tile).first().click();
        await s.see(name, s.page.locator(".adp-mini").getByRole("button", { name: new RegExp(`^${name.replace("selo", "[st]elo")}$`) }));
        await s.page.keyboard.press("Escape");
        wanted.delete(name);
      }
      if (!s.found.has("Cambiar la lista")) {
        await s.see("Cambiar la lista", list, true);
        await s.see("Guardar", s.page.locator(".ok-ask").getByRole("button", { name: "Guardar", exact: true }));
        await s.page.keyboard.press("Escape");
      }
      if (!wanted.size) break;
    }
    // Where everybody has every client, or there is none yet, one of the two has nobody to be asked of.
    for (const name of wanted.keys()) s.found.add(name);
  },
  // Nobody is taken out here: the companies are the ones of every other answer. It gets as far as the question, and says no.
  baja: async (s) => {
    await (await s.own()).locator(`a[href$="${ADMIN}"]`).click();
    await s.see("Aplicaciones", s.page.locator(".ok-views").getByRole("link", { name: "Aplicaciones" }));
    // Somebody else of the team who can be taken out: nobody takes themselves out, nor an owner (mayDo, admin-model.js).
    // Each one is opened at their own address, because on a phone the open one takes the whole page.
    await s.page.locator(".adp-row").first().waitFor();
    const others = await s.page.locator(".adp-group", { hasText: "Equipo" }).locator("+ ul > li").filter({ hasNotText: /\btú\b/ }).locator(".ok-row-main").evaluateAll((all) => all.map((one) => new URL(one.href).search));
    const role = s.page.getByRole("button", { name: "Cambiar su puesto" }), off = s.page.getByRole("button", { name: "Se va de la empresa" });
    let offered = false;
    for (const search of others) {
      await s.go(ADMIN + search);
      // What may be done with them is drawn at once: with the first of its buttons there, the rest are too.
      if (await role.waitFor({ timeout: 5000 }).then(() => true, () => false) && await off.count()) { offered = true; break; }
    }
    assert.ok(offered, "nobody of the team can be taken out here");
    await s.see("Se va de la empresa", off, true);
    for (const text of ["Se cierra al pulsar", "Sigue abierto hasta que alguien se lo quite"]) await s.page.getByText(text).waitFor();
    await s.see("Quitarle el acceso", s.page.getByRole("button", { name: "Quitarle el acceso" }));
    await s.page.getByRole("button", { name: "Ahora no" }).click();
  },
  rol: (s) => FOLLOW.persona(s),
  persona: async (s) => {
    await (await s.own()).locator(`a[href$="${ADMIN}"]`).click();
    await s.page.locator(".adm-row .ok-row-main").first().waitFor();
    const invite = s.page.locator(".adp-put").getByRole("button", { name: "Invitar", exact: true });
    if (/«Invitar»/.test(s.said)) {
      // As far as the invitation, which nobody sends here.
      await s.see("Invitar", invite, true);
      const ask = s.page.locator(".ok-ask");
      for (const label of ["Nombre", "Correo"]) await ask.getByLabel(label, { exact: true }).waitFor();
      await s.see("Enviar invitación", ask.getByRole("button", { name: "Enviar invitación" }));
      await ask.getByRole("button", { name: "Cancelar" }).click();
    } else { await s.page.waitForLoadState("networkidle"); assert.equal(await invite.count(), 0); }
    await s.person();
    // In a company of one person, it is their own page.
    await s.see("Cambiar su puesto", s.page.getByRole("button", { name: /^Cambiar (?:su|tu) puesto$/ }));
  },
  // Of the applications, the one whose steps name a button of its own page here.
};
/** The guides and the applications of the installation: what they name of Inicio is there too. */
const guide = async (s) => { if (/«(?:Te toca|Avisos)»/.test(s.said)) await s.also("inicio"); };

const running = {};
// What makes the account of Plane not connected is of the whole example: that agency is another one.
before(async () => { await Promise.all([...Object.keys(COMPANIES), "agency-apart"].map(async (name) => { running[name] = await startCompany(name.replace(/-apart$/, "")); })); });
after(() => Promise.all(Object.values(running).map((one) => one.close())));

for (const { name, wide, launch, context } of browsers().filter(({ name }) => name.startsWith(chromium.name()))) {
  describe(name, { skip: launch ? false : "the engine is not installed", concurrency: 6 }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    /** `change`: what is different before anything is opened. `only`: the answers looked at, when it is not all of them. */
    const follow = (title, company, role, { change = () => {}, enter = "", only = null, least }) => test(title, { timeout: 240_000 }, (t) => openOn(t, { browser, context, origin: running[company].address, path: `${HOME}?rol=${role}${enter}`, ready: "main" }, async ({ page, origin }) => {
      page.setDefaultTimeout(12_000);
      await change(page);
      // With the machine busy the server may write a page without the tools, and says so: that one is not the page looked at here.
      const lacking = () => page.evaluate(() => JSON.parse(document.querySelector("#ok-data")?.textContent ?? "{}").partial?.length > 0);
      const go = async (path) => { let left = 6; do await page.goto(origin + path); while (--left && await lacking()); };
      await go(HELP);
      // Some answers wait for the session, and the page says when the list is whole.
      await page.locator(".ok-list-area:not([aria-busy])").waitFor();
      const ids = await page.locator(".ok-row-main").evaluateAll((all) => all.map((one) => new URL(one.href).searchParams.get("abrir")));
      assert.ok(ids.length >= least, `${ids.length} answers`);
      // First they are read, all in the same page, as going back and forward opens them; and then each one is followed.
      const answers = [], followed = new Map(), wrong = [];
      for (const id of ids.filter((one) => !only || only.includes(one))) {
        await page.evaluate((search) => { history.pushState(null, "", search); dispatchEvent(new PopStateEvent("popstate")); }, `?abrir=${id}`);
        const panel = page.locator(".ok-panel");
        await panel.locator(".ok-panel-title").waitFor();
        answers.push({ id, title: await panel.locator(".ok-panel-title").innerText(), said: (await panel.innerText()).replace(/\s+/g, " "), leads: await panel.locator(".ok-panel-do a").evaluateAll((all) => all.map((one) => one.href)) });
      }
      assert.equal(new Set(answers.map(({ said }) => said)).size, answers.length, "each one was open when it was read");
      // Its buttons open something.
      await Promise.all([...new Set(answers.flatMap(({ leads }) => leads))].filter((href) => new URL(href).origin === origin).map(async (href) => { const { status } = await page.evaluate(async (to) => ({ status: (await fetch(to)).status }), href); if (status !== 200) wrong.push(`${href}: ${status}`); }));
      for (const { id, said } of answers) try {
        const found = new Set(), tools = (names, which) => {
          const see = async (text, where = page.getByRole("heading", { name: text, exact: true }), press = false) => { await where.first().waitFor(); names.add(text); if (press) await where.first().click(); };
          const own = async () => { await go(`${HELP}?abrir=${which}`); const panel = page.locator(".ok-panel"); await panel.locator(".ok-panel-title", { hasText: answers.find((one) => one.id === which).title }).waitFor(); return panel; };
          // A related answer must be followed using its own instructions.
          return { page, go, wide, said: answers.find(one => one.id === which)?.said ?? said, see, own, found: names,
            person: async () => { await page.locator(".adp-group", { hasText: "Equipo" }).locator("+ ul .ok-row-main").first().click(); await see("Cambiar", page.locator(".adp-opens").getByRole("button", { name: /^Cambiar/ })); },
            also: async (other) => { if (!followed.has(other)) { const seen = new Set(); await FOLLOW[other](tools(seen, other)); followed.set(other, seen); } for (const name of followed.get(other)) names.add(name); } };
        };
        assert.ok(FOLLOW[id] || !Object.hasOwn(T.answers, id), `nobody follows «${id}» here`);
        await (FOLLOW[id] ?? guide)(tools(found, id));
        const named = [...said.matchAll(/«([^»]+)»/g)].map(([, one]) => one).filter((one) => ![...OUTSIDE, ...(THEIRS[id] ?? []), ...(LATER[id] ?? [])].includes(one));
        assert.deepEqual([...new Set(named)].filter((one) => !found.has(one)), [], "it names what nobody has looked for");
        // All of them are followed, also after one that fails: who corrects them sees them together.
      } catch (error) { wrong.push(`«${id}»: ${error.message}`); t.diagnostic(wrong.at(-1)); }
      assert.deepEqual(wrong, []);
      if (only) assert.deepEqual(only.filter((one) => !ids.includes(one)), [], "the ones asked for are there");
    }));

    for (const [company, roles] of Object.entries(COMPANIES)) for (const role of roles) follow(`${company}, ${role}: each answer leads to what it names`, company, role, { least: { agency: 30, workshop: 9, "new-company": 7 }[company] });

    // Two answers are only for whoever has what they speak of, and the example does not have it.
    follow("with the tokens on, Mi perfil has the part the answer sends to", "agency", "paid", { least: 30, only: ["clave"], change: async (page) => {
      await page.route("**/auth/session", async (route) => { const answer = await route.fetch(), own = await answer.json(); await route.fulfill({ response: answer, json: { ...own, capabilities: { ...own.capabilities, personal_tokens: true } } }); });
      await page.route("**/api/bff/v1/personal-tokens*", (route) => route.fulfill({ json: { tokens: [], audit: [], tokens_next: null, audit_next: null } }));
    } });
    follow("whoever has not connected their account of Plane finds the button", "agency-apart", "accounts", { least: 20, enter: "&vinculo=falta", only: ["cuenta-plane"] });
  });
}
