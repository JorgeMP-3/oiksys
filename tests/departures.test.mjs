import test, { after } from "node:test";
import assert from "node:assert/strict";
import { companyWithApplications, firstWeek, HUGO, hugoThere } from "../test-support/company-with-applications.mjs";

// The installation is loaded once per process. Each test still starts its own company and database.
const start = await companyWithApplications({ after });
const path = "/api/admin/departures", identities = "/api/admin/identities";
async function as(company, who) {
  const cookie = (await fetch(company.address + "/__entrar?quien=" + who, { redirect: "manual" })).headers.getSetCookie().map(line => line.split(";")[0]).join("; ");
  const { csrf_token } = await (await fetch(company.address + "/auth/session", { headers: { cookie } })).json();
  return async (url = path, body) => {
    const response = await fetch(company.address + url, { redirect: "manual", method: body ? "POST" : "GET",
      headers: { cookie, "content-type": "application/json", "x-csrf-token": csrf_token }, body: JSON.stringify(body) });
    return { status: response.status, ...await response.json().catch(() => null) };
  };
}

test("the record follows a shared link across pages without disclosing program settings", async t => {
  const company = await start();
  t.after(company.close);
  await firstWeek(company);
  const owner = await as(company, "dueno"), member = await as(company, "empleado"), audit = "/api/admin/audit";
  assert.equal((await member(audit)).status, 403);
  const { version } = await owner(), link = { action: "save", name: "Library", version, url: "https://library.example.test/",
    manage: "https://library.example.test/people", responsible: "Private contact" };
  assert.equal((await owner(path, link)).status, 200);
  assert.equal((await owner(path, link)).status, 409);
  const now = await owner(), id = now.programs.find(one => one.name === link.name).id;
  assert.equal((await owner(path, { ...link, id, version: now.version, name: "Archive" })).status, 200);
  assert.equal((await owner(path, { action: "remove", version: (await owner()).version, id })).status, 200);
  const events = [];
  let next;
  do {
    const page = await owner(audit + "?limit=1" + (next ? "&before=" + encodeURIComponent(next) : ""));
    assert.equal(page.status, 200);
    if (page.entries[0]?.kind === "aplicacion") events.push(page.entries[0]);
    next = page.next;
  } while (next && events.length < 3);
  assert.deepEqual(events.map(one => [one.action, one.program]), [
    ["link_removed", "Archive"], ["application_saved", undefined], ["link_added", "Library"],
  ]);
  assert.ok(events.every(one => one.actor?.id && one.target === null));
  assert.doesNotMatch(JSON.stringify(events), /library\.example|Private contact|responsible|manage|https:/);
  assert.equal((await owner(path, { ...link, version: (await owner()).version, name: "Private＠example.test" })).status, 200);
  const [last] = (await owner(audit)).entries.filter(entry => entry.kind === "aplicacion");
  assert.equal(last.action, "link_added");
  assert.equal(last.program, "");
});

test("an exit survives a lost answer, a changed list and an unavailable Plane, never a new lifetime", async t => {
  const company = await start();
  t.after(company.close);
  const { db, plane } = company, { ANA, OWNER } = await import("../test-support/tools.mjs");
  await firstWeek(company);
  const owner = await as(company, "dueno"), member = await as(company, "empleado"), guest = await as(company, "invitado");
  const order = (command, id = HUGO) => owner(identities, { orden: command, user_id: id });
  const lines = async () => (await owner()).departures;
  const program = (exit, name) => exit.programs.find(one => one.name === name);
  const read = async () => program((await lines())[0], "Plane");
  assert.deepEqual(await lines(), []);
  assert.equal((await member()).status, 403);
  assert.notEqual((await guest()).status, 200);
  assert.equal((await owner("/api/tareas/_key/membership", {})).status, 403);
  const link = { action: "save", name: "Library", version: 3, url: "https://library.example.test/", manage: "https://library.example.test/people", responsible: "Marta" };
  for (const bad of [{ name: "Sla\u200bck" }, { name: "sLack" }, { name: "Tareas" }, { name: "C i t a s" }, { url: "javascript:void(0)" }, { manage: "https://someone@other.example.test" }])
    assert.equal((await owner(path, { ...link, ...bad })).status, 400);

  const count = plane.asked.length;
  plane.fault = () => 503;
  assert.equal((await order("desactivar")).resultado, true);
  assert.equal((await order("desactivar")).resultado, false);
  assert.equal(plane.asked.length, count);
  const [exit] = await lines();
  assert.equal(exit.user_id, HUGO);
  assert.equal(exit.generation, undefined);
  assert.equal(program(exit, "Citas").kind, "integrated");
  assert.equal(program(exit, "Campañas").kind, "integrated");
  assert.equal(program(exit, "Panel de anuncios").kind, "integrated");
  assert.equal(program(exit, "Plane").manage, "https://plane.example.test/demo/settings/members");
  const check = { action: "check", event: exit.event, program: "plane" };
  const done = { action: "done", event: exit.event, program: program(exit, "Slack").id };
  assert.equal((await member(path, check)).status, 403);
  assert.equal((await member(path, done)).status, 403);
  assert.equal((await owner(path, { ...check, action: "done" })).status, 409);
  assert.ok((await owner(path, check)).saved);
  const since = (await read()).failed;
  assert.ok(since > 0);
  plane.fault = request => request.path.endsWith("members-lite/") ? "garbage" : null;
  await owner(path, check);
  assert.equal((await read()).failed, since);
  plane.fault = () => null;
  await owner(path, check);
  assert.equal((await read()).failed, null);
  assert.equal((await read()).finished, null);
  assert.ok(plane.asked.slice(count).every(request => request.method === "GET" && request.key === plane.people[0].key));
  assert.ok((await owner(path, done)).saved);
  const completed = program((await lines())[0], "Slack");
  assert.equal(completed.finished.id, OWNER);
  assert.ok(completed.checked > 0);
  await owner(path, done);
  assert.deepEqual(program((await lines())[0], "Slack"), completed);
  assert.equal((await owner(path, link)).status, 200);
  assert.equal((await owner(path, link)).status, 409);
  assert.equal(program((await lines())[0], "Library"), undefined);
  const hugo = plane.people.find(one => one.id === hugoThere);
  hugo.active = false;
  await owner(path, check);
  assert.ok((await read()).failed);
  assert.equal((await read()).finished, null, "an inactive account with the named email is inconclusive");

  await db.run("UPDATE identities SET name='Hugo Olmo' WHERE user_id=$1", [ANA]);
  await order("desactivar", ANA);
  const [other, previous] = await lines();
  assert.equal(previous.event, exit.event);
  assert.equal(other.user_id, ANA);
  assert.ok(program(other, "Library"));
  assert.ok(!program(other, "Slack").finished);
  plane.people[1].active = false;
  await owner(path, { ...check, event: other.event });
  assert.equal(program((await lines())[0], "Plane").finished.id, OWNER, "a verified inactive account is out");
  assert.notEqual((await member("/api/admin/roles")).status, 200);
  assert.notEqual((await member("/api/bff/v1/my-clients")).status, 200);
  assert.equal((await order("activar")).resultado, true);
  assert.equal((await lines()).length, 1);
  assert.equal((await owner(path, done)).status, 409);
  assert.equal((await order("desactivar")).resultado, true);
  const [again] = await lines();
  assert.notEqual(again.event, exit.event);
  assert.ok(!program(again, "Slack").finished);
  await owner(path, { ...check, event: again.event });
  assert.ok((await read()).failed, "a different generation cannot use the old account mapping");
  assert.equal((await read()).finished, null);
});

test("the person responsible is chosen by active team ID, for future departures only", async t => {
  const company = await start();
  t.after(company.close);
  const { db } = company, { ANA, OWNER } = await import("../test-support/tools.mjs");
  const { teamLinks } = await import("../src/departures.mjs");
  await firstWeek(company);
  const owner = await as(company, "dueno"), member = await as(company, "empleado");
  const { version, programs } = await owner(), slack = programs.find(one => one.name === "Slack");
  assert.equal(slack.responsible_id, undefined, "a name never becomes an ID by itself");
  const [person] = await db.query("SELECT name FROM identities WHERE user_id=$1", [ANA]);
  const change = { ...slack, action: "save", version, responsible: person.name, responsible_id: ANA };
  assert.equal((await member(path, change)).status, 403);
  assert.equal((await owner(path, { ...change, responsible_id: 7 })).status, 400);
  assert.equal((await owner(path, { ...change, responsible_id: OWNER })).status, 409);
  await db.run("UPDATE identities SET name=$1 WHERE user_id=$2", [person.name, HUGO]);
  assert.equal((await owner(path, change)).status, 200);
  assert.equal((await owner(path, change)).status, 409, "a lost answer and a repeated save");
  const listed = (await teamLinks(db)).find(one => one.id === slack.id);
  assert.deepEqual(Object.keys(listed).sort(), ["id", "name", "url"]);
  const cut = id => owner(identities, { orden: "desactivar", user_id: id });
  await cut(HUGO);
  const of = rows => rows.find(one => one.id === slack.id);
  assert.equal(of((await owner()).departures[0].programs).responsible_id, ANA);
  const next = { ...change, version: version + 1 };
  assert.equal((await owner(path, { ...next, responsible_id: HUGO })).status, 409, "disabled namesake");
  await db.run("UPDATE local_membership SET member_type='client' WHERE user_id=$1", [ANA]);
  assert.equal((await owner(path, next)).status, 409, "classification changed before the click");
  const { responsible_id, ...text } = next;
  assert.equal((await owner(path, text)).status, 200);
  const result = await owner();
  assert.equal(of(result.programs).responsible_id, undefined);
  assert.equal(of(result.departures[0].programs).responsible_id, ANA);
});
