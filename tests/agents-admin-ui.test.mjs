// Administración → Ajustes → «Agentes conectados», in a company just installed and without any application: whose each agent
// is, ending somebody's, and what is said when nobody knows. AGENTS_SCREENSHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { companyWithAgents } from "../test-support/connected-agents.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const company = await companyWithAgents({ after }), { db, wire, people: { owner: OWNER, other: ANA } } = company, captures = process.env.AGENTS_SCREENSHOTS;
if (captures) await mkdir(captures, { recursive: true });

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, { timeout: 120_000 }, async (t) => {
      Object.assign(wire, { connections: [], fails: () => null, asked: [] });
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "main" }, async (tools) => {
        const { page, origin } = tools, part = page.locator(".ok-panel"), done = page.locator(".ok-done");
        // The address of before leads to its place.
        const go = async () => { await page.goto(origin + "/equipo/"); await page.goto(origin + "/equipo/#agentes"); await part.locator(".ok-quiet, .ok-problem").first().waitFor(); };
        const end = async (which = /^Desconectar/) => { await part.getByRole("button", { name: which }).click(); await page.locator("dialog[open]").getByRole("button", { name: "Desconectar", exact: true }).click(); };
        /** The page at rest, in both colours. */
        const look = async (what) => {
          const { pageWidth, outside } = await page.evaluate(measureOverflow);
          assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], what + ": nothing goes out on the right");
          assert.doesNotMatch(await part.innerText(), /Plane|Anuncios|CRM|Tableros|undefined|null|NaN|Invalid/);
          if (captures) for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-all-${what}-${colorScheme}.png`) });
          }
        };
        await use({ ...tools, go, end, look, part, done, dialog: page.locator("dialog[open]") });
      });
    });

    open("nobody has connected any, and with the door closed there is no such setting", async ({ page, origin, go, look, part }) => {
      await go();
      await part.getByText("Ahora no hay ningún agente conectado.").waitFor();
      assert.equal(await part.getByRole("button", { name: /^Desconectar/ }).count(), 0);
      await look("none");
      assert.equal(await page.locator(".ok-split > .ok-list-area").count(), 0);
      assert.equal(await page.locator(".ok-panel-close").count(), 0);
      await part.getByRole("link", { name: "Volver", exact: true }).click();
      const link = page.locator(".adm-connections a");
      await link.waitFor();
      assert.equal(new URL(page.url()).searchParams.get("ver"), "agentes");
      await link.click();
      await part.getByText("Ahora no hay ningún agente conectado.").waitFor();
      await page.keyboard.press("Escape");
      await link.waitFor();
      assert.ok(await link.evaluate(node => document.activeElement === node));
      await page.route("**/auth/session", async (route) => {
        const answer = await route.fetch(), body = await answer.json();
        delete body.capabilities.agents;
        await route.fulfill({ response: answer, json: body });
      });
      wire.asked.length = 0;
      await page.goto(origin + "/equipo/?ver=ajustes");
      await page.locator(".adm-role-card").first().waitFor();
      // Only the page is told that the door is closed: the portal goes on having what turns the search off (agent-search-portal.test.mjs).
      assert.deepEqual([await page.locator("main").getByText(/agente/i).filter({ hasNotText: "Programas para agentes" }).count(), wire.asked], [0, []]);
    });

    open("says whose each one is, and ends the one it is told, once it is confirmed", async ({ page, origin, go, look, part, done, dialog, writes }) => {
      const mine = await wire.connect(db, OWNER), theirs = await wire.connect(db, ANA, { program: "Codex", last_used_at: null });
      await go();
      await part.getByText("2 agentes conectados, de 2 personas.").waitFor();
      const line = (program) => part.locator("li", { hasText: program }), said = (await line("Codex").innerText()).replace(/\s+/g, " ");
      for (const one of ["Codex", "Nombre sin comprobar", "Mateo Lino", "Todavía no ha entrado", "Lee lo que sabemos"]) assert.ok(said.includes(one), said);
      assert.match(await line("Claude Code").innerText(), /Lucía Roble \(tú\)/);
      assert.match(await part.innerText(), /puede volver a conectarlo\. Para que no pueda, quítale el permiso «Agentes»\./);
      await look("two");

      const press = () => part.getByRole("button", { name: "Desconectar Codex, de Mateo Lino" }).click();
      await press();
      assert.match(await dialog.innerText(), /¿Desconectar Codex, de Mateo Lino\?/);
      if (captures) await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-all-confirm.png`) });
      await dialog.getByRole("button", { name: "Cancelar" }).click();
      assert.deepEqual([writes, theirs.ended_at], [[], null]);
      await press();
      await dialog.getByRole("button", { name: "Desconectar", exact: true }).click();
      await done.filter({ hasText: "desconectado" }).waitFor();
      await part.getByText("1 agente conectado, de 1 persona.").waitFor();
      assert.deepEqual([theirs.ended_by, mine.ended_at, writes.length], ["administrator", null, 1]);
      await part.getByText("Desconectados en los últimos 30 días").click();
      assert.match(await line("Codex").innerText(), /Lo desconectó quien administra/);
      // They are sent to take the permission away, and it is there. With the door closed it is not: tools/start.test.mjs.
      await part.getByRole("link", { name: "Lucía Roble (tú)" }).click();
      await page.locator("#ok-admin-title", { hasText: "Lucía Roble" }).waitFor();
      await page.locator('.adp-opens > li[data-key="mcp"]').getByText("Tu agente").waitFor();
      await page.goto(origin + "/equipo/#registro");
      await page.getByText("Desconectaste «Codex», el agente de Mateo Lino").first().waitFor();
    });

    open("when the connector does not answer it says that it cannot know, before and after ending one", async ({ page, go, end, look, part, done }) => {
      const one = await wire.connect(db, ANA);
      wire.fails = () => "down";
      await go();
      await part.getByText("Ahora no se puede saber qué agentes hay conectados").waitFor();
      assert.doesNotMatch(await part.innerText(), /ningún agente/);
      await look("down");
      wire.fails = () => null;
      await part.getByRole("button", { name: "Reintentar" }).click();
      await part.getByText("1 agente conectado").waitFor();

      // It answers to who is there, and not to the order: it goes on connected, and it says so.
      wire.fails = (method) => method === "POST" ? "down" : null;
      await end();
      await page.getByText("Comprobado: no se ha guardado.").waitFor();
      assert.equal(one.ended_at, null);
      await page.locator("dialog[open]").getByRole("button", { name: /^(Cancelar|Cerrar)$/ }).first().click();
      // It is done and nobody hears it, not even when the list is asked for.
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, "lost") : gone ? "down" : null;
      // The page asks for the list by itself: until that has failed too, it could still find out without the button.
      const unread = page.waitForResponse((answer) => gone && answer.url().endsWith("/api/admin/agents") && !answer.ok());
      await end();
      await page.getByText(/No se sabe si/).first().waitFor();
      await unread;
      assert.equal(await done.filter({ hasText: "desconectado" }).count(), 0);
      wire.fails = () => null;
      await page.getByRole("button", { name: "Comprobar", exact: true }).first().click();
      await done.filter({ hasText: "desconectado" }).waitFor();
      await part.getByText("Ahora no hay ningún agente conectado.").waitFor();
    });

    open("many, with long names and all that an agent can have", async ({ go, look, part }) => {
      const host = "asistente-con-un-nombre-largo.example", all = { plane: "read", anuncios: "write", crm: "read", tableros: "none", context: "read", mcp: "write" };
      for (let i = 0; i < 14; i++) await wire.connect(db, i % 3 ? ANA : OWNER, { program: i % 2 ? "Codex" : "Claude Code" });
      await wire.connect(db, ANA, { program: "Un programa con un nombre tan largo que no cabe en una línea del teléfono de nadie", verified: true, goes_to: host, areas: all, allow_delete: true });
      await go();
      await part.getByText("15 agentes conectados, de 2 personas.").waitFor();
      const said = (await part.locator("li", { hasText: "tan largo" }).innerText()).replace(/\s+/g, " ");
      assert.match(said, /Lee Plane, CRM y lo que sabemos; lee, cambia y borra en Anuncios/);
      assert.match(said, new RegExp(`Comprobado\\. Está en ${host}`));
      assert.equal(await part.getByRole("button", { name: /^Desconectar/ }).count(), 15);
      const { pageWidth, outside } = await part.page().evaluate(measureOverflow);
      assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []]);
    });
  });
}
