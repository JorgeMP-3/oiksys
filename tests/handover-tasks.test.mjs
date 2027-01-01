// A fresh company with two projects. The handover changes what Bea may do here.
// She already belongs to both projects in the invented Plane and uses her own connection.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { bookshop, companyWithTasks, firstTasks, memberThere, someTasks } from "../test-support/company-with-tasks.mjs";
import { connector } from "../test-support/connected-agents.mjs";
import { uuid } from "../test-support/invented-plane.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }, { own: { name: "Taller del Prado" } });
const HUGO = uuid(0, 4), BEA = uuid(0, 6), team = { hugo: { id: HUGO, name: "Hugo Olmo" }, bea: { id: BEA, name: "Bea Soto" } };
const account = { id: memberThere, name: "Bea", email: "bea@example.test", key: "plane_api_member" };
const tasks = "plane-tasks", permissions = "/api/admin/permisos";

for (const { name, launch, context } of browsers(["computer"])) test(name + ": give two clients, with the work of only one", { timeout: 150_000, skip: launch ? false : "this engine is not installed" }, async t => {
  const wire = connector(), company = await start({ projects: someTasks(), people: [account], team, wire });
  t.after(company.close);
  const browser = await launch();
  t.after(() => browser.close());
  await openOn(t, { browser, context, origin: company.address, path: "/equipo/", ready: ".adp-row" }, async ({ page, api, origin }) => {
    const owner = (await api("/auth/session")).body.user.id;
    const grant = (user_id, clients, action = "leer") => ({ kind: "persona", user_id, app: tasks, action, clients });
    const [book, cafe] = await firstTasks(api, () => [grant(owner, "*"), grant(HUGO, "*")]);
    const read = async () => (await api(permissions)).body;
    const put = async changes => api(permissions, "PUT", { version: (await read()).version, changes });
    assert.equal((await put([grant(HUGO, [book, cafe], "terminar")])).status, 200);
    assert.equal((await api("/api/tareas/_key/people/" + BEA, "PUT", { account: account.email })).status, 200);

    await page.goto(origin + "/equipo/?abre=" + HUGO);
    await page.getByRole("button", { name: "Se va de la empresa" }).click();
    const panel = page.locator(".adp-alone"), face = who => panel.getByRole("button", { name: who, exact: true });
    const copy = who => panel.getByRole("checkbox", { name: who });
    await face("Bea").press("Enter");
    await panel.getByText("Bea verá las fichas y los datos de contacto.").waitFor();
    await panel.getByText(/proyecto de Plane o el canal de Slack/).waitFor();
    const work = copy(/Lo mismo que tenía Hugo en Librería.*Tareas.*ver sus tareas.*terminar sus tareas/);
    assert.equal(await work.isChecked(), false);
    await work.press("Space");
    await face("Mateo").click();
    assert.equal(await copy(/Para Mateo.*Librería/).isChecked(), false);
    assert.equal(await copy(/Para Bea.*Librería/).isChecked(), true);
    await face("Bea").click();
    await face("Mateo").click();
    await face("Bea").click();
    assert.equal(await work.isChecked(), false);
    await work.check();
    assert.equal(await copy(/Café/).isChecked(), false);
    await page.getByRole("button", { name: "Quitarle el acceso y dar los clientes" }).dblclick();
    await page.locator(".adp-shut").waitFor({ state: "attached" });
    const { exceptions } = await read();
    assert.deepEqual(exceptions[BEA], { clientes: { leer: [book, cafe].sort() }, [tasks]: { leer: [book], terminar: [book] } });
    const audit = (await api("/api/admin/audit?about=" + BEA)).body.entries.filter(row => row.handover);
    assert.equal(audit.length, 3);
    for (const row of audit) {
      assert.equal(row.actor.id, owner);
      assert.equal(row.handover.from.id, HUGO);
      assert.deepEqual(row.handover.clients, row.app === tasks ? [book] : [book, cafe].sort());
    }
    await page.goto(origin + "/equipo/?ver=registro");
    await page.getByText(/Diste a Bea.*Terminar.*Tareas.*Librería.*salida de Hugo/).first().waitFor();

    const mine = await wire.connect(company.db, BEA);
    await page.goto(origin + "/__entrar?quien=bea");
    assert.equal((await api("/api/bff/v1/clients/" + cafe + "/card")).status, 200);
    assert.equal((await api("/api/tareas/_key/me", "PUT", { key: account.key })).status, 200);
    assert.equal((await company.readApp(mine)).status, 404);
    const agent = (await api("/api/bff/v1/agents")).body.agents.find(one => one.id === mine.id);
    const readTasks = agent.reads.find(one => one.id === "plane-tasks.mine@1");
    assert.equal(readTasks.allowed, false);
    assert.equal((await api("/api/bff/v1/agents/" + mine.id + "/reads/" + readTasks.stamp, "PUT")).status, 200);
    assert.deepEqual((await company.readApp(mine)).body.items.map(one => one.client.id), [book]);
    const title = "Llamar al transportista";
    await page.goto(origin + "/next/");
    const row = page.locator(".ok-row", { hasText: title });
    await row.waitFor();
    assert.equal(await page.getByText("Cartel de Reyes").count(), 0);
    await page.waitForTimeout(300);
    await row.locator(".ok-row-main").click();
    await page.locator(".ok-lead").getByRole("button", { name: "Terminar", exact: true }).click();
    await page.locator(".ok-done-close").click();
    await page.locator(".ok-done", { hasText: "Terminada" }).getByText(title).waitFor();
    assert.equal(company.plane.projects[bookshop].tasks.find(one => one.name === title).state, "Hecha");
  });
});
