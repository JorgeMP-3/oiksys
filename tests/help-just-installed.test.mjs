// Ayuda in a company that has just been installed, with the installer's own roles: no application, no news, no
// Incidencias, and an owner who is the only one that administers. What it says is true for each person there, and what
// it opens is there.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { justInstalled } from "../test-support/just-installed.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const HELP = "/next/guias/", company = await (await justInstalled({ after }))();
after(company.close);

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, who, use) => test(title, { timeout: 120_000 }, (t) => openOn(t, { browser, context, origin: company.address, path: `/__entrar?quien=${who}`, ready: "main" }, async (tools) => {
      const { page, origin } = tools, go = async (path) => { await page.goto(origin + path); await page.locator(".ok-help-end").waitFor(); };
      /** Every answer, as it is read when it is open, by its title. */
      const answers = async () => {
        const said = {};
        for (const href of await page.locator(".ok-row-main").evaluateAll((all) => all.map((one) => one.getAttribute("href")))) {
          await page.locator(`.ok-row-main[href="${href}"]`).click();
          await page.locator(".ok-panel-title").waitFor();
          said[await page.locator(".ok-panel-title").innerText()] = (await page.locator(".ok-panel").innerText()).replace(/\s+/g, " ");
          await page.goBack();
          await page.locator(".ok-panel").waitFor({ state: "detached" });
        }
        return said;
      };
      await use({ ...tools, go, answers });
    }));

    open("the owner is told where to give a permission, and is not sent to ask anybody nor to what is not there", "dueno", async ({ page, go, answers }) => {
      await go(HELP);
      const said = await answers(), all = Object.values(said).join(" ");
      assert.deepEqual(Object.keys(said).filter((title) => /Plane|interfaz nueva|junto/i.test(title)), [], "nothing of what this company does not have");
      // The first day is told in every company, first, and here without a whole guide to lead to.
      assert.equal(Object.keys(said)[0], "Tu primer día");
      assert.doesNotMatch(said["Tu primer día"], /Guía completa/);
      assert.match(said["Falta algo que deberías ver"], /puede que no tengas permiso para verlo\. Dátelo en Administración\./);
      assert.match(said["Añadir un cliente en Clientes"], /Quien tiene permiso para ver todos también lo verá/);
      for (const title of ["Tu primer día", "Qué hay en cada sitio", "Falta algo que deberías ver"]) assert.doesNotMatch(said[title], /herramienta/);
      assert.match(said["Instalarlo en tu ordenador"], /Chrome o Edge.*«Instalar».*Safari.*«Archivo».*«Añadir al Dock»/);
      assert.match(said["Instalarlo en tu ordenador"], /En Chrome o Edge, mientras está abierto, su icono dice cuántas cosas te esperan\./);
      assert.doesNotMatch(all + await page.locator("main").innerText(), /quien administra|[Pp]ídeselo|Pregunta a|\{|null|undefined/);
      assert.match(said["Contar un problema y seguirlo"], /Los que cuenta tu equipo están en Inicio hasta que alguien los contesta/);
      // Each one opens what it says, and what it names is there.
      const follow = async (title, link) => { await go(HELP); await page.locator(".ok-row-main", { hasText: title }).click(); await page.locator(".ok-panel").getByRole("link", { name: link }).click(); };
      await follow("Añadir un cliente en Clientes", "Abrir Clientes");
      await page.getByRole("button", { name: "Nuevo cliente" }).waitFor();
      await follow("Dejar entrar a otra persona", "Abrir Administración");
      await page.locator(".adp-put").getByRole("button", { name: "Invitar", exact: true }).waitFor();
      await page.locator(".adm-row", { hasText: "Lucía Roble" }).waitFor();
      await follow("Consultar tus permisos", "Abrir Mi perfil");
      await page.locator("[data-part=permisos]").first().waitFor();
    });

    open("whoever does not administer is told whom to ask, by name", "empleado", async ({ page, go, answers }) => {
      await go(HELP);
      await page.locator(".ok-help-end").getByText("Pregunta a Lucía Roble.").waitFor({ state: "attached" });
      const said = await answers();
      assert.match(said["Falta algo que deberías ver"], /Pídeselo a Lucía Roble\./);
      // Nobody shares a problem there: whoever tells it reads it, and what they are answered.
      assert.match(said["Contar un problema y seguirlo"], /Lo recibe quien administra\. Cuando te contesten, lo verás en Inicio, en «Avisos», y en «Problemas»\./);
      assert.doesNotMatch(Object.values(said).join(" "), /compart/);
      assert.deepEqual(Object.keys(said).filter((title) => /Añadir un cliente|Dar o quitar|Dejar entrar/.test(title)), []);
      assert.doesNotMatch(Object.values(said).join(" "), /Dátelo/);
    });

    open("the addresses of before open Ayuda, and the menu has only Ayuda", "dueno", async ({ page, go }) => {
      await go("/next/noticias/");
      assert.equal(new URL(page.url()).pathname, HELP);
      await page.getByRole("status").getByText("Todavía no hay novedades publicadas.").waitFor();
      await page.locator(".ok-row", { hasText: "Encontrar algo deprisa" }).waitFor();
      await page.goto(new URL("/next/incidencias/", page.url()).href);
      await page.getByText("Nadie ha contado ningún problema").waitFor();
      assert.deepEqual([new URL(page.url()).pathname, new URL(page.url()).searchParams.get("ver")], [HELP, "problemas"]);
      await page.goto(new URL("/next/todo/", page.url()).href);
      const catalogue = await page.locator("#ok-data").evaluate((node) => JSON.parse(node.textContent).catalogue);
      assert.match(catalogue.flatMap(({ items }) => items).find(({ href }) => href === HELP).about, /^Guías\.?$/, "the entry for Ayuda does not promise news");
      const menu = await page.locator("[data-ok-who] a, .ok-bar a").evaluateAll((all) => [...new Set(all.map((one) => one.getAttribute("href")))]);
      assert.deepEqual([menu.includes(HELP), menu.filter((href) => /noticias|incidencias/.test(href))], [true, []]);
    });
  });
}
