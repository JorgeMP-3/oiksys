// An answer half written, and what somebody would say in a conversation, are there when they come back, also in another browser of theirs (docs/contracts/oiksys-unsent-v1.md).
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { after, describe, test } from "node:test";
import { startExample } from "../deploy/example/server.mjs";
import { newClientId } from "../src/clients.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { BEA, OWNER } from "../test-support/tools.mjs";
import { PATIENCE, browsers, openOn } from "../test-support/work-browser.mjs";

const engines = browsers().filter(({ name }) => /^chromium/.test(name)), folder = await tempDir({ after }, "unsent-questions-"), shots = process.env.OIKSYS_SHOTS, HOTEL = newClientId(Buffer.alloc(16, 1));
const id = (n) => `20000000-0000-4000-8000-0000000000${String(n).padStart(2, "0")}`, ASKED = "¿A qué hora abre el desayuno?", SIX = "El desayuno abre a las seis.", SEVEN = "El desayuno abre a las siete.", MOVED = "¿Movemos las fotos al jueves?", READY = "Por la tarde, desde las seis.", MINE = "Por la tarde, desde las siete.";

for (const { name, launch, context } of engines) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  test("another answer half written waits under the one that there is, and a message has the words of whoever would say it", { timeout: 200_000 }, async (t) => {
    const dataDir = join(folder, name.replace(", ", "-")), at = Date.now() - 600_000, agent = { program: "Claude Code", connection: id(90) };
    await mkdir(dataDir, { recursive: true });
    const question = (n, words, more) => ({ id: id(n), kind: "question", client_id: HOTEL, area: "admin", question: words, asked_by: BEA, asked_connection: null, asked_program: null, asked_at: at + n, seen_message: 0, ...more });
    await writeFile(join(dataDir, "written.json"), JSON.stringify({ schema: "oiksys-example-kept.v1", tables: {
      oiksys_requests: [question(1, ASKED, { draft_id: id(50), draft_title: "El desayuno", draft_text: SIX, drafted_by: OWNER, drafted_connection: agent.connection, drafted_program: agent.program, drafted_at: at + 60_000 }), question(2, MOVED)],
      oiksys_request_messages: [{ id: id(11), person: BEA, body: "¿Y a qué hora?", position: 1, sent: true, at: at + 60_000, connection: null, program: null }, { id: id(12), person: OWNER, body: READY, position: 2, sent: false, at: at + 120_000, ...agent }].map((one) => ({ ...one, request_id: id(2) })) } }));
    const demo = await startExample({ port: 0, signIn: true, person: OWNER, names: { [OWNER]: "Olga Ejemplo", [BEA]: "Bea Ejemplo" }, dataDir }), browser = await launch();
    t.after(async () => { await browser.close(); await demo.close(); });
    const there = (n) => `${demo.address}/next/?rol=admin&abre=requests%3A${id(n)}`, panel = (page) => page.locator(".ok-panel.is-request"), button = (at, label) => at.getByRole("button", { name: label, exact: true }), form = (page) => page.locator(".ok-ask"), box = (page) => panel(page).locator(".ok-talk-box textarea");
    const kept = (page) => page.waitForResponse((answer) => answer.url().endsWith("/api/bff/v1/unsent") && answer.request().method() === "PUT" && answer.ok()), calm = (page) => page.waitForTimeout(1_100);
    const picture = async (page, what) => { if (shots) await page.screenshot({ path: `${shots}/unsent-${name.replace(", ", "-")}-${what}.png`, animations: "allow" }); };
    const opened = (use) => openOn(t, { browser, context, origin: demo.address, path: "/next/?rol=admin", ready: "[data-ok-home]" }, ({ page }) => { page.setDefaultTimeout(PATIENCE); return use(page); });

    // The answer of her agent, and hers, half written and closed.
    await opened(async (page) => {
      await page.goto(there(1));
      await button(panel(page), "Aprobar").waitFor();
      await calm(page);
      await button(panel(page), "Cambiar").click();
      const text = form(page).locator("textarea").last();
      assert.equal(await text.inputValue(), SIX);
      await Promise.all([kept(page), text.fill(SEVEN)]);
      // Loaded again with the form open.
      await page.reload();
      await panel(page).getByText("Tienes otra respuesta a medio escribir").waitFor();
      assert.deepEqual([await panel(page).getByText(SIX).count(), await panel(page).getByText(SEVEN).count(), await button(panel(page), "Aprobar").count()], [1, 1, 0], "both are there, and no yes for the other one");
      await picture(page, "5-answer");
    });
    // In another browser of hers it is the same, and it goes on from there.
    await opened(async (page) => {
      await page.goto(there(1));
      await panel(page).getByText(SEVEN).waitFor();
      await calm(page);
      await button(panel(page), "Seguir escribiendo").click();
      assert.equal(await form(page).locator("textarea").last().inputValue(), SEVEN);
      await button(form(page), "Ver cómo queda").click();
      await button(panel(page), "Aprobar").waitFor();
      assert.deepEqual([await panel(page).getByText(SIX).count(), await panel(page).getByText(SEVEN).count(), await panel(page).getByText("Tienes otra respuesta").count()], [0, 1, 0]);

      // What she would say in the conversation, over what her agent wrote.
      await page.goto(there(2));
      await button(panel(page), "Cambiarla").or(button(panel(page), "Cambiarlo")).click();
      assert.equal(await box(page).inputValue(), READY);
      await Promise.all([kept(page), box(page).fill(MINE)]);
      await page.reload();
      await panel(page).getByText("Has cambiado lo que escribió tu agente.").waitFor();
      assert.equal(await box(page).inputValue(), MINE);
      await picture(page, "6-message");
      await calm(page);
      await button(panel(page), "Volver a las de tu agente").click();
      await panel(page).getByText("Tu agente ha escrito", { exact: false }).waitFor();
      await page.reload();
      await panel(page).getByText("Tu agente ha escrito", { exact: false }).waitFor();
      assert.equal(await panel(page).getByText(MINE).count(), 0);
    });
  });
});
