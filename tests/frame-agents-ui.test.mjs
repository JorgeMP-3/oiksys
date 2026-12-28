// «Mi perfil» → «Mi agente», in a company just installed and without any application: connecting an agent, the ones there
// are, disconnecting one, and what is said when nobody knows. AGENTS_SCREENSHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { AGENTS, companyWithAgents } from "../test-support/connected-agents.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const company = await companyWithAgents({ after }), { db, wire, people: { owner: OWNER, other: ANA } } = company, captures = process.env.AGENTS_SCREENSHOTS;
if (captures) await mkdir(captures, { recursive: true });
const DAY = 86_400, now = Math.floor(Date.now() / 1000);

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, { timeout: 120_000 }, async (t) => {
      Object.assign(wire, { connections: [], fails: () => null, asked: [] });
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "main" }, async (tools) => {
        const { page, origin } = tools, section = page.locator("#mi-agente"), said = section.getByRole("status");
        // The section comes empty and hidden: it is ready when it has drawn an answer, and not only when it is not busy.
        const settled = () => page.locator("[data-ok-agents-list]:not([aria-busy]) > .ok-form > *").first().waitFor();
        const go = async () => { await page.goto(origin + "/next/perfil/"); await settled(); };
        const button = (text) => section.getByRole("button", { name: text });
        /** The page at rest, in both colours: nothing goes out of it, and it names nothing that the company does not have. */
        const look = async (what) => {
          const { pageWidth, outside } = await page.evaluate(measureOverflow);
          assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], what + ": nothing goes out on the right");
          assert.doesNotMatch(await section.innerText(), /Plane|Anuncios|CRM|Tableros|WhatsApp|MCP de|undefined|null|NaN|Invalid/);
          if (!captures) return;
          // As tall as the section: the bar of the phone stays at the foot, and not across the middle.
          await page.evaluate(() => scrollTo(0, 0));
          const { y, height } = await section.boundingBox();
          await page.setViewportSize({ ...context.viewport, height: Math.max(context.viewport.height, Math.ceil(y + height + 120)) });
          for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-${what}-${colorScheme}.png`) });
          }
          await page.setViewportSize(context.viewport);
        };
        // To take a picture, WebKit writes a style that the page does not allow, and says so to the portal. Without pictures nothing may.
        const sent = () => tools.writes.filter((path) => !captures || path !== "/api/bff/v1/csp-informes");
        await use({ ...tools, go, look, section, said, button, settled, sent });
      });
    });

    open("with none, it says how to connect one, and finds it as soon as the person comes back", async ({ page, go, look, section, said, button }) => {
      await go();
      assert.match(await section.innerText(), /No tienes ningún agente conectado\./);
      const line = section.locator("code");
      assert.equal(await line.innerText(), `claude mcp add --scope user --transport http gestoria-alameda ${AGENTS.address}; claude mcp logout gestoria-alameda; claude mcp login gestoria-alameda`);
      await look("none");
      await button("Codex").click();
      assert.equal(await line.innerText(), `codex mcp add gestoria-alameda --url ${AGENTS.address}`);
      assert.match(await section.innerText(), /en el ordenador donde usas Codex/);
      await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.copied = text; } } }); });
      await button("Copiar").click();
      await button("Copiado").waitFor();
      assert.equal(await page.evaluate(() => window.copied), await line.innerText());

      await button("Ver si ya está conectado").click();
      await said.filter({ hasText: "Todavía no hay ningún agente nuevo" }).waitFor();
      assert.equal(await button("Codex").getAttribute("aria-pressed"), "true", "the program that was chosen stays");
      // They say yes in another tab, and come back to this one.
      await wire.connect(db, OWNER, { program: "Codex", created_at: now, last_used_at: null });
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await said.filter({ hasText: "Codex ya está conectado." }).waitFor();
      assert.match(await section.innerText(), /Todavía no ha entrado/);
      assert.equal(await button(/^Desconectar Codex/).count(), 1);
    });

    open("disconnecting asks once and says what will happen, and it is done when the server has said so", async ({ go, look, section, said, button, sent }) => {
      const mine = await wire.connect(db, OWNER, { created_at: now - DAY, last_used_at: now - 600 }), other = await wire.connect(db, OWNER, { program: "Codex", created_at: now - 2 * DAY });
      const theirs = await wire.connect(db, ANA, { program: "De otra persona" });
      await go();
      const text = await section.innerText();
      for (const part of [/Claude Code/, /Nombre sin comprobar/, /ayer, \d{1,2}:\d{2}/, /Solo ver, y nunca más que tú\. No puede cambiar ni borrar nada\./, /Un dispositivo/]) assert.match(text, part);
      assert.doesNotMatch(text, /De otra persona/);
      await button(/^Desconectar Claude Code/).click();
      assert.match(await section.innerText(), /¿Desconectar Claude Code\? Dejará de entrar en OikSys y no se puede deshacer\./);
      await look("asking");
      await button("Cancelar").click();
      assert.deepEqual([sent(), mine.ended_at], [[], null]);
      await button(/^Desconectar Claude Code/).click();
      // Whoever is being asked is not interrupted by a read that nobody asked for.
      await section.page().evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await button("Sí, desconectar").click();
      await said.filter({ hasText: "Claude Code está desconectado. Ya no puede entrar en OikSys." }).waitFor();
      assert.deepEqual([mine.ended_by, other.ended_at, theirs.ended_at, sent()], ["person", null, null, ["/api/bff/v1/agents/" + mine.id]]);
      assert.equal(await button(/^Desconectar Claude Code/).count(), 0);
      await section.getByText("Desconectados en los últimos 30 días (1)").click();
      assert.match(await section.innerText(), /Lo desconectaste tú/);
      await look("one");
      // Coming back with nothing new leaves open what the person had open.
      await section.getByText("Conectar otro agente").click();
      await section.locator("code").waitFor();
      const asked = wire.asked.length;
      await section.page().evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      while (wire.asked.length === asked) await section.page().waitForTimeout(20);
      await button("Ver si ya está conectado").click();
      await said.filter({ hasText: "Todavía no hay ningún agente nuevo" }).waitFor();
      assert.equal(await section.locator("code").isVisible(), true);
    });

    open("it is said that it ended also when the list cannot be read after it", async ({ go, section, said, button }) => {
      const one = await wire.connect(db, OWNER);
      await go();
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, null) : gone ? "down" : null;
      await button(/^Desconectar/).click();
      await button("Sí, desconectar").click();
      await said.filter({ hasText: "Claude Code está desconectado." }).waitFor();
      assert.match(await section.innerText(), /No podemos saber cuáles tienes conectados/);
      assert.equal(one.ended_by, "person");
    });

    open("when the connector does not answer it says that it cannot know, before and after ending one", async ({ page, go, look, section, said, button, settled }) => {
      const one = await wire.connect(db, OWNER);
      wire.fails = () => "down";
      const over = (event) => page.waitForEvent(event, { predicate: (request) => request.url().endsWith("/api/bff/v1/agents"), timeout: 10_000 });
      const letGo = Promise.any([over("requestfinished"), over("requestfailed")]);
      await go();
      await letGo;  // an answer that nobody reads does not keep its connection
      assert.match(await section.innerText(), /No podemos saber cuáles tienes conectados/);
      assert.doesNotMatch(await section.innerText(), /ningún agente|Conecta tu agente/);
      await look("down");
      wire.fails = () => null;
      await button("Reintentar").click();
      const end = async () => { await button(/^Desconectar/).click(); await button("Sí, desconectar").click(); };
      // It answers to who is there, and not to the order: it goes on connected, and it says so.
      wire.fails = (method) => method === "POST" ? "down" : null;
      await end();
      await said.filter({ hasText: "Claude Code sigue conectado: no se ha podido desconectar." }).waitFor();
      assert.equal(one.ended_at, null);
      // It is done and nobody hears it, not even when the list is asked for.
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, "lost") : gone ? "down" : null;
      await end();
      await section.getByText("No sabemos si Claude Code se ha desconectado").waitFor();
      assert.doesNotMatch(await section.innerText(), /está desconectado|ningún agente/);
      wire.fails = () => null;
      await button("Reintentar").click();
      await said.filter({ hasText: "Claude Code está desconectado." }).waitFor();
      await settled();
      assert.match(await section.innerText(), /No tienes ningún agente conectado\./);
    });

    open("the answer of the browser is lost half way: the list says how it ended", async ({ page, go, said, button }) => {
      const one = await wire.connect(db, OWNER);
      await go();
      await page.route("**/api/bff/v1/agents/*", async (route) => { await route.fetch(); await route.abort(); });
      await button(/^Desconectar/).click();
      await button("Sí, desconectar").click();
      await said.filter({ hasText: "Claude Code está desconectado." }).waitFor();
      assert.equal(one.ended_by, "person");
    });

    open("many, with long names", async ({ go, look, section, button }) => {
      for (let i = 0; i < 8; i++) await wire.connect(db, OWNER, { program: i % 2 ? "Codex" : "Claude Code", created_at: now - i * DAY, last_used_at: i ? now - i * 600 : null });
      await wire.connect(db, OWNER, { program: "UnNombreSinEspacios".repeat(10), created_at: now });
      await wire.connect(db, OWNER, { program: "Asistente", verified: true, goes_to: "asistente-con-un-nombre-largo.example", created_at: now });
      await go();
      await look("many");
      assert.equal(await button(/^Desconectar/).count(), 5);
      await button("Ver 5 más").click();
      assert.equal(await button(/^Desconectar/).count(), 10);
      assert.match(await section.innerText(), /asistente-con-un-nombre-largo\.example/);
    });

    open("nothing of it for who may not connect one, for a guest, nor with the door closed", async ({ page, origin, go, section, button }) => {
      const answers = (url, change) => page.route(url, async (route) => { const answer = await route.fetch(), body = await answer.json(); change(body); await route.fulfill({ response: answer, json: body }); });
      await wire.connect(db, OWNER);
      await answers("**/api/bff/v1/agents", (body) => { body.may_connect = false; });
      await go();
      await section.getByText(/Tu cuenta no tiene permiso para conectar un agente\. Pídeselo a/).waitFor();
      assert.match(await section.innerText(), /Nada ahora\. Tu cuenta no tiene permiso para usar agentes\./);
      const permissions = page.locator("[data-ok-permissions]:not([aria-busy])"), lede = page.locator("[data-ok-profile-lede]");
      await permissions.waitFor();
      assert.match(await permissions.innerText(), /Agentes/);
      assert.match(await lede.innerText(), /^Tu agente, tu rol/);
      assert.deepEqual([await section.locator("code").count(), await button(/^Desconectar/).count()], [0, 1]);
      await answers("**/auth/session", (body) => { delete body.capabilities.agents; });
      wire.asked.length = 0;
      await page.goto(origin + "/next/perfil/");
      await page.locator("[data-ok-role-form]:not([aria-busy])").waitFor();
      assert.deepEqual([await section.isVisible(), wire.asked], [false, []]);
      await permissions.waitFor();
      assert.doesNotMatch(await page.locator("main").innerText(), /agente/i, "neither its sentence nor the permissions name what nobody can connect");
      await page.unrouteAll();
      await page.goto(origin + "/__entrar?quien=invitado");
      await page.goto(origin + "/next/perfil/");
      await page.locator("main").waitFor();
      await page.waitForLoadState("networkidle");
      assert.doesNotMatch(await page.locator("body").innerText(), /agente/i);
      assert.deepEqual(wire.asked, []);
    });
  });
}
