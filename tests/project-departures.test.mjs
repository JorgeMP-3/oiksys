import test from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek, HUGO, hugoThere } from "../test-support/company-with-applications.mjs";
import { bookshop, cafe, memberThere } from "../test-support/company-with-tasks.mjs";

const path = "/api/admin/departures", permits = "/api/admin/permisos";
async function as(company, who) {
  const cookie = (await fetch(company.address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  const { csrf_token } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
  return async (body, url = path, method = body ? "POST" : "GET") => {
    const response = await fetch(company.address + url, { redirect: "manual", method,
      headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, ...await response.json().catch(() => null) };
  };
}

test("a check follows exactly the active client, project, person and current administrator", async t => {
  const company = await (await companyWithApplications(t))();
  t.after(company.close);
  const { db, plane } = company, { ANA } = await import("../test-support/tools.mjs");
  await firstWeek(company);
  const owner = await as(company, "dueno"), member = await as(company, "empleado");
  const directory = (await owner(null, "/api/admin/client-registry")).clients;
  const [book, other] = [bookshop, cafe].map(project => directory.find(one => one.plane?.project_id === project));
  const give = async (person, clients) => {
    const { version } = await owner(null, permits);
    const result = await owner({ version, changes: [{ kind: "persona", user_id: person, app: "clientes", action: "leer", clients }] }, permits, "PUT");
    assert.equal(result.status, 200);
  };
  const preview = (person, client) => ({ action: "preview", person, client: client.id });
  assert.equal((await member(preview(HUGO, book))).status, 403);
  const there = await owner(preview(HUGO, book));
  assert.equal(there.member, true);
  assert.equal(there.manage, "https://plane.example.test/demo/settings/projects/" + bookshop + "/members");
  assert.deepEqual(await owner(preview(HUGO, other)), { status: 200, member: false });
  assert.equal((await owner(preview(ANA, other))).member, true);
  assert.equal((await owner()).projects.length, 0);
  const start = plane.asked.length;
  await give(HUGO, [other.id]);
  assert.equal(plane.asked.length, start, "taking a client away never contacts Plane");
  const [waiting] = (await owner()).projects;
  assert.equal(waiting.client, book.id);
  assert.equal(waiting.person, HUGO);
  assert.equal(waiting.manage, there.manage);
  const check = { action: "project", id: waiting.id };
  assert.equal((await owner(preview(HUGO, book))).status, 409);
  plane.fault = request => request.project === bookshop ? 403 : null;
  assert.equal((await owner(check)).status, 200);
  const [failed] = (await owner()).projects;
  assert.ok(failed.failed > 0);
  plane.fault = () => null;
  await owner(check);
  const [checked] = (await owner()).projects;
  assert.equal(checked.failed, null);
  assert.ok(checked.checked > 0);

  await db.run("UPDATE role_assignments SET role='admin' WHERE user_id=$1", [ANA]);
  await give(ANA, [other.id]);
  const restricted = await as(company, "empleado");
  assert.equal((await restricted()).status, 200);
  assert.equal((await restricted()).projects.length, 0);
  assert.ok(!JSON.stringify(await restricted()).includes(book.name));
  const asked = plane.asked.length;
  assert.equal((await restricted(check)).status, 409);
  assert.equal((await restricted(preview(HUGO, book))).status, 409);
  assert.equal(plane.asked.length, asked);
  assert.equal((await restricted(preview(HUGO, other))).member, false);
  assert.equal(plane.asked.at(-1).key, plane.people.find(one => one.id === memberThere).key);

  await give(ANA, "*");
  // A return during a read cancels the answer, and a later withdrawal needs a new check.
  plane.after = async request => { if (request.project === bookshop) await give(HUGO, "*"); };
  assert.equal((await owner(check)).status, 409);
  assert.equal((await owner()).projects.length, 0);
  plane.after = () => {};
  await give(HUGO, [other.id]);
  const [next] = (await owner()).projects;
  assert.notEqual(next.id, waiting.id);
  assert.equal((await owner(check)).status, 409);
  plane.projects[bookshop].left = [hugoThere];
  await owner({ ...check, id: next.id });
  assert.deepEqual((await owner()).projects, []);
  assert.ok(plane.asked.slice(start).every(one => one.method === "GET"));
});
