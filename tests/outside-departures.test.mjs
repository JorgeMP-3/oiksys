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
  assert.deepEqual((await read()).cards, [card]);
  assert.deepEqual((await read()).projects, []);
  const installed = INSTALLED.get("slack");
  INSTALLED.delete("slack");
  try {
    assert.deepEqual((await read()).cards, []);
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

test("the administrator's guide and footer get the current programs without people, addresses or departures", async t => {
  const { owner, member, order, permit, read } = await open(t);
  const query = path + "?catalogue=1";
  await permit([member.id, "slack", "leer"]);
  const saved = await owner.api(path, "POST", { action: "save", version: (await read()).version,
    name: "Biblioteca", url: "https://library.example.test/", manage: "https://library.example.test/admin", responsible: "Equipo" });
  assert.equal(saved.status, 200);
  await order(member.id);
  const { programs, cards, departures } = await read();
  assert.equal(departures.length, 1);
  assert.equal(programs.length, 1);
  assert.deepEqual(cards, [card]);
  assert.deepEqual((await owner.api(query)).body, { schema_version: "oiksys.departures.v1",
    catalogue: [{ id: programs[0].id, kind: "link", name: "Biblioteca" }], cards: [card] });
  assert.equal((await owner.api(query, "POST", { action: "remove", version: 1, id: programs[0].id })).status, 400);
  for (const bad of ["?catalogue=", "?catalogue=0", "?catalogue=1&catalogue=1", "?catalogue=1&leaving=" + member.id]) {
    assert.equal((await owner.api(path + bad)).status, 400);
  }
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

test("before anybody is taken out it is known which programs would be left with a key of theirs, and nothing is written", async t => {
  const { owner, member, other, permit, read } = await open(t);
  await permit([member.id, "slack", "leer"]);
  const leaving = (search, who = owner) => who.api(path + search);
  assert.deepEqual((await leaving("?leaving=" + member.id)).body, { schema_version: "oiksys.departures.v1", leaving: [card] });
  assert.deepEqual((await leaving("?leaving=" + other)).body.leaving, []);
  for (const bad of ["?leaving=", "?leaving=nora", "?who=" + other, `?leaving=${other}&leaving=${other}`]) assert.equal((await leaving(bad)).status, 400, bad);
  assert.equal((await leaving("?leaving=" + other, member)).status, 403);
  assert.equal((await leaving("?catalogue=1", member)).status, 403);
  assert.deepEqual((await read()).departures, []);
});

for (const { name, launch, context } of browsers().filter(one => one.name.startsWith("chromium"))) {
  test(name + " · a departure with and without a personal program", { skip: launch ? false : "the engine is not installed" }, async t => {
    const { address, member, permit, exit } = await open(t);
    await permit([member.id, "slack", "leer"]);
    const browser = await launch();
    try {
      await openOn(t, { browser, context, origin: address, path: "/equipo/", ready: ".adm-row" }, async ({ page }) => {
        const title = page.locator("#ok-admin-title"), slack = page.locator(".adp-door").filter({ hasText: "Slack" });
        await page.goto(address + "/equipo/?ver=aplicaciones");
        await page.locator(".adm-links .adm-who", { hasText: "Administración" }).getByText("Slack").waitFor();
        const card = page.locator('[data-program="mcp:slack"]');
        await card.getByText("Slack", { exact: true }).waitFor();
        assert.equal(await card.locator("h4 a, button").count(), 0, "a personal reminder cannot be assigned or edited");
        await page.goto(address + "/next/todo/");
        const words = "Si tiene cuenta en Slack, hay que cerrarla allí.";
        await page.locator(".ok-app-left", { hasText: words }).waitFor();
        await page.goto(address + "/next/guias/?abrir=baja");
        await page.locator(".ok-steps li").last().filter({ hasText: words }).waitFor();
        await page.goto(address + "/equipo/");
        async function remove(who) {
          await page.locator(".adp-row .ok-row-main").filter({ hasText: who }).click();
          await page.getByRole("button", { name: "Se va de la empresa" }).click();
          await page.getByText("Sigue abierto hasta que alguien se lo quite").waitFor();
        }
        const yes = () => page.getByRole("button", { name: "Quitarle el acceso" }).click();
        await remove("Nora Vidal");
        await page.locator(".adp-stays").getByText("OikSys no conoce ningún otro programa").waitFor();
        await yes();
        await title.filter({ hasText: "Nora ya está fuera de todo" }).waitFor();
        assert.equal(await page.locator(".adp-door").count(), 0);
        await page.goto(address + "/equipo/");
        // She reads that the key goes and the account stays before she presses.
        await remove("Mateo Lino");
        await page.locator(".adp-stays li").filter({ hasText: "Slack" }).getByText("OikSys dejará de usar su clave").waitFor();
        await yes();
        await title.filter({ hasText: "Falta sacar a Mateo de Slack" }).waitFor();
        assert.match(await slack.innerText(), /OikSys ya no puede usar su clave[\s\S]*Si tiene cuenta en Slack, ciérrala allí/);
        assert.equal(await slack.locator("a").count(), 0);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await slack.getByText("Ya está fuera").press("Enter");
        await page.locator(".ok-done").getByRole("button", { name: "Cerrar" }).click();
        await title.filter({ hasText: "Mateo ya está fuera de todo" }).waitFor();
        assert.ok((await exit()).programs[0].finished);
      });
    } finally { await browser.close(); }
  });
}
