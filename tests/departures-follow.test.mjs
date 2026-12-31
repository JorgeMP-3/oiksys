// What the follow-up of a departure does with many lines, with a key that Plane refused once, and with who may not close a line or cannot look
// (docs/contracts/oiksys-team-v1.md). The portal, Tareas, its way out and an invented Plane are the real ones of an installation.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { companyWithApplications, firstWeek, HUGO, hugoThere } from "../test-support/company-with-applications.mjs";
import { bookshop, cafe } from "../test-support/company-with-tasks.mjs";

const startCompany = await companyWithApplications({ after }), path = "/api/admin/departures", limit = { timeout: 90_000 };

async function open(t) {
  let ahead = 0;
  const now = () => Date.now() + ahead, company = await startCompany({ now });
  t.after(company.close);
  const { ANA, OWNER } = await import("../test-support/tools.mjs"), { db, plane, address } = company;
  await firstWeek(company);
  const as = async (who) => {
    const cookie = (await fetch(address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map((line) => line.split(";")[0]).join("; ");
    const { csrf_token } = await (await fetch(address + "/auth/session", { headers: { cookie } })).json();
    return async (body, url = path, method = body ? "POST" : "GET") => {
      const answer = await fetch(address + url, { redirect: "manual", method, headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: body && JSON.stringify(body) });
      return { status: answer.status, ...await answer.json().catch(() => null) };
    };
  };
  const owner = await as("dueno"), { clients } = await owner(null, "/api/admin/client-registry"), [book, coffee] = [bookshop, cafe].map((project) => clients.find((one) => one.plane?.project_id === project));
  const give = async (user_id, list, by = owner) => {
    const { version } = await owner(null, "/api/admin/permisos");
    assert.equal((await by({ version, changes: [{ kind: "persona", user_id, app: "clientes", action: "leer", clients: list }] }, "/api/admin/permisos", "PUT")).status, 200);
  };
  const order = async (command, user_id = HUGO) => assert.equal((await owner({ orden: command, user_id }, "/api/admin/identities")).resultado, true);
  const administers = (...who) => db.run("UPDATE role_assignments SET role='admin' WHERE user_id=ANY($1)", [who]);
  const inPlane = async (name = "Plane") => (await owner()).departures.map(({ event, programs }) => ({ event, ...programs.find((one) => one.name === name) }));
  return { company, db, plane, as, owner, ANA, OWNER, book, coffee, give, order, administers, inPlane, later: (ms) => { ahead += ms; } };
}

test("whoever takes a client away without having it reads that nobody has looked, and who can", limit, async (t) => {
  const { as, owner, ANA, book, coffee, give, administers, plane } = await open(t);
  await administers(ANA);
  await give(ANA, [coffee.id]);
  const ana = await as("empleado"), asked = plane.asked.length, preview = { action: "preview", person: HUGO, client: book.id };
  assert.deepEqual(await ana(preview), { status: 200, member: null, who: ["Marta Roble"] });
  await give(HUGO, [coffee.id], ana);
  const [line, ...more] = (await ana()).projects;
  assert.deepEqual([line.person, line.client, line.name, line.manage, line.who, line.due, more.length], [HUGO, null, null, null, ["Marta Roble"], false, 0]);
  assert.doesNotMatch(JSON.stringify(await ana()), new RegExp(`${book.id}|${book.name}|${bookshop}`), "which client it is stays with whoever has it");
  // Nothing else opens with it: one that he does not have, or that is not there, says the same as before.
  assert.equal((await ana(preview)).status, 409);
  assert.equal((await ana({ ...preview, client: "cl_" + "0".repeat(26) })).status, 409);
  assert.equal((await ana({ action: "project", id: line.id })).status, 409);
  assert.equal(plane.asked.length, asked, "Plane is not asked");
  const [whole] = (await owner()).projects.filter(({ person }) => person === HUGO);
  assert.deepEqual([whole.name, whole.due, whole.who], [book.name, true, undefined]);
  // Of somebody who has the client and not Tareas, the same is said. And with nobody left who can, nobody is named.
  const { version } = await owner(null, "/api/admin/permisos");
  await owner({ version, changes: [{ kind: "rol", role: "admin", app: "plane-tasks", action: "leer", clients: [coffee.id] }] }, "/api/admin/permisos", "PUT");
  assert.deepEqual((await owner()).projects.filter(({ person }) => person === HUGO).map(({ name, manage, who }) => [name, manage, who]), [[book.name, null, []]]);
});

test("the lines of somebody are closed only by whoever may take them out", limit, async (t) => {
  const { as, owner, ANA, OWNER, coffee, give, order, administers, inPlane, plane } = await open(t);
  await administers(ANA, HUGO);
  const ana = await as("empleado");
  await give(HUGO, [coffee.id]);
  const line = (await ana()).projects.find(({ person }) => person === HUGO), look = { action: "project", id: line.id };
  plane.projects[bookshop].left = [hugoThere];
  assert.equal((await ana(look)).status, 409);
  assert.equal(line.due, false);
  assert.equal((await owner(look)).status, 200);
  const { failed, checked } = (await owner()).projects[0];
  assert.ok(failed);
  assert.equal((await ana({ action: "confirm", id: line.id, checked })).status, 409);
  await order("desactivar");
  const [slack] = await inPlane("Slack"), [there] = await inPlane(), done = { action: "done", event: slack.event, program: slack.id }, check = { action: "check", event: slack.event, program: "plane" };
  assert.deepEqual([(await ana(done)).status, (await ana(check)).status], [409, 409]);
  assert.deepEqual([there.checked, there.due, (await ana()).departures[0].programs.find(({ id }) => id === "plane").due], [undefined, true, false]);
  assert.equal((await owner(check)).status, 200);
  assert.equal((await owner(done)).status, 200);
  assert.equal((await inPlane("Slack"))[0].finished.id, OWNER);
});

test("forty lines cost Plane one list, their administrator goes on working, and nobody looks again for a while", limit, async (t) => {
  const { db, owner, OWNER, order, inPlane, plane, later } = await open(t), key = "/api/tareas/_key/people/";
  const ids = Array.from({ length: 40 }, (_, n) => "00000088-0000-4000-8000-" + String(n + 1).padStart(12, "0"));
  for (const [n, id] of ids.entries()) {
    await db.run("INSERT INTO oiksys_users (id,status,created) VALUES ($1,'active',0)", [id]);
    await db.run("INSERT INTO identities VALUES ($1,'Invented',false)", [id]);
    await db.run("INSERT INTO local_membership VALUES ($1,'team')", [id]);
    await db.run("INSERT INTO role_assignments VALUES ($1,'member',$2,0)", [id, OWNER]);
    plane.people.push({ id: id.replace("00000088", "00000089"), name: "Invented", email: `p${n}@example.test`, key: id });
    assert.equal((await owner({ account: `p${n}@example.test` }, key + id, "PUT")).status, 200);
  }
  for (const id of ids) await order("desactivar", id);
  later(60_000);
  /** What the page does by itself: only the lines that are due, one after another. */
  const visit = async () => { for (const { event, due } of await inPlane()) if (due !== false) await owner({ action: "check", event, program: "plane", auto: true }); };
  const asked = () => plane.asked.length, before = asked();
  await visit();
  assert.ok(asked() - before < 10, `${asked() - before} requests`);
  assert.ok((await inPlane()).every((one) => one.checked && one.failed === null && one.due === false));
  assert.equal((await owner(null, "/api/tareas/v1/inicio")).status, 200);
  // Coming back to the page costs nothing. The button does look, and it does not read what was read before.
  const then = asked();
  await visit();
  assert.equal(asked(), then);
  const [last] = await inPlane(), out = plane.people.find(({ id }) => id === ids.at(-1).replace("00000088", "00000089"));
  out.active = false;
  await owner({ action: "check", event: last.event, program: "plane" });
  assert.ok((await inPlane())[0].failed, "it is read again: he is not there as before");
  later(5 * 60_000);
  assert.ok((await inPlane()).every(({ due }) => due));
  // A person who is using their minute keeps half of it: the page leaves the rest for another visit, and does not say that it could not look.
  for (let n = 0; n < 15; n++) await owner({ action: "check", event: last.event, program: "plane" });
  later(21_000);
  const [, other] = await inPlane(), spent = asked();
  assert.deepEqual(await owner({ action: "check", event: other.event, program: "plane", auto: true }), { status: 200, saved: false });
  assert.deepEqual([asked(), (await inPlane())[1]], [spent, other]);
});

test("a key that Plane refused once is asked about again a minute later, and until then it says that it is the key", limit, async (t) => {
  const { owner, order, inPlane, plane, later } = await open(t);
  await order("desactivar");
  const [{ event }] = await inPlane(), look = () => owner({ action: "check", event, program: "plane" });
  plane.fault = () => 403;
  const said = [await look()];
  plane.fault = () => null;
  const asked = plane.asked.length;
  said.push(await look());
  assert.deepEqual([plane.asked.length, Boolean((await inPlane())[0].failed)], [asked, true], "once a minute at most, as Tareas does");
  later(61_000);
  said.push(await look());
  const [line] = await inPlane();
  assert.deepEqual([line.failed, line.finished], [null, null], "he is still in");
  assert.deepEqual(said, [{ status: 200, saved: true, why: "no_key" }, { status: 200, saved: true, why: "no_key" }, { status: 200, saved: true }]);
});
