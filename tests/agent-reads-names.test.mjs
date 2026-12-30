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
      await use({ ...tools, origin, names, read, look, client: () => page.goto(`${origin}/next/clientes/?cliente=${made.body.id}`), mine: page.getByRole("region", { name: "Lo que ha hecho" }).locator(".ok-acts-reads > li"), called: page.getByRole("region", { name: "Lo que ha hecho" }).locator(".ok-acts-who") });
    });
  });

  open("with the door closed, «Todo lo que ha leído» leads to it, and who has nothing has no such place", { door: false }, async ({ page, origin, read, look, client, mine }) => {
    await page.goto(origin + "/next/perfil/?ver=agente");
    await page.getByText("Eso no está en tu perfil").waitFor();
    assert.equal(await page.locator(".ok-row-main", { hasText: "Tu agente" }).count(), 0);
    await read(OWNER, "Claude Code");
    await client();
    await page.getByRole("link", { name: "Todo lo que ha leído" }).click();
    await mine.first().waitFor();
    assert.match(flat(await mine.first().innerText()), /^Leyó lo que sabemos de Papelería Invento \d\d:\d\d$/);
    assert.equal(await page.getByText("Eso no está en tu perfil").count(), 0);
    assert.doesNotMatch(await page.locator(".ok-panel").innerText(), /Conectar tu agente|Claude o ChatGPT/, "nothing says that one can be connected");
    await look("closed");
    await page.goto(origin + "/next/perfil/");
    await page.locator(".ok-row-main", { hasText: "Tu agente" }).click();
    await mine.first().waitFor();
    // When it cannot be read, that is what it says, and not that there is no such place.
    await page.route("**/api/bff/v1/agent-reads", (route) => route.fulfill({ status: 503, json: { error: "request_failed" } }));
    await page.reload();
    await page.getByText("No se ha podido leer qué ha hecho tu agente.").waitFor();
  });

  open("a name that is a sentence of the record is seen whole as a name, on the three pages", { door: true }, async ({ page, origin, names, read, look, client, mine, called }) => {
    const sentence = `Claude Code», de ${names[ANA]}, leyó lo que sabemos de Taller sin nada. «Agente`, drawn = sentence.replace(/[«»]/g, "'");
    await read(OWNER, sentence, { since: Date.now() - 60 * MINUTE });
    await client();
    const line = page.getByText(/^Tu agente «/);
    await line.waitFor();
    assert.match(flat(await line.innerText()), /^Tu agente «[^«»]+» miró aquí hoy a las \d\d:\d\d\. /);
    assert.ok((await line.innerText()).includes(`«${drawn}»`));
    await look("client");
    await page.goto(origin + "/next/perfil/?ver=agente");
    await mine.first().waitFor();
    assert.ok(flat(await called.innerText()).endsWith(`«${drawn}»`));
    await page.goto(origin + "/equipo/?ver=registro&abre=agentes");
    const entry = page.locator(".ok-acts-of");
    await entry.first().waitFor();
    assert.deepEqual([await entry.locator("b").innerText(), await entry.locator("small").innerText()], [`El agente de ${names[OWNER]}`, `«${drawn}»`], "whose it is, said by the portal, and apart the name that it gives itself");
    assert.match(flat(await entry.locator(".ok-acts-reads").innerText()), /^Leyó lo que sabemos de Papelería Invento \d\d:\d\d$/);
    assert.deepEqual(await page.getByRole("combobox", { name: "Agente", exact: true }).locator("option").allInnerTexts(), ["Cualquier agente", `${names[OWNER]}: «${drawn}»`]);
    await look("sentence");
  });

  open("two agents of one person with the same name are told apart in the record, to choose one and in each line", { door: true }, async ({ page, origin, names, read, look, called }) => {
    const minute = Math.floor(Date.now() / MINUTE) * MINUTE - 50 * MINUTE;
    await read(OWNER, "Claude Code", { since: minute }); await read(OWNER, "Claude Code", { since: minute - 3 * 86_400_000 });
    // These two were connected in the same minute, and nobody knows since when the other two are.
    await read(ANA, "Codex", { since: minute }); await read(ANA, "Codex", { since: minute + 5000 }); await read(ANA, "ChatGPT"); await read(ANA, "ChatGPT");
    await read(ANA, "Claude Code", { since: minute });
    await page.goto(origin + "/equipo/?ver=registro&abre=agentes");
    await page.locator(".ok-acts-who", { hasText: /conectado (hoy|ayer)/ }).nth(2).waitFor();
    const options = (await page.getByRole("combobox", { name: "Agente", exact: true }).locator("option").allInnerTexts()).slice(1), lines = (await page.locator(".ok-acts-who").allInnerTexts()).map(flat);
    assert.deepEqual([options.length, new Set(options).size, lines.length, new Set(lines).size], [7, 7, 7, 7], JSON.stringify([options, lines]));
    assert.match(options[0], new RegExp(`^${names[OWNER]}: «Claude Code», conectado (hoy|ayer), \\d\\d:\\d\\d$`));
    assert.match(options[1], new RegExp(`^${names[OWNER]}: «Claude Code», conectado el .+, \\d\\d:\\d\\d$`));
    for (const [i, one] of [options[2], options[3]].entries()) assert.match(one, new RegExp(`^${names[ANA]}: «Codex», conectado .+ \\(n\\.º [12]\\)$`), String(i));
    assert.deepEqual(options.slice(4, 6).map((one) => one.replace(/^.+: /, "")).sort(), ["«ChatGPT» (n.º 1)", "«ChatGPT» (n.º 2)"]);
    assert.equal(options[6], `${names[ANA]}: «Claude Code»`, "of somebody else, the name of the person is enough");
    options.forEach((one, i) => assert.ok(lines[i].endsWith(one.slice(one.indexOf("«"))), "the line and the choice say the same: " + lines[i]));
    await look("twins");
    const second = options[1];
    await page.getByRole("combobox", { name: "Agente", exact: true }).selectOption({ label: second });
    await page.locator(".ok-acts-who").nth(1).waitFor({ state: "detached" });
    assert.ok(flat(await page.locator(".ok-acts-who").innerText()).endsWith(second.slice(second.indexOf("«"))));
    await page.goto(origin + "/next/perfil/?ver=agente");
    await called.nth(1).waitFor();
    assert.equal(new Set((await called.allInnerTexts()).map((one) => one.match(/«.+/)[0])).size, 2);
  });
});
