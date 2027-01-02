// Mi perfil → «Tu agente», in a company just installed and without any application: connecting an agent, the ones there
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
const READS = ["Ver el día, la hora y el cliente de cada cita que veo en Citas", "Ver mis tareas abiertas con cliente, estado y fecha", "Ver en tu correo quién te ha escrito en la última semana y con qué asunto, y leer lo que te ha escrito alguien en los últimos 90 días"];
const PROPOSALS = ["Preparar un cambio de día u hora de una cita", "Preparar una cita nueva con un cliente", "Preparar copias de una pieza para otros clientes", "Preparar una tarea nueva, para mí o para otra persona", "Preparar tareas mías para darlas por terminadas", "Preparar tareas mías para pasarlas a otra persona", "Preparar un cambio de día de tareas mías", "Preparar una respuesta para que la revises antes de enviarla al remitente"];
const DAY = 86_400, now = Math.floor(Date.now() / 1000);

const ALL = READS.length + PROPOSALS.length;
/** The company of these tests has no application, so the permissions of the invented agency are put in the answer. `given` keeps what is allowed, and the server says no to `refused`. */
async function offer(page, given, refused = new Set()) {
  const line = (purpose, i) => ({ app: i === 3 || i === 11 ? "Buzón" : "Aplicación", id: purpose.startsWith("Ver en tu correo") ? "mail.written-by@1" : purpose.startsWith("Preparar una respuesta") ? "mail.reply@1" : `app.line-${i}@1`, purpose, stamp: i.toString(16).repeat(64), allowed: given.has(purpose) });
  const lines = () => [...READS, ...PROPOSALS].map((purpose, i) => ({ ...line(purpose, i + 1), ...(i < READS.length ? {} : { proposal: true }) }));
  await page.route("**/api/bff/v1/agents", async (route) => {
    const answer = await route.fetch(), body = await answer.json();
    for (const one of body.agents) Object.assign(one, { reads: lines().filter((read) => !read.proposal), proposals: lines().filter((read) => read.proposal) });
    await route.fulfill({ response: answer, json: body });
  });
  await page.route(/\/api\/bff\/v1\/agents\/[^/]+\/(?:reads|proposals)\//, (route) => {
    const { purpose } = lines().find((read) => route.request().url().endsWith("/" + read.stamp));
    if (refused.has(purpose)) return route.fulfill({ status: 404, json: { error: { code: "not_found" } } });
    if (route.request().method() === "DELETE") given.delete(purpose); else given.add(purpose);
    return route.fulfill({ json: { allowed: given.has(purpose) } });
  });
}

for (const { name, launch, context } of browsers()) {
  describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
    let browser;
    before(async () => { browser = await launch(); });
    after(() => browser?.close());
    const open = (title, use) => test(title, { timeout: 120_000 }, async (t) => {
      Object.assign(wire, { connections: [], fails: () => null, asked: [] });
      await openOn(t, { browser, context, origin: company.address, path: "/__entrar?quien=dueno", ready: "main" }, async (tools) => {
        const { page, origin } = tools, part = page.locator(".ok-profile-agent, .ok-panel"), done = page.locator(".ok-done");
        // Drawn, and with the answer of the connector: until then there is only the shape of what comes.
        const go = async () => { await page.goto(origin + "/next/perfil/?ver=agente"); await part.locator(".ok-connect, .ok-lets, .ok-note, .ok-problem").first().waitFor({ state: "attached" }); };
        const button = (text) => part.getByRole("button", { name: text }), confirm = (label) => part.locator(".ok-cut[data-asking]").getByRole("button", { name: label, exact: true }).click();
        const back = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
        /** The page at rest, in both colours: nothing goes out of it, and it names nothing that the company does not have. */
        const look = async (what) => {
          const { pageWidth, outside } = await page.evaluate(measureOverflow);
          assert.deepEqual([pageWidth <= context.viewport.width, outside], [true, []], what + ": nothing goes out on the right");
          assert.doesNotMatch(await part.innerText(), /Plane|Anuncios|CRM|Tableros|WhatsApp|MCP de|undefined|null|NaN|Invalid/);
          if (captures) for (const colorScheme of ["light", "dark"]) {
            await page.emulateMedia({ colorScheme });
            await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-mine-${what}-${colorScheme}.png`) });
          }
        };
        // To take a picture, WebKit writes a style that the page does not allow, and says so to the portal. Without pictures nothing may.
        const sent = () => tools.writes.filter((path) => !captures || path !== "/api/bff/v1/csp-informes");
        await use({ ...tools, go, look, part, done, button, confirm, back, sent });
      });
    });

    open("a team member sees who can let their agent prepare and the summary updates on return", async ({ page, origin, go, look, part, back }) => {
      await page.goto(origin + "/__entrar?quien=empleado");
      const mine = await wire.connect(db, ANA, { program: "Codex" });
      mine.areas.mcp = mine.areas.context = "write";
      await go();
      const header = part.locator(".ok-lets header");
      await header.getByText(/solo puede leer.*Lucía Roble.*Proponerle cambios/).waitFor({ timeout: 5000 });
      assert.doesNotMatch(await header.innerText(), /preparar preguntas/);
      if (context.viewport.width <= 820) await header.evaluate(el => el.scrollIntoView({ block: "center" }));
      await look("read-only");
      await page.route("**/api/bff/v1/profile-permissions", async route => {
        const response = await route.fetch(), json = await response.json();
        json.apps.find(app => app.id === "mcp").actions.editar.all = true;
        await route.fulfill({ response, json });
      });
      await back();
      await header.getByText(/ver y preparar preguntas/).waitFor({ timeout: 5000 });
    });

    open("a proposed answer shows the initials of the person who asked when no picture is available", async ({ page, go, part }) => {
      await wire.connect(db, OWNER);
      const request = { id: "one", question: "¿Cuándo abren?", client: { id: "one", name: "Calamiga" },
        asked_at: new Date().toISOString(), asked_by: { id: ANA, display_name: "Ana Alonso" },
        your_turn: true, drafted_program: "Codex", drafted_by: { id: OWNER }, state: "drafted" };
      await page.route("**/api/bff/v1/requests", route => route.fulfill({ json: { schema_version: "oiksys.requests.v1", mine: [], to_send: [], to_answer: [request] } }));
      await go();
      assert.equal(await part.locator(".ok-agent-now .ok-face").textContent(), "AA");
    });

    open("with none, it says how to connect one, and finds it as soon as the person comes back", async ({ page, origin, go, look, part, done, button, back }) => {
      await page.goto(origin + "/next/perfil/");
      await part.getByText("¿Qué programa usas?", { exact: true }).waitFor();
      await go();
      if (context.viewport.width <= 820) {
        await part.getByText("Se conecta desde el ordenador donde lo usas.", { exact: false }).waitFor();
        assert.equal(await button("Copiar").count(), 0);
        assert.equal(await part.locator("[download]").count(), 0);
        await look("none");
        return;
      }
      const download = page.waitForEvent("download");
      await part.getByRole("link", { name: "Descargar para Claude", exact: true }).click();
      assert.equal((await download).suggestedFilename(), "claude.mcpb");
      await part.getByText(/Ábrelo con doble clic/).waitFor();
      const manual = part.locator(".ok-connect-steps details");
      assert.equal(await manual.evaluate(el => el.open), false);
      await manual.getByText("¿No se abre claude.mcpb con doble clic?").click();
      assert.match(await manual.innerText(), /Extension Developer.+Install Extension.+claude\.mcpb/);
      await button("Ver la línea").click();
      const line = part.locator(".ok-secret code");
      assert.equal(await line.innerText(), `claude mcp add --scope user --transport http gestoria-alameda ${AGENTS.address}; claude mcp logout gestoria-alameda; claude mcp login gestoria-alameda`);
      await look("none");
      await button("Codex").click();
      assert.equal(await line.innerText(), `codex mcp add gestoria-alameda --url ${AGENTS.address}`);
      assert.match(await part.innerText(), /en el ordenador donde usas Codex/);
      await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (text) => { window.copied = text; } } }); });
      await button("Copiar").click();
      await button("Copiado").waitFor();
      assert.equal(await page.evaluate(() => window.copied), await line.innerText());

      await button("Ver si ya está conectado").click();
      await part.getByRole("status").filter({ hasText: "Todavía no hay ningún agente nuevo" }).waitFor();
      assert.equal(await button("Codex").getAttribute("aria-pressed"), "true", "the program that was chosen stays");
      // They say yes in another tab, and come back to this one.
      await wire.connect(db, OWNER, { program: "Codex", created_at: now, last_used_at: null });
      await back();
      await done.filter({ hasText: "Agente conectado" }).filter({ hasText: "Codex" }).waitFor();
      assert.match(await part.innerText(), /Todavía no ha entrado/);
      assert.equal(await button(/^Desconectar Codex/).count(), 1);
      assert.ok(await part.locator("h2").evaluate(title => title === document.activeElement));
      await part.getByText("Conectar otro agente", { exact: true }).click();
      await part.getByText("¿Qué otro programa usas?", { exact: true }).waitFor();
      assert.equal(await part.locator(".ok-connect-steps").count(), 0);
      await button("Ver la línea").click();
      const second = await wire.connect(db, OWNER, { program: "Codex", created_at: now + 1, last_used_at: null });
      await button("Ver si ya está conectado").click();
      await page.waitForFunction(id => document.activeElement?.closest(".ok-lets")?.dataset.key === id, second.id);
      assert.equal(await button(/^Desconectar Codex/).count(), 2);
    });

    open("disconnecting asks once and says what will happen, and it is done when the server has said so", async ({ page, go, look, part, done, button, confirm, back, sent }) => {
      const mine = await wire.connect(db, OWNER, { created_at: now - DAY, last_used_at: now - 600 }), other = await wire.connect(db, OWNER, { program: "Codex", created_at: now - 2 * DAY });
      const theirs = await wire.connect(db, ANA, { program: "De otra persona" });
      await go();
      const text = await part.innerText();
      for (const said of [/Claude Code/, /El nombre lo pone el propio programa/, /ayer, \d{1,2}:\d{2}/, /Lee lo que sabemos de tus clientes, y lo que marques aquí\. Nunca aprueba, envía ni borra, ni ve más que tú\./]) assert.match(text, said);
      assert.doesNotMatch(text, /De otra persona/);
      await look("two");
      await button(/^Desconectar Claude Code/).click();
      assert.match(await page.locator(".ok-cut[data-asking]").innerText(), /¿Desconectar Claude Code\?[^]*Dejará de entrar y no se puede deshacer\./);
      if (captures) await page.screenshot({ path: join(captures, `${name.replace(", ", "-")}-mine-asking.png`) });
      await confirm("Dejarlo");
      assert.deepEqual([sent(), mine.ended_at], [[], null]);
      await button(/^Desconectar Claude Code/).click();
      // Whoever is being asked is not interrupted by a read that nobody asked for.
      await back();
      await confirm("Sí, cortarlo");
      await done.filter({ hasText: "Agente desconectado" }).filter({ hasText: "Claude Code" }).waitFor();
      assert.deepEqual([mine.ended_by, other.ended_at, theirs.ended_at, sent()], ["person", null, null, ["/api/bff/v1/agents/" + mine.id]]);
      assert.equal(await button(/^Desconectar Claude Code/).count(), 0);
      await part.getByText("Desconectados en los últimos 30 días").click();
      assert.match(await part.innerText(), /Lo desconectaste tú/);
      // Coming back with nothing new leaves open what the person had open.
      await part.getByText("Conectar otro agente").click();
      if (context.viewport.width <= 820) {
        await part.locator(".ok-connect-there").waitFor();
        return;
      }
      await button("Ver la línea").click();
      await part.locator(".ok-secret code").waitFor();
      const asked = wire.asked.length;
      await back();
      while (wire.asked.length === asked) await page.waitForTimeout(20);
      await button("Ver si ya está conectado").click();
      await part.getByRole("status").filter({ hasText: "Todavía no hay ningún agente nuevo" }).waitFor();
      assert.equal(await part.locator(".ok-secret code").isVisible(), true);
    });

    open("what it may do is one line with its button for each thing, all in one column, and ending it is out of that list", async ({ page, go, look, part, done, button, sent }) => {
      const old = await wire.connect(db, OWNER, { program: "Codex", created_at: now - DAY }), mine = await wire.connect(db, OWNER, { created_at: now - 60 }), given = new Set([READS[1]]);
      await offer(page, given);
      await go();
      const first = part.locator(`[data-key="${mine.id}"]`), group = (name) => first.getByRole("group", { name, exact: true }), rows = (name) => group(name).getByRole("listitem");
      await group("Leer").locator("summary").click();
      assert.deepEqual([await rows("Leer").count(), await rows("Preparar cambios").count(), await group("Leer").getByText("Permitido", { exact: true }).count()], [READS.length, PROPOSALS.length, 1]);
      const column = async () => first.locator(".ok-let li .ok-grant i").evaluateAll((all) => [...new Set(all.map((one) => { const { left, right } = one.getBoundingClientRect(); return `${Math.round(left)} ${Math.round(right)}`; }))]);
      assert.equal((await column()).length, 1, "one column of buttons");
      assert.equal(await first.locator(".ok-let").getByRole("button", { name: /^Desconectar/ }).count(), 0);
      await first.getByText(`Le has dado 1 de ${ALL} permisos.`).waitFor();
      // Beside one that is given, the ones that are not say so. In a group with none given there is nothing to tell apart.
      const lacking = async (name) => await group(name).getByText("Sin permitir", { exact: true }).count();
      assert.deepEqual([await lacking("Leer"), await lacking("Preparar cambios")], [READS.length - 1, 0]);
      await look("permissions");
      await button("Permitir · " + PROPOSALS[2]).first().press("Enter");
      await first.getByText(`Le has dado 2 de ${ALL} permisos.`).waitFor();
      await page.waitForFunction((label) => document.activeElement?.getAttribute("aria-label") === label, "Quitar permiso · " + PROPOSALS[2]);
      assert.deepEqual([sent(), await group("Preparar cambios").getByText("Permitido", { exact: true }).count(), (await column()).length], [[`/api/bff/v1/agents/${mine.id}/proposals/${"6".repeat(64)}`], 1, 1]);
      assert.equal(await lacking("Preparar cambios"), PROPOSALS.length - 1);
      await done.filter({ hasText: `Permiso concedido` }).filter({ hasText: `«${PROPOSALS[2]}»` }).waitFor();
      // Of another one, only how many until somebody asks for them.
      const other = part.locator(`[data-key="${old.id}"]`);
      const shown = () => other.locator(".ok-let[open]").count();
      assert.equal(await shown(), 0);
      await other.getByText("Leer", { exact: true }).click();
      assert.equal(await shown(), 1);
    });

    open("the reason for an individual grant belongs to the kind of reading", async ({ page, go, part }) => {
      await wire.connect(db, OWNER, { created_at: now - 60 });
      const reads = [
        ["mail.written-by@1", "Buzón", "Ver en tu correo", "Se decide aparte, porque es tu correo."],
        ["slack.recent@1", "Slack", "Ver mensajes de un canal", "Se decide aparte, porque compara los perfiles del canal con los contactos del cliente."],
        ["oiksys-pages.draft@1", "Páginas", "Ver el borrador", "Este permiso se da por separado."],
      ];
      await page.route("**/api/bff/v1/agents", async route => {
        const response = await route.fetch(), body = await response.json();
        for (const agent of body.agents) agent.reads = reads.map(([id, app, purpose], i) => ({ id, app, purpose, stamp: String(i + 1).repeat(64), allowed: false }));
        await route.fulfill({ response, json: body });
      });
      await go();
      for (const [, , purpose, why] of reads) {
        const button = part.getByRole("button", { name: "Permitir · " + purpose, exact: true });
        assert.equal(await button.getAttribute("aria-description"), why);
      }
    });

    open("one press gives a group whole, and says what was refused; reading one's mail goes apart", async ({ page, go, look, part, done, sent }) => {
      await wire.connect(db, OWNER, { created_at: now - 60 });
      const given = new Set(), refused = new Set([PROPOSALS[1]]), group = (name) => part.getByRole("group", { name, exact: true }), whole = (name) => group(name).getByRole("button", { name: /^Permitir (?:los|el) / });
      await offer(page, given, refused);
      await go();
      assert.deepEqual([await whole("Leer").innerText(), await whole("Preparar cambios").innerText()], ["Permitir los dos que faltan", `Permitir los ocho que faltan`]);
      // Whoever only hears the button hears what it gives.
      assert.equal(await whole("Leer").getAttribute("aria-description"), READS.slice(0, 2).join(". "));
      assert.match(await group("Leer").getByRole("listitem").last().innerText(), /^Ver en tu correo[^]*Se decide aparte, porque es tu correo\./);
      await look("nothing-given");
      await whole("Leer").press("Enter");
      await done.filter({ hasText: "Permisos concedidos" }).filter({ hasText: `«${READS[0]}» y «${READS[1]}»` }).waitFor();
      assert.deepEqual([[...given], sent().length, await whole("Leer").count(), await group("Leer").getByRole("button", { name: /^Permitir · Ver en tu correo/ }).count()], [READS.slice(0, 2), 2, 0, 1]);
      await page.waitForFunction(() => document.activeElement?.matches("summary") && document.activeElement.querySelector("h4").textContent === "Leer");
      await whole("Preparar cambios").click();
      await group("Preparar cambios").getByRole("alert").filter({ hasText: `No se ha podido permitir «${PROPOSALS[1]}». Lo demás, sí.` }).waitFor();
      await part.getByText(`Le has dado ${ALL - 2} de ${ALL} permisos.`).waitFor();
      assert.deepEqual([await whole("Preparar cambios").innerText(), sent().length, await part.getByRole("alert").count(), await done.count()], ["Permitir el que falta", 2 + PROPOSALS.length, 1, 0]);
      await look("one-refused");
      refused.clear();
      await whole("Preparar cambios").click();
      await done.filter({ hasText: "Permiso concedido" }).filter({ hasText: `«${PROPOSALS[1]}»` }).waitFor();
      assert.deepEqual([given.size, await whole("Preparar cambios").count(), await part.getByRole("alert").count()], [ALL - 1, 0, 0]);
      // The answer to a letter is given and does not work yet: its line says what it lacks, until that is given too.
      const answer = group("Preparar cambios").getByRole("listitem").filter({ hasText: "Preparar una respuesta" }), lacks = "Para contestar, también tiene que poder leer tu correo.";
      assert.match(await answer.innerText(), new RegExp(`Permitido\\s+${lacks}`));
      await group("Leer").getByRole("button", { name: /^Permitir · Ver en tu correo/ }).click();
      await part.getByText(`Le has dado los ${ALL} permisos.`).waitFor();
      assert.equal(await part.getByText(lacks).count(), 0);
    });

    open("whoever gives many at once stays where they were, and reads how many and which: by their names up to three", async ({ page, go, look, part, done, button }) => {
      await wire.connect(db, OWNER, { created_at: now - 60 });
      const given = new Set(READS.slice(0, 2)), group = part.getByRole("group", { name: "Preparar cambios", exact: true }), top = () => group.evaluate((one) => one.getBoundingClientRect().top);
      // In Safari the line of one that is given is a pixel lower than the one of one that is not.
      const stays = async (was) => { const moved = Math.abs(await top() - was); assert.ok(moved < 8, `it moved ${Math.round(moved)} px`); };
      await offer(page, given);
      await go();
      await group.evaluate((one) => one.scrollIntoView({ block: "start" }));
      const before = await top();
      await button(`Permitir los ocho que faltan`).click();
      await done.filter({ hasText: "Permisos concedidos" }).filter({ hasText: `Los ocho que faltaban en «Preparar cambios»` }).waitFor();
      await stays(before);
      // Three that were taken away and are given back: each one by its name, also the longest ones.
      const back = PROPOSALS.slice(-3);
      for (const purpose of back) {
        await button("Quitar permiso · " + purpose).click();
        await done.filter({ hasText: "Permiso quitado" }).filter({ hasText: `«${purpose}»` }).waitFor();
      }
      assert.equal(await group.getByText("Sin permitir", { exact: true }).count(), back.length);
      await group.evaluate((one) => one.scrollIntoView({ block: "start" }));
      const again = await top();
      await button(`Permitir los tres que faltan`).click();
      await done.filter({ hasText: "Permisos concedidos" }).filter({ hasText: `«${back[0]}», «${back[1]}» y «${back[2]}»` }).waitFor();
      await stays(again);
      await look("three-given");
    });

    open("the three that any company has are kept by the server with one press, and each one is taken away alone", async ({ go, look, part, done, button }) => {
      const mine = await wire.connect(db, OWNER, { created_at: now - 60 }), kept = async () => (await db.query("SELECT operation FROM oiksys_app_read_grants WHERE connection_id=$1", [mine.id])).map((one) => one.operation.split("@")[0]).sort();
      await go();
      await button("Permitir los tres que faltan · Leer").click();
      // What the team has done is offered to whoever runs the company, and no press for the rest gives it.
      await part.getByText("Le has dado 3 de 4 permisos.").waitFor();
      assert.equal(await part.getByText("Este permiso se da por separado.", { exact: true }).count(), 1);
      await done.filter({ hasText: "Permisos concedidos" }).filter({ hasText: /«Leer lo que me espera en Inicio[^»]*», «Dejar en mi Inicio[^»]*» y «Buscar en OikSys[^»]*»/ }).waitFor();
      assert.deepEqual(await kept(), ["oiksys-home.leave", "oiksys-home.read", "oiksys.search"]);
      await look("three-reads");
      await button(/^Quitar permiso · Buscar en OikSys/).click();
      await part.getByText("Le has dado 2 de 4 permisos.").waitFor();
      assert.deepEqual([await kept(), await button("Permitir el que falta · Leer").count()], [["oiksys-home.leave", "oiksys-home.read"], 1]);
    });

    open("it is said that it ended also when the list cannot be read after it", async ({ go, part, done, button, confirm }) => {
      const one = await wire.connect(db, OWNER);
      await go();
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, null) : gone ? "down" : null;
      await button(/^Desconectar/).click();
      await confirm("Sí, cortarlo");
      await done.filter({ hasText: "Agente desconectado" }).waitFor();
      assert.match(await part.innerText(), /no podemos saber cuáles tienes conectados/);
      assert.equal(one.ended_by, "person");
    });

    open("when the connector does not answer it says that it cannot know, before and after ending one", async ({ page, go, look, part, done, button, confirm }) => {
      const one = await wire.connect(db, OWNER);
      wire.fails = () => "down";
      const over = (event) => page.waitForEvent(event, { predicate: (request) => request.url().endsWith("/api/bff/v1/agents"), timeout: 10_000 });
      const letGo = Promise.any([over("requestfinished"), over("requestfailed")]);
      await go();
      await letGo;  // an answer that nobody reads does not keep its connection
      assert.match(await part.innerText(), /no podemos saber cuáles tienes conectados/);
      assert.doesNotMatch(await part.innerText(), /ningún agente|Conectar tu agente/);
      await look("down");
      wire.fails = () => null;
      await button("Reintentar").click();
      const end = async () => { await button(/^Desconectar/).click(); await confirm("Sí, cortarlo"); };
      // It answers to who is there, and not to the order: it goes on connected, and it says so.
      wire.fails = (method) => method === "POST" ? "down" : null;
      await end();
      await part.getByText("Claude Code sigue conectado: no se ha podido desconectar.").waitFor();
      assert.equal(one.ended_at, null);
      // It is done and nobody hears it, not even when the list is asked for.
      let gone = false;
      wire.fails = (method) => method === "POST" ? (gone = true, "lost") : gone ? "down" : null;
      await end();
      await part.getByText("No sabemos si Claude Code se ha desconectado").waitFor();
      assert.doesNotMatch(await page.locator("main").innerText(), /Agente desconectado|ningún agente/);
      wire.fails = () => null;
      await button("Reintentar").click();
      await done.filter({ hasText: "Agente desconectado" }).filter({ hasText: "Claude Code" }).waitFor();
      await part.getByText("¿Qué programa usas?", { exact: true }).waitFor();
      assert.equal(await button(/^Desconectar/).count(), 0);
    });

    open("the answer of the browser is lost half way: the list says how it ended", async ({ page, go, done, button, confirm }) => {
      const one = await wire.connect(db, OWNER);
      await go();
      await page.route("**/api/bff/v1/agents/*", async (route) => { await route.fetch(); await route.abort(); });
      await button(/^Desconectar/).click();
      await confirm("Sí, cortarlo");
      await done.filter({ hasText: "Agente desconectado" }).waitFor();
      assert.equal(one.ended_by, "person");
    });

    open("many, with long names", async ({ go, look, part, button }) => {
      for (let i = 0; i < 8; i++) await wire.connect(db, OWNER, { program: i % 2 ? "Codex" : "Claude Code", created_at: now - i * DAY, last_used_at: i ? now - i * 600 : null });
      await wire.connect(db, OWNER, { program: "UnNombreSinEspacios".repeat(10), created_at: now });
      await wire.connect(db, OWNER, { program: "Asistente", verified: true, goes_to: "asistente-con-un-nombre-largo.example", created_at: now });
      await go();
      await look("many");
      assert.equal(await button(/^Desconectar/).count(), 5);
      await part.getByText("Ver 5 más").click();
      assert.equal(await button(/^Desconectar/).count(), 10);
      assert.match(await part.innerText(), /asistente-con-un-nombre-largo\.example/);
    });

    open("nothing of it for who may not connect one, for a guest, nor with the door closed", async ({ page, origin, go, part, button }) => {
      const answers = (url, change) => page.route(url, async (route) => { const answer = await route.fetch(), body = await answer.json(); change(body); await route.fulfill({ response: answer, json: body }); });
      const row = page.locator(".ok-profile-agent"), permits = async () => { await page.goto(origin + "/next/perfil/?ver=permisos"); await part.getByText("Y dentro de OikSys").waitFor(); await page.waitForFunction(() => !document.querySelector(".ok-panel .ok-block-wait")); };
      await wire.connect(db, OWNER);
      await answers("**/api/bff/v1/agents", (body) => { body.may_connect = false; });
      await go();
      // The owner is the one who gives it: they are not sent to ask somebody.
      await part.getByText(/Tu cuenta no tiene permiso para conectar un agente\. Dátelo en Administración\./).waitFor();
      assert.match(await part.innerText(), /Ahora no puede nada: tu cuenta no tiene permiso para usar agentes\./);
      assert.deepEqual([await part.locator("code").count(), await button(/^Desconectar/).count()], [0, 1]);
      await permits();
      assert.match(await part.innerText(), /Agentes/);
      await answers("**/auth/session", (body) => { delete body.capabilities.agents; });
      wire.asked.length = 0;
      await page.goto(origin + "/next/perfil/");
      await page.locator(".ok-profile:not([aria-busy]) .ok-profile-access").first().waitFor();
      assert.deepEqual([await row.count(), wire.asked], [0, []]);
      await permits();
      assert.doesNotMatch(await page.locator("main").innerText(), /agente/i, "neither its row nor the permissions name what nobody can connect");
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
