// «Agentes conectados», in Administración, in a company just installed and without any application: whose each agent is,
// ending somebody's, and what is said when nobody knows. AGENTS_SCREENSHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { companyWithAgents } from "../test-support/connected-agents.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const company = await companyWithAgents({ after }), { db, wire, people: { owner: OWNER, other: ANA } } = company, captures = process.env.AGENTS_SCREENSHOTS;
if (captures) await mkdir(captures, { recursive: true });

for (const { name, launch, context, wide } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, { timeout: 120_000 }, async (t) => {
      Object.assign(wire, { connections: [], fails: () => null, asked: [] });
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "main" }, async (tools) => {
        const { page, origin } = tools, section = page.locator("[data-agents]"), status = section.getByRole("status");
        const go = async () => { await page.goto(origin + "/equipo/#agentes"); await status.filter({ hasNotText: "Cargando" }).waitFor(); };
        /** The page at rest, in both colours. */
        const look = async (what) => {
          const { pageWidth, outside } = await page.evaluate(measureOverflow);
          assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], what + ": nothing goes out on the right");
          assert.doesNotMatch(await section.innerText(), /Plane|Anuncios|CRM|Tableros|undefined|null|NaN|Invalid/);
          if (captures) for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-${what}-${colorScheme}.png`), fullPage: true });
          }
        };
        await use({ ...tools, go, look, section, status, dialog: page.getByRole("dialog") });
      });
    });

    open("nobody has connected any, and with the door closed there is no such tab", async ({ page, origin, go, look, section, status }) => {
      await go();
      assert.equal(await status.innerText(), "Ahora no hay ningún agente conectado.");
      assert.equal(await section.getByRole("table").count(), 0);
      await look("none");
      await page.route("**/auth/session", async (route) => {
        const answer = await route.fetch(), body = await answer.json();
        delete body.capabilities.agents;
        await route.fulfill({ response: answer, json: body });
      });
      await page.goto(origin + "/equipo/");
      await page.getByRole("tab", { name: "Permisos" }).waitFor();
      assert.equal(await page.getByRole("tab", { name: /Agentes/ }).count(), 0);
    });

    open("says whose each one is, and ends the one it is told, once it is confirmed", async ({ page, go, look, section, status, dialog, writes }) => {
      const mine = await wire.connect(db, OWNER), theirs = await wire.connect(db, ANA, { program: "Codex", last_used_at: null });
      await go();
      assert.equal(await status.innerText(), "2 agentes conectados, de 2 personas.");
      const row = section.getByRole("row", { name: /Codex/ }), said = (await row.innerText()).replace(/\s+/g, " ");
      for (const part of ["Codex Nombre sin comprobar", "Mateo Lino", "Todavía no ha entrado", "Leer lo que sabemos"]) assert.ok(said.includes(part), said);
      assert.match(await section.getByRole("row", { name: /Claude Code/ }).innerText(), /Lucía Roble \(tú\)/);
      assert.match(await section.innerText(), /puede volver a conectarlo\. Para impedirlo, elige en Permisos a la persona y pon «No» en «Leer» de Agentes\./);
      // It is there, where they are sent. With the door closed it is not: tools/start.test.mjs.
      await page.getByRole("tab", { name: "Permisos" }).click();
      await page.locator("#perm-rol-mcp-leer").waitFor();
      await page.getByRole("tab", { name: "Agentes conectados" }).click();
      await status.filter({ hasNotText: "Cargando" }).waitFor();
      assert.doesNotMatch(said, /Acción/);
      await look("two");

      const press = () => section.getByRole("button", { name: "Desconectar Codex, de Mateo Lino" }).click();
      await press();
      assert.match(await dialog.innerText(), /¿Desconectar Codex, de Mateo Lino\?/);
      if (captures) await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-confirm.png`) });
      await dialog.getByRole("button", { name: "Cancelar" }).click();
      assert.deepEqual([writes, theirs.ended_at], [[], null]);
      await press();
      await dialog.getByRole("button", { name: "Desconectar", exact: true }).click();
      await status.filter({ hasText: "Codex, de Mateo Lino, está desconectado. 1 agente conectado, de 1 persona." }).waitFor();
      assert.deepEqual([theirs.ended_by, mine.ended_at, writes.length], ["administrator", null, 1]);
      await section.getByText("Desconectados en los últimos 30 días (1)").click();
      assert.match(await section.getByRole("row", { name: /Codex/ }).innerText(), /Lo desconectó quien administra/);
      await look("ended");
      await page.getByRole("tab", { name: "Registro" }).click();
      await page.locator("[data-audit]").getByText("Lucía Roble desconectó Codex, el agente de Mateo Lino").first().waitFor();
    });

    open("when the connector does not answer it says that it cannot know, before and after ending one", async ({ go, look, section, status, dialog }) => {
      const one = await wire.connect(db, ANA);
      wire.fails = () => "down";
      await go();
      assert.match(await status.innerText(), /no se puede saber qué agentes hay conectados/);
      assert.doesNotMatch(await section.innerText(), /ningún agente/);
      await look("down");
      wire.fails = () => null;
      await section.getByRole("button", { name: "Reintentar" }).click();
      await status.filter({ hasText: "1 agente conectado" }).waitFor();

      const end = async () => { await section.getByRole("button", { name: /^Desconectar/ }).click(); await dialog.getByRole("button", { name: "Desconectar", exact: true }).click(); };
      // It answers to who is there, and not to the order: it goes on connected, and it says so.
      wire.fails = (method) => method === "POST" ? "down" : null;
      await end();
      await status.filter({ hasText: "No se ha podido desconectar Claude Code, de Mateo Lino. Sigue conectado" }).waitFor();
      assert.equal(one.ended_at, null);
      // It is done and nobody hears it, not even when the list is asked for.
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, "lost") : gone ? "down" : null;
      await end();
      await status.filter({ hasText: "No se sabe si Claude Code, de Mateo Lino, ha quedado desconectado" }).waitFor();
      wire.fails = () => null;
      await section.getByRole("button", { name: "Reintentar" }).click();
      await status.filter({ hasText: "Claude Code, de Mateo Lino, está desconectado. Ahora no hay ningún agente conectado." }).waitFor();
    });

    open("many, with long names and all that an agent can have", async ({ go, section, status }) => {
      const host = "asistente-con-un-nombre-largo.example", all = { plane: "read", anuncios: "write", crm: "read", tableros: "none", context: "read", mcp: "write" };
      for (let i = 0; i < 14; i++) await wire.connect(db, i % 3 ? ANA : OWNER, { program: i % 2 ? "Codex" : "Claude Code" });
      await wire.connect(db, ANA, { program: "Un programa con un nombre tan largo que no cabe en una línea del teléfono de nadie", verified: true, goes_to: host, areas: all, allow_delete: true });
      await go();
      assert.equal(await status.innerText(), "15 agentes conectados, de 2 personas.");
      assert.match((await section.getByRole("row", { name: /tan largo/ }).innerText()).replace(/\s+/g, " "), new RegExp(`Comprobado\\. Está en ${host}.*Leer Plane, CRM y lo que sabemos · Leer y cambiar Anuncios · Borrar`));
      assert.equal(await section.getByRole("button", { name: /^Desconectar/ }).count(), 15);
      assert.equal(await section.evaluate((node) => node.scrollWidth <= node.clientWidth + 1), true, wide ? "on a computer" : "on a phone");
    });
  });
}
