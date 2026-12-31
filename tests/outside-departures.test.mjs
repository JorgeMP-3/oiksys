import test, { after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { companyWithChat, SLACK } from "../test-support/company-with-chat.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after }, {}, SLACK);
const { INSTALLED } = await import("../src/modules.mjs");
const { personalPrograms } = await import("../src/departures.mjs");
const path = "/api/admin/departures";
const card = { id: "mcp:slack", name: "Slack", kind: "link", personalKey: true };

async function open(t) {
  const other = randomUUID();
  const company = await start({ team: { second: { id: other, name: "Nora Vidal" } } });
  t.after(company.close);
  const { owner, member } = company;
  const order = async (user_id, command = "desactivar") => {
    const { status, body } = await owner.api("/api/admin/identities", "POST", { orden: command, user_id });
    assert.equal(status, 200);
    return body.resultado;
  };
  const read = async () => (await owner.api(path)).body;
  const exit = async (id = member.id) => (await read()).departures.find(one => one.user_id === id);
  return { ...company, other, order, read, exit };
}

test("a missing answer leaves a reminder but a known guest has none", async () => {
  const reminders = person => personalPrograms(null, { person }, randomUUID());
  assert.deepEqual(await reminders(async () => null), [card]);
  assert.deepEqual(await reminders(async () => { throw Error("unreadable"); }), [card]);
  assert.deepEqual(await reminders(async () => ({ member_type: "client" })), []);
});

test("a personal outside program survives removal from the installation and only a manual review closes it", async t => {
  const { owner, member, other, order, exit, read, permit, register, connect, keep, round, went } = await open(t);
  await permit([owner.id, "slack", "leer"], [member.id, "slack", "leer"]);
  await register();
  assert.equal((await connect(member, "marta")).status, 200);
  assert.ok(keep.own(member.id));
  const calls = went.length;
  assert.equal(await order(member.id), true);
  assert.equal(await order(member.id), false);
  await round();
  assert.ok(!keep.own(member.id));
  await order(other);
  assert.deepEqual((await exit(other)).programs, []);
  assert.deepEqual((await read()).programs, []);
  assert.deepEqual((await read()).projects, []);
  const installed = INSTALLED.get("slack");
  INSTALLED.delete("slack");
  try {
    const { event, programs } = await exit();
    assert.deepEqual(programs, [card]);
    const done = { event, action: "done", program: card.id };
    const write = body => owner.api(path, "POST", body);
    assert.equal((await write({ ...done, event: (await exit(other)).event })).status, 409);
    assert.equal((await write({ ...done, action: "check" })).status, 409);
    assert.equal((await write(done)).status, 200);
    const [closed] = (await exit()).programs;
    assert.equal(closed.finished.id, owner.id);
    assert.equal((await write(done)).status, 200);
    assert.deepEqual((await exit()).programs, [closed]);
    await order(member.id, "activar");
    assert.equal((await write(done)).status, 409);
    await order(member.id);
    assert.deepEqual((await exit()).programs, []);
    assert.equal(went.length, calls, "the administrator never contacts the program");
  } finally { INSTALLED.set("slack", installed); }
});

test("role grants, an exception and an unreadable permission are decided before disabling", async t => {
  const { owner, member, other, db, order, exit, permit } = await open(t);
  await db.run("INSERT INTO permisos_rol VALUES ('member','slack','leer',$1,$2,0)", [JSON.stringify("*"), owner.id]);
  await permit([other, "slack", "leer", []]);
  await order(other);
  assert.deepEqual((await exit(other)).programs, []);
  await order(member.id);
  assert.deepEqual((await exit()).programs, [card]);
  await order(other, "activar");
  await db.run("UPDATE permisos_persona SET clients=$1 WHERE user_id=$2 AND app='slack'", [JSON.stringify(["invalid"]), other]);
  assert.equal(await order(other), true);
  assert.deepEqual((await exit(other)).programs, [card]);
});

for (const { name, launch, context } of browsers().filter(one => one.name.startsWith("chromium"))) {
  test(name + " · a departure with and without a personal program", { skip: launch ? false : "the engine is not installed" }, async t => {
    const { address, member, permit, exit } = await open(t);
    await permit([member.id, "slack", "leer"]);
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: address, path: "/equipo/", ready: ".adm-row" }, async ({ page }) => {
        const panel = page.locator(".adm-exit");
        async function remove(who) {
          await page.locator(".adm-row .ok-row-main").filter({ hasText: who }).click();
          await page.locator(".ok-panel-do").getByRole("button", { name: "Más" }).click();
          await page.getByText("Quitar el acceso", { exact: true }).last().click();
          await page.locator(".ok-ask button[type=submit]").click();
          await panel.waitFor();
        }
        await remove("Nora Vidal");
        await panel.getByText("Todos los accesos revisados").waitFor();
        assert.doesNotMatch(await panel.innerText(), /Slack/);
        await page.goto(address + "/equipo/");
        await remove("Mateo Lino");
        await panel.getByText("Slack", { exact: true }).waitFor();
        assert.match(await panel.innerText(), /OikSys ya no puede usar su clave. Si tiene cuenta en Slack, ciérrala allí/);
        assert.doesNotMatch(await panel.innerText(), /Todos los accesos revisados/);
        assert.equal(await panel.locator("a").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await panel.getByText("Marcar hecho").press("Enter");
        await page.locator(".ok-done").getByRole("button", { name: "Cerrar" }).click();
        await panel.getByText("Todos los accesos revisados").waitFor();
        assert.ok((await exit()).programs[0].finished);
      });
    } finally { await browser.close(); }
  });
}
