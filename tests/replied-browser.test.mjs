// The answer to a question of oneself is the first thing in Inicio until it is opened (docs/contracts/oiksys-requests-v1.md, «That it was answered»), on a computer and on a phone, and the agent
// of that person is told the same as their page.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, describe, test } from "node:test";
import { agencyWithAgents } from "../test-support/agency-agents.mjs";
import { companyWithApplications } from "../test-support/company-with-applications.mjs";
import { browsers, homeReady, openOn } from "../test-support/work-browser.mjs";

const closers = [], together = { after: (close) => closers.push(close) }, shots = process.env.OIKSYS_SHOTS, ANSWER = "Hasta el 4 de enero a las 14:00.\nDespués, solo en la tienda.";
let f;
// Only once there is a test to run: when the ones of the iPhone are asked for there is none here, and what was started would never be closed.
const office = async () => (f ??= await agencyWithAgents(together, await companyWithApplications(together), { hold: 0 }));
after(async () => { for (const close of closers.reverse()) await close(); });

/** Luis asks and Marta answers, by the routes of their pages. */
async function answered(question) {
  const { api: { luis, marta }, ok, clients } = f, client = clients["Obrador Lumbre"], id = randomUUID(), at = "/api/bff/v1/requests/" + id, [{ id: area }] = ok(await luis(`/api/bff/v1/clients/${client}/request-areas`)).areas;
  ok(await luis(at, "PUT", { client_id: client, area, question, about: null }));
  ok(await marta(at + "/draft", "PUT", { draft_id: null, title: "Encargos del roscón", text: ANSWER }));
  const { request: { draft, review } } = ok(await marta(at));
  ok(await marta(at + "/approve", "POST", { draft_id: draft.id, known: review.known, choice: "new", text_id: null }));
  return id;
}
for (const { name, launch, context, wide } of browsers().filter((one) => one.name.startsWith("chromium"))) describe(name, { skip: launch ? false : "the engine is not installed" }, () => {
  test("an answer is over what waits and is not counted; opening it reads it, it stays, and the next time it is gone", { timeout: 150_000 }, async (t) => {
    await office();
    const question = `¿Hasta cuándo se encarga el roscón, en ${wide ? "la tienda" : "el teléfono"}?`, id = await answered(question), agent = await f.connect("luis"), home = async () => { const { status, body } = await f.look(agent); assert.equal(status, 200, JSON.stringify(body)); return body; };
    const key = "requests:" + id, keyOf = ({ url }) => new URL(url, f.address).searchParams.get("abre"), { answers, count, notices, waits } = await home(), browser = await launch(), plain = (text) => text.replace(/\s+/g, " ").trim();
    t.after(() => browser.close());
    // The last one is the first.
    assert.deepEqual([answers[0].title, answers[0].says, keyOf(answers[0])], ["Marta te ha contestado", question, key]);
    assert.ok(![...notices, ...waits].some(({ title }) => title === question), "it is told once");
    await openOn(t, { browser, context, origin: f.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
      const over = page.locator(`.ok-replies [data-key="${key}"]`), lead = page.locator(".ok-lead"), said = async () => plain(await page.locator("#ok-turns").innerText()), bell = async () => plain(await page.locator("[data-ok-arrived]").first().textContent());
      await homeReady(page);
      assert.deepEqual([await over.count(), plain(await over.locator(".ok-row-main").innerText()), await over.getAttribute("data-key")], [1, `Marta te ha contestado ${question} · Obrador Lumbre`, await page.locator(".ok-turns .ok-turn").first().getAttribute("data-key")]);
      // Nobody waits for them there: the number is the one of what waits, and what leads is the first of it.
      const before = await said(), told = await bell();
      assert.equal(count, waits.length);
      if (wide) assert.notEqual(plain(await lead.locator(".ok-lead-title").innerText()), question);
      assert.ok(!writes.some((path) => path.endsWith("/opened")), "looking at the list opens nothing");
      if (shots) await page.screenshot({ path: `${shots}/replied-list-${wide ? "computer" : "phone"}.png` });
      const sent = page.waitForResponse((answer) => answer.url().endsWith(`/${id}/opened`));
      await over.locator(".ok-row-main").click();
      assert.equal((await sent).status(), 200);
      await lead.locator(".is-reply q").waitFor();
      const paper = plain(await lead.innerText());
      for (const text of [question, "Lo preguntaste tú", "Marta te ha contestado", plain(ANSWER), "Queda escrito en lo que sabemos de Obrador Lumbre", "«Encargos del roscón»"]) assert.ok(paper.includes(text), text + " in " + paper);
      // There is nothing else to press but the way there.
      assert.deepEqual((await lead.locator(".ok-lead-do").locator("a, button").allInnerTexts()).map(plain).map((text) => text.replace(/ Intro$/, "")), ["Abrir Obrador Lumbre"]);
      if (shots) await page.screenshot({ path: `${shots}/replied-open-${wide ? "computer" : "phone"}.png` });
      // The list does not move under the hand, and its notice is read.
      assert.deepEqual([await over.count(), await said()], [1, before]);
      assert.notEqual(await bell(), told);
      assert.ok(!((await home()).answers ?? []).some((one) => keyOf(one) === key), "and their agent is told the same");
      await page.goto(f.address + "/next/"); await homeReady(page);
      assert.deepEqual([await over.count(), await said()], [0, before]);
      assert.equal(writes.filter((path) => path.endsWith("/opened")).length, 1);
      // The address that their agent gave them still leads to it. On a phone it takes the place of the list.
      await page.goto(new URL(answers[0].url, f.address).href);
      await lead.getByText("Hasta el 4 de enero a las 14:00.").waitFor();
      assert.deepEqual([plain(await lead.locator(".ok-lead-title").innerText()), await over.count(), writes.filter((path) => path.endsWith("/opened")).length], [question, 0, 1]);
      if (shots) await page.screenshot({ path: `${shots}/replied-address-${wide ? "computer" : "phone"}.png` });
    });
  });
});
