// What the agents have read of a client (docs/contracts/oiksys-agent-reads-v1.md) when their names say too much or too little: one that is a whole
// sentence of the record, two of one person with the same one; and what is left of them with the door for the agents closed. In a company just
// installed, on a phone and on a computer. AGENTS_SCREENSHOTS=<dir> saves how it looks.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import { AGENTS, connector } from "../test-support/connected-agents.mjs";
import { justInstalled } from "../test-support/just-installed.mjs";
import { measureOverflow } from "../test-support/phone-overflow.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await justInstalled({ after }, { mcpUrl: AGENTS.address }), { OWNER, ANA } = await import("../test-support/tools.mjs"), captures = process.env.AGENTS_SCREENSHOTS;
if (captures) await mkdir(captures, { recursive: true });
const flat = (text) => text.replace(/\s+/g, " ").trim(), MINUTE = 60_000;

for (const { name, launch, context } of browsers().filter((one) => ["webkit, phone", "chromium, computer"].includes(one.name))) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  let browser;
  before(async () => { browser = await launch(); });
  after(() => browser?.close());
  /** The company with one client that its owner reads, and `read`, by which an agent of somebody reads it. */
  const open = (what, { door }, use) => test(what, { timeout: 90_000 }, async (t) => {
    const wire = connector(), company = await start(door ? { config: { agents: AGENTS }, fetchImpl: wire.fetch } : {});
    t.after(company.close);
    await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "main" }, async (tools) => {
      const { page, api, origin } = tools, { db } = company, made = await api("/api/admin/client-registry", "POST", { name: "Papelería Invento" });
      assert.equal(made.status, 201);
      const names = Object.fromEntries((await db.query("SELECT user_id, name FROM identities")).map((row) => [row.user_id, row.name]));
      let ago = 0; // The first one that is written is the last one that was read.
      const read = async (person, program, { id = randomUUID(), since = null } = {}) => {
        if (since) await wire.connect(db, person, { id, program, created_at: Math.floor(since / 1000), last_used_at: null });
        await db.run("INSERT INTO oiksys_context_reads (person_id, connection_id, program, client_id, versions, at) VALUES ($1, $2, $3, $4, '[]', $5)", [person, id, program, made.body.id, Date.now() - 1000 * ago++]);
        return id;
      };
      const look = async (shot) => {
        const { pageWidth, outside } = await page.evaluate(measureOverflow);
        assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], shot + ": nothing goes out on the right");
        if (captures) await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-names-${shot}.png`), fullPage: true });
      };
      await use({ ...tools, origin, names, read, look, client: () => page.goto(`${origin}/next/clientes/?cliente=${made.body.id}`), mine: page.locator(".ok-panel .ok-rec-read td button"), whose: page.locator(".ok-rec-read tbody th .ok-rec-who > span:last-child") });
    });
  });

  open("with the door closed, «Todo lo que ha leído» leads to it, and who has nothing has no such place", { door: false }, async ({ page, origin, read, look, client, mine }) => {
    await page.goto(origin + "/next/perfil/?ver=registro");
    await page.getByText("Eso no está en tu perfil").waitFor();
    assert.equal(await page.locator(".ok-row-main", { hasText: "tu agente" }).count(), 0);
    await read(OWNER, "Claude Code");
    await client();
    await page.getByRole("link", { name: "Todo lo que ha leído" }).click();
    await mine.first().waitFor();
    assert.match(await mine.first().getAttribute("aria-label"), /^Papelería Invento, (hoy|ayer, .+), la última vez a las \d\d:\d\d$/);
    assert.equal(await page.getByText("Eso no está en tu perfil").count(), 0);
    assert.doesNotMatch(await page.locator(".ok-panel").innerText(), /Conectar tu agente|Claude o ChatGPT/, "nothing says that one can be connected");
    await look("closed");
    await page.goto(origin + "/next/perfil/");
    await page.locator(".ok-row-main", { hasText: "Lo que ha hecho tu agente" }).click();
    assert.equal(await page.locator(".ok-row-main", { hasText: /^Tu agente/ }).count(), 0, "with the door closed there is none to connect");
    await mine.first().waitFor();
    // When it cannot be read, that is what it says, and not that there is no such place.
    await page.route("**/api/bff/v1/agent-reads", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
    await page.reload();
    await page.getByText("No se ha podido leer qué ha hecho tu agente.").waitFor();
  });

  open("a name that is a sentence of the record is seen whole as a name, on the three pages", { door: true }, async ({ page, origin, names, read, look, client, mine, whose }) => {
    const sentence = `Claude Code», de ${names[ANA]}, leyó lo que sabemos de Taller sin nada. «Agente`, drawn = sentence.replace(/[«»]/g, "'");
    await read(OWNER, sentence, { since: Date.now() - 60 * MINUTE });
    await client();
    const line = page.getByText(/^Tu agente «/);
    await line.waitFor();
    assert.match(flat(await line.innerText()), /^Tu agente «[^«»]+» miró aquí hoy a las \d\d:\d\d\. /);
    assert.ok((await line.innerText()).includes(`«${drawn}»`));
    await look("client");
    await page.goto(origin + "/next/perfil/?ver=registro");
    await mine.first().waitFor();
    // With one agent its name is not needed there, and it is where it is connected.
    assert.equal(flat(await whose.innerText()), "Tu agente");
    await page.goto(origin + "/equipo/?ver=registro&abre=agentes");
    await whose.first().waitFor();
    assert.equal(flat(await whose.innerText()), `El agente de ${names[OWNER]}`, "whose it is, said by the portal");
    await whose.getByRole("button").click();
    const name_ = page.locator(".ok-rec-lead.is-one dd").first();
    await name_.waitFor();
    assert.equal(await name_.innerText(), `«${drawn}»`, "and apart, the name that it gives itself");
    await look("sentence");
  });

  open("two agents of one person with the same name are told apart in the record, to choose one and in each line", { door: true }, async ({ page, origin, names, read, look, whose }) => {
    const minute = Math.floor(Date.now() / MINUTE) * MINUTE - 50 * MINUTE;
    await read(OWNER, "Claude Code", { since: minute }); await read(OWNER, "Claude Code", { since: minute - 3 * 86_400_000 });
    // These two were connected in the same minute, and nobody knows since when the other two are.
    await read(ANA, "Codex", { since: minute }); await read(ANA, "Codex", { since: minute + 5000 }); await read(ANA, "ChatGPT"); await read(ANA, "ChatGPT");
    await read(ANA, "Claude Code", { since: minute });
    await page.goto(origin + "/equipo/?ver=registro&abre=agentes");
    await whose.filter({ hasText: /conectado (hoy|ayer)/ }).nth(2).waitFor();
    const lines = (await whose.allInnerTexts()).map(flat), of = (who) => `El agente de ${names[who]} `;
    assert.deepEqual([lines.length, new Set(lines).size], [7, 7], JSON.stringify(lines));
    assert.match(lines[0], new RegExp(`^${of(OWNER)}«Claude Code», conectado (hoy|ayer), \\d\\d:\\d\\d$`));
    assert.match(lines[1], new RegExp(`^${of(OWNER)}«Claude Code», conectado el .+, \\d\\d:\\d\\d$`));
    for (const one of lines.slice(2, 4)) assert.match(one, new RegExp(`^${of(ANA)}«Codex», conectado .+ \\(n\\.º [12]\\)$`));
    assert.deepEqual(lines.slice(4, 6).map((one) => one.replace(of(ANA), "")).sort(), ["«ChatGPT» (n.º 1)", "«ChatGPT» (n.º 2)"]);
    assert.equal(lines[6], `${of(ANA)}«Claude Code»`, "of somebody else, the name of the person is enough");
    await look("twins");
    await whose.getByRole("button").nth(1).click();
    await whose.nth(1).waitFor({ state: "detached" });
    assert.equal(flat(await whose.innerText()), lines[1], "alone it is called the same");
    await page.goto(origin + "/next/perfil/?ver=registro");
    await whose.nth(1).waitFor();
    assert.deepEqual((await whose.allInnerTexts()).map(flat), lines.slice(0, 2).map((one) => one.replace(of(OWNER), "Tu agente ")));
  });
});
