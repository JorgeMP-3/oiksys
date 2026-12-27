// Every answer of Ayuda, followed as somebody would who has just read it: what it names is there, where it says, and with
// that name. In a company with every application, in one with a single tool and in one that has just been installed; for
// who administers and for who does not; on a computer and on a phone. An answer with nobody to follow it here fails.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { chromium } from "playwright-core";
import T from "../public/_frame/v1/es-help.js";
import { startCompany } from "../test-support/start-company.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const HELP = "/next/guias/", HOME = "/next/", ALL = "/next/todo/", PROFILE = "/next/perfil/", CLIENTS = "/next/clientes/", ADMIN = "/equipo/";
const COMPANIES = { agency: ["admin", "paid"], workshop: ["admin", "carpentry"], "new-company": ["admin", "member"] };
// Of the browser of the phone, and not of a page.
const OUTSIDE = ["Añadir a pantalla de inicio", "Añadir", "Instalar aplicación"];

/** What a person has to find to follow each answer. `s`: { page, go, see, tab, also, found, wide, said }: `see` notes
 * the name it finds, and `also` follows another answer that this one goes through, once for each person. */
const FOLLOW = {
  "primer-dia": async (s) => { await s.also("inicio"); await s.also("falta"); await s.go(PROFILE); await s.see("Lo que puedes ver y hacer"); },
  sitios: async (s) => {
    await s.also("inicio");
    await s.go(CLIENTS);
    const one = s.page.locator(".ok-row-main").first();
    // The day a company is installed there is none yet, and the page says so.
    if (await Promise.race([one.waitFor().then(() => true), s.page.getByText("Todavía no").first().waitFor().then(() => false)])) await one.click();
    if (/venga de la aplicación/.test(s.said)) await s.page.locator("[data-block]").first().waitFor();
    else { await s.page.waitForLoadState("networkidle"); assert.equal(await s.page.locator("[data-block]").count(), 0, "it has applications, and the answer does not say so"); }
    await s.also("falta");
    await s.also("aspecto");
    for (const name of ["Mi perfil", "Salir"]) await s.page.locator(".ok-who-menu:visible").getByText(name, { exact: true }).waitFor();
  },
  buscar: async (s) => {
    await s.go(HOME);
    const box = s.page.getByRole("combobox");
    if (s.wide) { await s.see("Buscar", s.page.getByPlaceholder("Buscar", { exact: true })); await s.page.keyboard.press("Control+k"); }
    else await s.page.locator(".ok-search-open:visible").click();
    await s.page.waitForFunction(() => document.activeElement?.getAttribute("role") === "combobox");
    await box.fill("perf");
    await s.page.getByRole("option", { name: /^Mi perfil/ }).first().click();
    await s.page.waitForURL((url) => url.pathname === PROFILE);
  },
  falta: async (s) => {
    await s.go(HOME);
    // The name the answer gives is the one of the menu on this screen.
    if (s.wide) assert.match(s.said, /Menú completo/); else assert.match(s.said, /«Menú»/);
    await s.see(s.wide ? "Menú completo" : "Menú", s.page.locator("nav:visible").getByRole("link", { name: s.wide ? "Menú completo" : "Menú", exact: true }), true);
    await s.page.getByRole("heading", { level: 1, name: "Menú completo" }).waitFor();
    if (/Dátelo en Administración/.test(s.said)) { await s.page.locator("main").getByRole("link", { name: /^Administración/ }).click(); await s.tab("Permisos"); }
  },
  problema: async (s) => {
    await s.go(HELP);
    const tell = s.page.locator("[data-ok-action]:visible");
    // On a phone it is only its icon, the «+» that the step speaks of.
    assert.ok(await tell.locator("svg").isVisible());
    assert.equal(await tell.locator("span").evaluate((one) => one.getBoundingClientRect().width > 1), s.wide);
    s.found.add("+");
    await s.see("Contar un problema", s.page.getByRole("button", { name: "Contar un problema" }).and(tell), true);
    await s.page.getByLabel("Qué ha pasado").waitFor();
    await s.page.keyboard.press("Escape");
    await s.see("Problemas", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Problemas/ }));
  },
  pedir: async (s) => {
    await s.go(`${HELP}?abrir=pedir`);
    await s.page.getByRole("button", { name: T.toolForm.open }).click();
    for (const label of [T.toolForm.title, T.toolForm.body]) await s.page.getByLabel(label).first().waitFor();
    await s.go(HELP);
    await s.see("Problemas", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Problemas/ }));
  },
  iphone: async (s) => {
    const found = await s.page.evaluate(async () => { const from = document.querySelector("link[rel=manifest]").href, { icons, display } = await (await fetch(from)).json(); return { display, icons: await Promise.all(icons.map(async ({ src }) => (await fetch(new URL(src, from))).status)), apple: (await fetch(document.querySelector("link[rel=apple-touch-icon]").href)).status }; });
    assert.deepEqual([found.display, found.apple, [...new Set(found.icons)]], ["standalone", 200, [200]]);
  },
  android: (s) => FOLLOW.iphone(s),
  interfaz: async (s) => {
    await s.also("inicio");
    await s.go(HELP);
    await s.page.locator(".ok-views:visible").getByRole("link", { name: "Guías" }).waitFor();
    assert.equal(await s.page.locator(".ok-views:visible").getByRole("link", { name: /^Novedades/ }).count(), /noticias/.test(s.said) ? 1 : 0);
    await s.also("falta");
  },
  inicio: async (s) => {
    await s.go(HOME);
    await s.see("Te toca", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Te toca/ }));
    await s.see("Avisos", s.page.locator(".ok-views:visible").getByRole("link", { name: /^Avisos/ }), true);
    if (/«Visto»/.test(s.said)) await s.see("Visto", s.page.getByRole("button", { name: /^Visto/ }).first());
  },
  aprobar: async (s) => {
    await s.go(HOME);
    await s.page.getByRole("button", { name: /^Revisar: / }).first().click();
    await s.see("Aprobar", s.page.locator(".ok-panel").getByRole("button", { name: /^Aprobar/ }), true);
    await s.page.locator("dialog[open]").getByText("Se guarda tu nombre").waitFor();
    await s.page.locator("dialog[open]").getByRole("button", { name: "Aprobar" }).waitFor();
  },
  cliente: async (s) => { await s.go(CLIENTS); await s.page.locator(".ok-row-main").first().click(); await s.see("Abrir", s.page.locator("[data-block] header a").first()); },
  herramienta: async (s) => {
    await s.also("falta");
    await s.go(ALL);
    const group = s.page.locator("section, .ok-all-group", { has: s.page.getByRole("heading", { name: "Herramientas del equipo" }) }).last();
    await s.see("Herramientas del equipo", group.getByRole("heading", { name: "Herramientas del equipo" }));
    await group.getByRole("link").first().click();
    await s.page.waitForURL((url) => url.pathname.startsWith("/m/") || url.pathname.startsWith("/next/"));
  },
  crear: async (s) => {
    const kit = s.page.getByRole("link", { name: "Abrir el kit" });
    if (/carpeta «devkit»/.test(s.said)) { assert.equal(await kit.count(), 0); assert.ok(existsSync(new URL("../devkit/README.md", import.meta.url))); s.found.add("devkit"); }
    else assert.match(await kit.getAttribute("href"), /^https:/);
    await s.also("falta");
  },
  aspecto: async (s) => {
    await s.go(HOME);
    const who = s.page.locator("[data-ok-who]:visible summary");
    // A phone shows the initials, and not the name.
    assert.equal(await who.locator(".ok-who-name").isVisible(), s.wide);
    assert.match(s.said, s.wide ? /tu nombre/ : /tus iniciales/);
    await who.click();
    for (const name of ["Claro", "Oscuro"]) await s.see(name, s.page.locator(".ok-who-menu:visible").getByRole("button", { name }));
  },
  menu: async (s) => { await s.also("falta"); await s.go(PROFILE); await s.see("Mi vista"); await s.page.getByRole("button", { name: "Nueva vista" }).waitFor(); },
  "cuenta-plane": async (s) => { await s.go(HOME); await s.see("Conectar", s.page.getByRole("link", { name: "Conectar" })); },
  clave: async (s) => {
    await s.go(PROFILE);
    await s.see("Datos reales para herramientas");
    await s.see("Crear token de 8 horas", s.page.getByRole("button", { name: "Crear token de 8 horas" }));
    await s.see("Volver a identificarme", s.page.getByRole("link", { name: "Volver a identificarme" }));
  },
  alta: async (s) => {
    await s.go(CLIENTS);
    const add = s.page.locator("[data-ok-action]:visible"), { x, y } = await add.evaluate((one) => { const { right, top } = one.getBoundingClientRect(); return { x: right / innerWidth, y: top / innerHeight }; });
    assert.ok(x > 0.8 && y < 0.25, "at the top, on the right");
    await add.click();
    await s.page.getByLabel("Nombre del cliente").waitFor();
    await s.go(ADMIN);
    await s.tab("Permisos");
  },
  rol: (s) => FOLLOW.persona(s),
  persona: async (s) => {
    await s.go(`${ADMIN}#altas`);
    await s.see("Altas y bajas", s.page.getByRole("tab", { name: "Altas y bajas" }).first());
    await s.page.getByLabel(/^Rol de /).first().waitFor();
    await s.page.waitForLoadState("networkidle");
    assert.equal(await s.page.getByRole("button", { name: "Invitar", exact: true }).count(), /invítala/.test(s.said) ? 1 : 0);
    await s.tab("Permisos");
  },
};
/** The guides and the applications of the installation: their page is there, and what they name of Inicio too. */
const guide = async (s) => { const whole = s.page.getByRole("link", { name: "Guía completa" }); if (await whole.count()) assert.equal((await s.page.request.get(new URL(await whole.getAttribute("href"), s.page.url()).href)).status(), 200); if (/«(?:Te toca|Avisos)»/.test(s.said)) await s.also("inicio"); };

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
      await change(page);
      const go = (path) => page.goto(origin + path);
      await go(HELP);
      await page.waitForLoadState("networkidle");
      const ids = await page.locator(".ok-row-main").evaluateAll((all) => all.map((one) => new URL(one.href).searchParams.get("abrir")));
      assert.ok(ids.length >= least, `${ids.length} answers`);
      // All of them are followed, also after one that fails: who corrects them sees them together.
      const wrong = [], followed = new Map();
      for (const id of ids.filter((one) => !only || only.includes(one))) try {
        await go(`${HELP}?abrir=${id}`);
        await page.locator(".ok-panel .ok-panel-title").waitFor();
        await page.waitForLoadState("networkidle");
        const said = (await page.locator(".ok-panel").innerText()).replace(/\s+/g, " "), found = new Set();
        const tools = (names) => {
          const see = async (text, where = page.getByRole("heading", { name: text, exact: true }), press = false) => { await where.first().waitFor(); names.add(text); if (press) await where.first().click(); };
          return { page, go, wide, said, see, found: names, tab: (label) => see(label, page.getByRole("tab", { name: label, exact: true }), true),
            also: async (other) => { if (!followed.has(other)) { const own = new Set(); await FOLLOW[other](tools(own)); followed.set(other, own); } for (const name of followed.get(other)) names.add(name); } };
        };
        assert.ok(FOLLOW[id] || !Object.hasOwn(T.answers, id), `nobody follows «${id}» here`);
        // The button of the answer opens something.
        for (const href of await page.locator(".ok-panel .ok-panel-do a, .ok-panel [data-do] a").evaluateAll((all) => all.map((one) => one.href))) if (new URL(href).origin === origin) assert.equal((await page.request.get(href)).status(), 200, `${id}: ${href}`);
        await (FOLLOW[id] ?? guide)(tools(found));
        const named = [...said.matchAll(/«([^»]+)»/g)].map(([, one]) => one).filter((one) => !OUTSIDE.includes(one));
        assert.deepEqual([...new Set(named)].filter((one) => !found.has(one)), [], "it names what nobody has looked for");
      } catch (error) { wrong.push(`«${id}»: ${error.message}`); }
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
