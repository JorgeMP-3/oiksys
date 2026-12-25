// Mi perfil → «Tu rol» (oiksys-frame.v1): the role and department a person proposes, written to their
// profile without losing the rest of it, and the notice of Inicio for who has no confirmed role.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import test from "node:test";
import { build } from "../test-support/build.mjs";
import { framePage, profilePage } from "../src/render-frame.mjs";
import { tempDir } from "../test-support/tmp.mjs";
import { all, copyScripts, fakePage, settled } from "../test-support/frame-page.mjs";
import ES from "../public/_frame/v1/es.js";
import { emptyProfile, validateProfile } from "../public/profile-model.js";
import { ROLE_OPTIONS, patchMissing, profileFailure, proposalPatch, roleNotice, roleState, withProposal } from "../public/_frame/v1/profile-model.js";

// The texts as the build publishes them, with the visible name in.
const R = JSON.parse(JSON.stringify(ES.role).replaceAll("{marca}", "OikSys"));
// A profile as the previous interface leaves it: everything but the proposal must survive a save.
const KEPT = { version: 1, status: "skipped", proposed_role: null, proposed_department: null, theme: "dark", background: "warm", apps: ["plane", "crm"], interests: ["resultados"], block_order: ["today", "alerts"], dismissed: ["app:plane"] };

test("the state of the role: what is confirmed is of the session, what is proposed is of the profile", () => {
  assert.deepEqual(roleState({ role: null }, null), { confirmed: null, role: null, department: null, pending: false });
  assert.deepEqual(roleState({ role: null }, { proposed_role: "studio", proposed_department: "paid" }), { confirmed: null, role: "studio", department: "paid", pending: true });
  assert.deepEqual(roleState({ role: "paid" }, { proposed_role: "paid", proposed_department: null }), { confirmed: "paid", role: "paid", department: null, pending: false });
  assert.deepEqual(roleState({ role: "paid" }, { proposed_role: "studio" }), { confirmed: "paid", role: "studio", department: null, pending: true });
  // What is not one of the options is no proposal.
  assert.deepEqual(roleState({ role: "" }, { proposed_role: "toString", proposed_department: 7 }), { confirmed: null, role: null, department: null, pending: false });
  assert.deepEqual(ROLE_OPTIONS.map(([id]) => id), ["admin", "management", "studio", "paid", "accounts", "agile", "administration"]);
  assert.deepEqual([401, 403, 503, 0].map(profileFailure), ["ended", "failed", "failed", "failed"]);
});

test("what is saved: only the proposal changes; the rest of the profile comes back as it was, and «new» becomes «complete»", () => {
  assert.deepEqual(withProposal(KEPT, { role: "studio", department: "paid" }), { ...KEPT, proposed_role: "studio", proposed_department: "paid" });
  assert.deepEqual(withProposal(null, { role: "paid", department: "" }), { ...emptyProfile(), status: "complete", proposed_role: "paid", proposed_department: null });
  assert.deepEqual(["new", "skipped", "complete"].map((status) => withProposal({ ...KEPT, status }, { role: "paid", department: "paid" }).status), ["complete", "skipped", "complete"]);
  // Taking the proposal back is a proposal too; an unknown option is none. What comes out is a valid document.
  assert.deepEqual([withProposal(KEPT, { role: "", department: "" }).proposed_role, withProposal(KEPT, { role: "jefe", department: "constructor" }).proposed_department], [null, null]);
  for (const doc of [withProposal(KEPT, { role: "studio", department: "paid" }), withProposal(null, { role: "", department: "" })]) assert.deepEqual(validateProfile(doc), doc);
});

test("what the PATCH carries: the two keys of the proposal and nothing more; only a 405 is «there is no PATCH»", () => {
  assert.deepEqual(proposalPatch({ role: "studio", department: "paid" }), { proposed_role: "studio", proposed_department: "paid" });
  assert.deepEqual(proposalPatch({ role: "", department: "" }), { proposed_role: null, proposed_department: null });
  assert.deepEqual(proposalPatch({ role: "jefe", department: "constructor", theme: "dark", status: "complete" }), { proposed_role: null, proposed_department: null });
  assert.deepEqual([405, 400, 401, 403, 404, 500, 503, 0, undefined].map(patchMissing), [true, false, false, false, false, false, false, false, false]);
});

test("the notice of Inicio: only without a confirmed role, with two texts; neither the owner nor a guest", () => {
  assert.deepEqual([roleNotice({ role: null }, null), roleNotice({ role: null }, emptyProfile()), roleNotice({ role: null }, { proposed_role: "studio" })], ["propose", "propose", "pending"]);
  assert.deepEqual([roleNotice({ role: "paid" }, null), roleNotice({ role: "paid" }, { proposed_role: "studio" }), roleNotice({ role: null, is_owner: true }, null), roleNotice({ role: null, is_guest: true }, null), roleNotice(null, null)], [null, null, null, null, null]);
});

test("the markup: «Tu rol» opens Mi perfil and the notice of Inicio comes out hidden", () => {
  const site = { installation: { name: "Empresa Ejemplo", theme: "company" } }, lockup = "<svg></svg>";
  const profile = profilePage({ site, lockup });
  assert.match(profile, /<section class="ok-section" aria-labelledby="ok-s-role">\s*<h2 class="ok-h2" id="ok-s-role">Tu rol<\/h2>\s*<div class="ok-card ok-block" data-ok-role-form aria-busy="true">/);
  assert.ok(profile.indexOf('id="ok-s-role"') < profile.indexOf('id="ok-s-look"'));
  // The form is one; the role that the frame shows beside the name is written by the server (<!--ok:role-->), before it.
  assert.equal(profile.split("data-ok-role-form").length - 1, 1);
  assert.ok(profile.indexOf("<small><!--ok:role--></small>") > 0 && profile.indexOf("<small><!--ok:role--></small>") < profile.indexOf("data-ok-role-form"));
  assert.match(framePage({ site, lockup }), /<\/header>\s*<div data-ok-role-notice hidden><\/div>/);
  // The state of a missing Plane link comes before the role, hidden until the script knows it applies.
  assert.match(profile, /<\/header>\n<div class="ok-section" data-ok-profile-plane hidden><\/div>\n<section class="ok-section" data-ok-personal-tokens hidden><\/section>\n<section class="ok-section" aria-labelledby="ok-s-role">/);
  assert.match(profile, /<p class="ok-meta" data-ok-permissions-lede>Los permisos los da quien administra/);
});

test("Tu rol in a page: reading, proposing with PATCH and CSRF, the fallback to GET+PUT with 405, an error, a session expired and a double send", { skip: "the page of before; the one of the proposal is tested in profile-state, profile-rows and frame-entry" }, async (t) => {
  const dist = await tempDir(t, "frame-role-dist-");
  await build(dist);
  t.after(() => { for (const name of ["document", "matchMedia", "addEventListener", "localStorage", "location", "fetch"]) delete globalThis[name]; });
  const person = (user = {}) => ({ user: { id: "1", role: null, display_name: "Ana Nueva", is_guest: false, ...user }, capabilities: {}, csrf_token: "csrf-de-la-sesion" });
  // Mi perfil with its script started for this person; `profile` is what the first read answers.
  async function opened(session, first = (request) => request.answer(200, { profile: null, csrf_token: "otro" })) {
    const copy = await tempDir(t, "frame-role-");
    await copyScripts(dist, copy);
    const page = fakePage({ session });
    page.host = document.querySelector("[data-ok-role-form]");
    page.calls = () => page.asked.filter((request) => request.url === "/api/profile");
    page.text = () => page.host.textContent;
    page.form = () => all(page.host, (node) => node.tagName === "FORM")[0];
    page.selects = () => all(page.host, (node) => node.tagName === "SELECT");
    page.button = () => all(page.host, (node) => node.tagName === "BUTTON")[0];
    page.alerts = () => all(page.host, (node) => node.getAttribute("role") === "alert" && !node.hidden).map((node) => node.textContent);
    page.submit = (role, department) => { const [a, b] = page.selects(); a.value = role; b.value = department; return page.form().fire("submit"); };
    await import(pathToFileURL(join(copy, "_frame/v1/profile.js")).href);
    await settled();
    first(page.calls()[0]);
    await settled();
    return page;
  }

  await t.test("with no role or proposal: «Sin confirmar», and the form with the roles and departments of the installation", async () => {
    const page = await opened(person());
    assert.equal(page.calls().length, 1);
    assert.deepEqual([page.calls()[0].options.method ?? "GET", page.calls()[0].options.credentials, page.calls()[0].options.cache], ["GET", "same-origin", "no-store"]);
    assert.ok(page.text().startsWith(R.unconfirmed + R.nothing), page.text());
    assert.deepEqual(page.selects().map((select) => select.children.map((option) => [option.getAttribute("value"), option.textContent, option.hasAttribute("selected")])), [
      [["", "Sin propuesta", false], ["admin", "Administrador", false], ["management", "Gerencia / CEO", false], ["studio", "Estudio", false], ["paid", "Paid Media", false], ["accounts", "Cuentas", false], ["agile", "Agile Coach", false], ["administration", "Administración", false]],
      [["", "Sin propuesta", false], ["studio", "Estudio", false], ["paid", "Paid Media", false], ["accounts", "Cuentas", false], ["agile", "Agile", false], ["administration", "Administración", false], ["management", "Gerencia", false]]]);
    assert.deepEqual([page.button().textContent, page.button().getAttribute("type"), page.host.hasAttribute("aria-busy"), page.alerts()], [R.save, "submit", false, []]);
  });

  await t.test("with a confirmed role and another proposal: both things, and the proposal chosen in the form", async () => {
    const page = await opened(person({ role: "paid" }), (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "studio", proposed_department: "accounts" } }));
    assert.ok(page.text().startsWith(`${R.confirmed} Paid Media${R.proposed} Estudio. ${R.change}`), page.text());
    assert.deepEqual(page.selects().map((select) => select.children.filter((option) => option.hasAttribute("selected")).map((option) => option.getAttribute("value"))), [["studio"], ["accounts"]]);
    // Confirmed as proposed: nothing is pending.
    const same = await opened(person({ role: "paid" }), (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "paid" } }));
    assert.ok(same.text().startsWith(`${R.confirmed} Paid Media${R.role}`), same.text());
  });

  const HEADERS = { "Content-Type": "application/json", "X-CSRF-Token": "csrf-de-la-sesion" };
  const methods = (page, from = 0) => page.calls().slice(from).map((request) => request.options.method ?? "GET");
  // A BFF image without PATCH: the first save gets 405, and from then on the page reads and puts the whole document.
  async function withoutPatch(page) {
    page.submit("agile", "");
    await settled();
    page.calls().at(-1).answer(405, { error: "method_not_allowed" });
    await settled();
    page.calls().at(-1).answer(200, { profile: KEPT });
    await settled();
    page.calls().at(-1).answer(200, { profile: { ...KEPT, proposed_role: "agile" } });
    await settled();
    return page.calls().length;
  }

  await t.test("a pending proposal names who administers when the BFF knows; if not, the general sentence and no error", async () => {
    const pending = (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "studio" } });
    const admins = (page) => page.asked.filter((request) => request.url === "/api/bff/v1/administrators");
    const body = (...names) => ({ schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) });
    const today = `${R.unconfirmed}${R.proposed} Estudio. ${R.waits}`;
    async function named(user, respond) {
      const page = await opened(person(user), pending);
      // The general sentence is painted first, while the names are on their way.
      assert.ok(page.text().includes(user.role ? R.change : R.waits), page.text());
      assert.deepEqual([admins(page).length, admins(page)[0].options.credentials, admins(page)[0].options.cache], [1, "same-origin", "no-store"]);
      respond(admins(page)[0]);
      await settled();
      return page;
    }
    assert.ok((await named({}, (request) => request.answer(200, body("Ana Ruiz", "Luis Pardo")))).text().startsWith(`${R.unconfirmed}${R.proposed} Estudio. Lo confirma Ana Ruiz o Luis Pardo; hasta`));
    assert.ok((await named({ role: "paid" }, (request) => request.answer(200, body("Ana Ruiz")))).text().startsWith(`${R.confirmed} Paid Media${R.proposed} Estudio. Lo decide Ana Ruiz; hasta`));
    const many = await named({}, (request) => request.answer(200, body("Ana", "Luis", "Marta", "Olga", "Pablo")));
    assert.ok(many.text().startsWith(`${R.unconfirmed}${R.proposed} Estudio. Lo confirma Ana, Luis, Marta u otra persona que administra OikSys; hasta`), many.text());
    // A name is text, whatever it holds.
    const markup = await named({}, (request) => request.answer(200, body("<b>Ana</b>")));
    assert.ok(markup.text().includes("Lo confirma <b>Ana</b>; hasta"));
    assert.equal(all(markup.host, (node) => node.tagName === "B").length, 0);
    // No names, an older BFF, not allowed, a failure, no answer, not the contract: the general sentence, no alert.
    for (const respond of [(request) => request.answer(200, body()), (request) => request.answer(404, {}), (request) => request.answer(403, {}), (request) => request.answer(401, {}), (request) => request.answer(503, {}),
      (request) => request.fail(), (request) => request.answer(200, { administrators: [{ name: "Ana" }] }), (request) => request.answer(200, { schema_version: "oiksys.bff-administrators.v1", administrators: [{ id: 1 }] })]) {
      const page = await named({}, respond);
      assert.deepEqual([page.text().startsWith(today), page.alerts(), Boolean(page.form())], [true, [], true]);
    }
    // Nothing pending: nobody to wait for. The page still reads who administers once, for «Lo que puedes ver y hacer».
    assert.equal(admins(await opened(person())).length, 1);
    assert.equal(admins(await opened(person({ role: "paid" }), (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "paid" } }))).length, 1);
  });

  await t.test("the first day: at the top, what is missing (the Plane account) and whom to ask for it; the permissions name who gives them; a single read", async () => {
    const admins = (page) => page.asked.filter((request) => request.url === "/api/bff/v1/administrators");
    const body = (...names) => ({ schema_version: "oiksys.bff-administrators.v1", administrators: names.map((name) => ({ name })) });
    const link = () => document.querySelector("[data-ok-profile-plane]"), lede = () => document.querySelector("[data-ok-permissions-lede]");
    const P = ES.planeLink;
    // No Plane link and the person cannot connect it: the state before everything else, with the general sentence
    // first.
    const pending = (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "studio" } });
    const page = await opened({ ...person(), plane_connected: false, plane_connectable: false }, pending);
    assert.deepEqual([link().hidden, link().textContent], [false, P.title + P.ask.replace("{marca}", "OikSys")]);
    assert.equal(all(link(), (node) => node.tagName === "A").length, 0);
    // One read for the three places that name who administers, and all three change when it answers.
    assert.equal(admins(page).length, 1);
    admins(page)[0].answer(200, body("Ana Ruiz", "Luis Pardo"));
    await settled();
    assert.equal(link().textContent, P.title + "Tu trabajo, tus avisos y tus informes se leen de Plane con tu cuenta, y todavía no está conectada. Pídeselo a Ana Ruiz o Luis Pardo.");
    assert.equal(lede().textContent, "Los permisos los da Ana Ruiz o Luis Pardo. Esto es lo que se te aplica ahora.");
    assert.ok(page.text().includes("Lo confirma Ana Ruiz o Luis Pardo; hasta"), page.text());
    assert.equal(admins(page).length, 1);
    // The person can connect it: the button, back to this page, and nobody to ask for that.
    const self = await opened({ ...person(), plane_connected: false, plane_connectable: true });
    assert.deepEqual([link().hidden, link().textContent], [false, P.title + P.self + P.connect]);
    assert.deepEqual(all(link(), (node) => node.tagName === "A").map((a) => a.getAttribute("href")), ["/auth/plane/connect?next=%2Fnext%2F"]);
    admins(self)[0].answer(200, body("Ana Ruiz"));
    await settled();
    assert.equal(link().textContent, P.title + P.self + P.connect);
    assert.equal(lede().textContent, "Los permisos los da Ana Ruiz. Esto es lo que se te aplica ahora.");
    // A session with no connection signal leaves the block hidden. A linked session shows Plane's visible projects.
    // Without administrator names, the permissions lede stays as rendered.
    for (const [session, plane] of [[person(), ""], [{ ...person({ plane_role: 15, projects: [{}] }), plane_connected: true }, P.projectsTitle + P.projects(1)]]) {
      const linked = await opened(session);
      assert.equal(link().textContent, plane);
      const before = lede().textContent;
      admins(linked)[0].answer(403, {});
      await settled();
      assert.equal(lede().textContent, before);
    }
  });

  await t.test("saving: one PATCH with only the two keys and the CSRF of the session, without reading or writing the rest", async () => {
    const page = await opened(person());
    assert.equal(page.submit("studio", "paid").prevented, true);
    await settled();
    assert.deepEqual(methods(page), ["GET", "PATCH"]);
    assert.equal(page.button().disabled, true);
    const patch = page.calls()[1];
    assert.deepEqual([patch.url, patch.options.credentials, patch.options.cache, patch.options.headers], ["/api/profile", "same-origin", "no-store", HEADERS]);
    // Nothing of the rest of the document goes: what another tab changed there cannot be overwritten.
    assert.deepEqual(JSON.parse(patch.options.body), { proposed_role: "studio", proposed_department: "paid" });
    patch.answer(200, { profile: { ...KEPT, theme: "light", proposed_role: "studio", proposed_department: "paid" } });
    await settled();
    assert.ok(page.text().startsWith(`${R.saved}${R.unconfirmed}${R.proposed} Estudio. ${R.waits}`), page.text());
    assert.deepEqual([page.calls().length, page.button().disabled, page.alerts()], [2, undefined, []]);
    // The next save is a PATCH again, and taking the proposal back sends the two nulls.
    page.submit("", "");
    await settled();
    assert.deepEqual([methods(page, 2), JSON.parse(page.calls()[2].options.body)], [["PATCH"], { proposed_role: null, proposed_department: null }]);
  });

  await t.test("405 to the PATCH: it reads just before and writes the whole document with PUT, and does not try PATCH again in this load", async () => {
    const page = await opened(person());
    page.submit("studio", "paid");
    await settled();
    page.calls()[1].answer(405, { error: "method_not_allowed" });
    await settled();
    // The read just before the write, and no write until it answers.
    assert.deepEqual(methods(page), ["GET", "PATCH", "GET"]);
    assert.deepEqual([page.button().disabled, page.alerts()], [true, []]);
    // The document changed since the page was opened (another tab, the previous interface): what is saved is the fresh
    // one.
    page.calls()[2].answer(200, { profile: KEPT });
    await settled();
    const put = page.calls()[3];
    assert.deepEqual([put.options.method, put.options.credentials, put.options.headers], ["PUT", "same-origin", HEADERS]);
    assert.deepEqual(JSON.parse(put.options.body), { ...KEPT, proposed_role: "studio", proposed_department: "paid" });
    put.answer(200, { profile: { ...KEPT, proposed_role: "studio", proposed_department: "paid" } });
    await settled();
    assert.ok(page.text().startsWith(`${R.saved}${R.unconfirmed}${R.proposed} Estudio. ${R.waits}`), page.text());
    assert.deepEqual([page.calls().length, page.button().disabled, page.alerts()], [4, undefined, []]);
    // The second save of this page load does not ask PATCH again.
    page.submit("paid", "");
    await settled();
    assert.deepEqual(methods(page, 4), ["GET"]);
    // Without a profile yet, the save starts from the empty one and closes the first-time assistant of the previous
    // interface.
    page.calls()[4].answer(200, { profile: null });
    await settled();
    assert.deepEqual([methods(page, 4), JSON.parse(page.calls()[5].options.body)], [["GET", "PUT"], { ...emptyProfile(), status: "complete", proposed_role: "paid", proposed_department: null }]);
  });

  await t.test("double send: while a save is on its way, the second neither asks for nor writes anything", async () => {
    const page = await opened(person());
    page.submit("studio", "");
    page.submit("paid", "");
    await settled();
    assert.deepEqual(methods(page), ["GET", "PATCH"]);
    // Also while the fallback is on its way: one read, and one PUT with what was chosen last.
    page.calls()[1].answer(405, { error: "method_not_allowed" });
    await settled();
    page.form().fire("submit");
    await settled();
    assert.deepEqual(methods(page), ["GET", "PATCH", "GET"]);
    page.calls()[2].answer(200, { profile: null });
    await settled();
    page.form().fire("submit");
    await settled();
    assert.deepEqual(methods(page), ["GET", "PATCH", "GET", "PUT"]);
    assert.equal(JSON.parse(page.calls()[3].options.body).proposed_role, "paid");
  });

  await t.test("the PATCH fails without being a 405: it is said, what was chosen stays in the form, there is no GET or PUT, and a 401 is the end of the session", async () => {
    const page = await opened(person());
    for (const respond of [(request) => request.answer(400, { error: "invalid_profile" }), (request) => request.answer(403, { error: "csrf_failed" }), (request) => request.answer(500, {}), (request) => request.answer(503, {}), (request) => request.answer(404, {}), (request) => request.fail()]) {
      const before = page.calls().length;
      page.submit("studio", "paid");
      // A new try clears the message of the one before.
      assert.deepEqual(page.alerts(), []);
      await settled();
      respond(page.calls()[before]);
      await settled();
      assert.deepEqual([methods(page, before), page.alerts(), page.button().disabled, page.selects().map((select) => select.value)], [["PATCH"], [R.failed], false, ["studio", "paid"]]);
    }
    // It failed, it is not missing: the next save is a PATCH again, and one that works is said.
    page.submit("studio", "paid");
    await settled();
    assert.equal(page.calls().at(-1).options.method, "PATCH");
    // The session ended while writing: the form goes, and the way to sign in again is there.
    page.calls().at(-1).answer(401, {});
    await settled();
    assert.deepEqual([page.alerts(), page.form(), all(page.host, (node) => node.tagName === "A").map((link) => [link.textContent, link.getAttribute("href")])], [[ES.frame.noSession + ES.frame.again], undefined, [[ES.frame.again, "/next/"]]]);
  });

  await t.test("without PATCH: if the read before fails nothing is written; a failure leaves the button to try again and a 401 is the end of the session", async () => {
    const page = await opened(person());
    await withoutPatch(page);
    const attempt = async (...answers) => {
      const before = page.calls().length;
      page.submit("studio", "paid");
      await settled();
      for (const [i, respond] of answers.entries()) { respond(page.calls()[before + i]); await settled(); }
      return [methods(page, before), page.alerts(), page.button()?.disabled];
    };
    // The read before the write fails: no PUT at all, never a save with the rest at its defaults.
    assert.deepEqual(await attempt((request) => request.answer(503, {})), [["GET"], [R.failed], false]);
    assert.deepEqual(await attempt((request) => request.fail()), [["GET"], [R.failed], false]);
    // The write fails: said, and the button is there to try again; the next try clears the message.
    assert.deepEqual(await attempt((request) => request.answer(200, { profile: KEPT }), (request) => request.answer(503, {})), [["GET", "PUT"], [R.failed], false]);
    assert.deepEqual(await attempt((request) => request.answer(200, { profile: KEPT }), (request) => request.answer(400, { error: "invalid_profile" })), [["GET", "PUT"], [R.failed], false]);
    // A 405 of the PUT is a failure like any other: nothing loops.
    assert.deepEqual(await attempt((request) => request.answer(200, { profile: KEPT }), (request) => request.answer(405, {})), [["GET", "PUT"], [R.failed], false]);
    page.submit("studio", "paid");
    assert.deepEqual(page.alerts(), []);
    await settled();
    page.calls().at(-1).answer(200, { profile: KEPT });
    await settled();
    // The session ended while writing: the form goes, and the way to sign in again is there.
    page.calls().at(-1).answer(401, {});
    await settled();
    assert.deepEqual([page.alerts(), page.form(), all(page.host, (node) => node.tagName === "A").map((link) => [link.textContent, link.getAttribute("href")])], [[ES.frame.noSession + ES.frame.again], undefined, [[ES.frame.again, "/next/"]]]);
    // And while reading before the write.
    const other = await opened(person());
    const before = await withoutPatch(other);
    other.submit("studio", "");
    await settled();
    other.calls()[before].answer(401, {});
    await settled();
    assert.deepEqual([methods(other, before), other.alerts(), other.form()], [["GET"], [ES.frame.noSession + ES.frame.again], undefined]);
  });

  await t.test("if the proposal cannot be read on opening: it is said, with a retry, and with no form over an unknown state", async () => {
    const page = await opened(person(), (request) => request.answer(503, {}));
    assert.deepEqual([page.alerts(), page.form(), page.button().textContent, page.host.hasAttribute("aria-busy")], [[R.unread + ES.frame.retry], undefined, ES.frame.retry, false]);
    page.button().fire("click");
    await settled();
    page.calls()[1].answer(200, { profile: { ...KEPT, proposed_role: "agile" } });
    await settled();
    assert.ok(page.text().startsWith(`${R.unconfirmed}${R.proposed} Agile Coach.`), page.text());
    const ended = await opened(person(), (request) => request.answer(401, {}));
    assert.deepEqual([ended.alerts(), ended.form()], [[ES.frame.noSession + ES.frame.again], undefined]);
  });

  await t.test("Inicio warns only who has no confirmed role, and asks for nothing about the rest", async () => {
    async function home(user, respond) {
      const copy = await tempDir(t, "frame-role-");
      await copyScripts(dist, copy);
      const page = fakePage({ session: person(user) });
      page.notice = document.querySelector("[data-ok-role-notice]");
      page.notice.hidden = true;
      await import(pathToFileURL(join(copy, "_frame/v1/frame.js")).href);
      for (let i = 0; i < 20; i++) await settled();
      const calls = page.asked.filter((request) => request.url === "/api/profile");
      if (respond && calls[0]) { respond(calls[0]); await settled(); }
      const link = all(page.notice, (node) => node.tagName === "A")[0];
      return [calls.length, page.notice.hidden, page.notice.textContent, link?.getAttribute("href") ?? null];
    }
    const [propose, proposeAction] = R.notice.propose, [pending, pendingAction] = R.notice.pending;
    assert.deepEqual(await home({}, (request) => request.answer(200, { profile: null })), [1, false, propose + proposeAction, "/next/perfil/#ok-s-role"]);
    assert.deepEqual(await home({}, (request) => request.answer(200, { profile: { ...KEPT, proposed_role: "studio" } })), [1, false, pending + pendingAction, "/next/perfil/#ok-s-role"]);
    // Without an answer the notice would be a guess: nothing is said.
    assert.deepEqual(await home({}, (request) => request.answer(503, {})), [1, true, "", null]);
    assert.deepEqual(await home({}, (request) => request.fail()), [1, true, "", null]);
    // A confirmed role and the owner: no notice, no request and no script.
    assert.deepEqual(await home({ role: "paid" }), [0, true, "", null]);
    assert.deepEqual(await home({ role: null, is_owner: true }), [0, true, "", null]);
    const frame = await readFile(join(dist, "_frame/v1/frame.js"), "utf8");
    assert.match(frame, /if \(!session\.user\.role && !session\.user\.is_owner\) import\("\.\/role-notice\.js\?v=[0-9a-f]{16}"\)/);
    assert.equal(frame.split("./role-notice").length - 1, 1);
  });
});
