// What its person was writing when their agent took the letter back is theirs, also what arrives after it (oiksys-unsent-v1.md, «When the agent changes it or takes it back»), and the no of an old page
// is not for the letter that came in the place of the one that it had (oiksys-proposals-v1.md, «The yes»). By request, and with the page as a person uses it.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { companyWithMail } from "../test-support/company-with-mail.mjs";
import { LIST, WRITE, writingAgency } from "../test-support/mail-agency.mjs";
import { browsers, homeReady } from "../test-support/work-browser.mjs";

const start = await companyWithMail({ after }), limit = { timeout: 120_000 }, UNSENT = "/api/bff/v1/unsent", SUBJECT = "La oferta", ITS = "Inés, son 30 euros.", shots = process.env.OIKSYS_SHOTS;
const good = ({ status, body }) => { assert.equal(status, 200, JSON.stringify(body)); return body; }, code = ({ status, body }) => [status, body?.error?.code ?? body?.error ?? null];
const computer = browsers().find(({ name, wide }) => name.startsWith("chromium") && wide);

async function open(t) {
  const all = await writingAgency(t, start), { member, mine, ask, list, db } = all;
  good(await all.send());
  const write = async (text = ITS, replaces) => { const { id } = good(await ask(mine, { operation: WRITE, input: { to: "Inés", subject: SUBJECT, text }, ...(replaces ? { replaces } : {}) })); return (await list()).find(one => one.id === id); };
  const keep = (one, words, who = member) => who.api(UNSENT, "PUT", { thing: "change:" + one.id, mark: randomUUID(), words: words && { seen: one.seen, subject: SUBJECT, ...words } });
  const there = async () => (await list()).map(({ state, subject, parts: [{ text, reason }] }) => [state, subject, text, reason ?? null]), press = (one, decision, more = {}) => member.api(LIST, "POST", { id: one.id, decision, ...more });
  const stored = async ({ id }) => (await db.query("SELECT l.result, l.subject, p.shown, p.body, p.seals, p.people FROM oiksys_proposals l JOIN oiksys_proposal_parts p ON p.proposal_id=l.id WHERE l.id=$1", [id]))[0];
  return { ...all, write, keep, there, press, stored };
}

test("what arrives after the letter was taken back is in Inicio until its person has read it, the first words and the last, and no agent hears of it", limit, async t => {
  const { owner, mine, withdraw, letHome, home, write, keep, there, press, stored, db, member } = await open(t);
  await letHome();
  const told = async () => { const { prepared, waits, notices, count } = good(await home(mine)); return JSON.stringify([prepared.map(({ prepared: at, ...one }) => one), waits, notices.length, count]).replaceAll(/"(change|url|since)":"[^"]*"/g, ""); };
  // The first ones: nothing of theirs had arrived.
  const one = await write();
  good(await withdraw(mine, one.id));
  const kept = await stored(one), before = await told();
  assert.deepEqual([await there(), kept.subject, kept.body, kept.seals, kept.people, [SUBJECT, ITS].filter(word => kept.shown.includes(word))], [[], null, null, null, null, []], "no word of the agent is kept, nor shown");
  assert.deepEqual(code(await keep(one, { text: "De otra persona." }, owner)), [404, "not_found"]);
  assert.deepEqual(good(await keep(one, { text: "Inés, mejor" })), { kept: true, over: true });
  assert.deepEqual(await there(), [["ended", SUBJECT, "Inés, mejor", "withdrawn"]]);
  // And what is written after, whatever it is: the last is what stays. Gone back to nothing, nothing stays, and it can begin again.
  good(await keep(one, { text: "Inés, mejor te llamo yo.", subject: "Te llamo" }));
  assert.deepEqual([await there(), await told()], [[["ended", "Te llamo", "Inés, mejor te llamo yo.", "withdrawn"]], before]);
  assert.deepEqual([good(await keep(one, null)), await there()], [{ kept: false, over: true }, []]);
  good(await keep(one, { text: "Inés, mejor te llamo yo." }));
  // What is over takes no yes and no no, and with «Entendido» it goes. What arrives after that is nowhere.
  assert.deepEqual([code(await press(one, "approve", { seen: one.seen, text: "x", subject: "x" })), code(await press(one, "discard", { at: one.at })), (await there()).length], [[404, "not_found"], [404, "not_found"], 1]);
  good(await press(one, "read"));
  assert.deepEqual([code(await keep(one, { text: "Tarde." })), await there(), (await stored(one)).shown], [[404, "not_found"], [], null]);

  // A later one, over words that had arrived.
  const two = await write();
  good(await keep(two, { text: "Inés, lo miro" }));
  good(await withdraw(mine, two.id));
  good(await keep(two, { text: "Inés, lo miro y te digo." }));
  assert.deepEqual(await there(), [["ended", SUBJECT, "Inés, lo miro y te digo.", "withdrawn"]]);
  good(await press(two, "read"));

  // What they left blank does not come back with the words of the agent: with nothing of theirs there is no card.
  for (const [words, left] of [[{ text: " " }, []], [{ text: "", subject: "" }, []], [{ text: "", subject: "Otro asunto" }, [["ended", "Otro asunto", "Sin texto.", "withdrawn"]]], [{ text: "Solo el texto.", subject: " " }, [["ended", "Sin asunto", "Solo el texto.", "withdrawn"]]]])
    for (const late of [false, true]) {
      const blank = await write();
      if (!late) good(await keep(blank, words));
      good(await withdraw(mine, blank.id));
      if (late) good(await keep(blank, words));
      assert.deepEqual(await there(), left, JSON.stringify([words, late]));
      if (left.length) good(await press(blank, "read"));
    }

  // Who it was for goes with its day, and then nothing waits for any word. One that its person threw away never kept it.
  const three = await write();
  good(await withdraw(mine, three.id));
  assert.ok((await stored(three)).shown.includes("Inés"));
  await db.run("UPDATE oiksys_proposals SET made=made-86400000 WHERE id=$1", [three.id]);
  const four = await write();
  assert.deepEqual([(await stored(three)).shown, code(await keep(three, { text: "Tarde." }))], [null, [404, "not_found"]]);
  good(await press(four, "discard", { at: four.at }));
  assert.deepEqual([code(await keep(four, { text: "Tarde." })), await there(), (await member.api(UNSENT)).body.unsent], [[404, "not_found"], [], []]);
});

test("a no is for the letter that was on the screen, and one from a page of before is only good for a letter that never changed", limit, async t => {
  const { write, keep, there, press } = await open(t), old = await write(), now = await write("Inés, son 90 euros.", old.id);
  good(await keep(now, { text: "Inés, son 60." }));
  for (const more of [{ at: old.at }, {}]) assert.deepEqual([code(await press(old, "discard", more)), await there()], [[409, "changed"], [["prepared", SUBJECT, "Inés, son 90 euros.", null]]]);
  for (const more of [{ at: null }, { at: 1 }]) assert.deepEqual(code(await press(old, "discard", more)), [409, "changed"]);
  for (const [decision, more] of [["undo", { at: now.at }], ["read", { at: now.at }], ["discard", { at: now.at, seen: now.seen }]]) assert.equal((await press(now, decision, more)).status, 400);
  good(await press(now, "discard", { at: now.at }));
  assert.deepEqual(await there(), []);
  good(await press(await write(), "discard"));
  assert.deepEqual(await there(), []);
});

test("writing while the agent takes it back: every word is in Inicio, after a reload too, until «Entendido»; and «Descartar» on an old page throws nothing away", { ...limit, skip: !computer?.launch }, async t => {
  const { address, mine, withdraw, write, there, press } = await open(t), browser = await computer.launch();
  t.after(() => browser.close());
  const panelOf = async () => {
    const own = await browser.newContext(computer.context), page = await own.newPage();
    await page.clock.install();
    await page.goto(`${address}/__entrar?quien=empleado`);
    await homeReady(page);
    return { own, page, panel: page.locator(".ok-panel.is-changes"), text: page.locator(".ok-panel.is-changes").getByLabel("Tu correo") };
  };
  for (const first of [true, false]) {
    const one = await write(), { own, page, panel, text } = await panelOf();
    await text.waitFor();
    if (!first) { await text.fill("Inés, mejor"); await page.waitForTimeout(900); }
    // The save is on its way when the agent takes the letter back, and they go on writing.
    let go, held = new Promise(done => { go = done; }), came, asked = new Promise(done => { came = done; });
    await page.route("**" + UNSENT, async route => { if (route.request().method() === "PUT") { came(); await held; } await route.continue(); });
    await text.click();
    await page.keyboard.press("Control+A");
    await page.keyboard.type("Inés, mejor te");
    await asked;
    good(await withdraw(mine, one.id));
    await page.keyboard.type(" llamo yo");
    go();
    // Without waiting for the two minutes: the page says it as soon as it knows.
    await panel.getByText("Tu agente lo ha retirado", { exact: false }).first().waitFor();
    // The key that they were about to press does not take away what has just come to its place.
    await page.keyboard.press("Enter");
    await page.waitForTimeout(900);
    assert.deepEqual(await there(), [["ended", SUBJECT, "Inés, mejor te llamo yo", "withdrawn"]], String(first));
    assert.ok((await panel.innerText()).includes("Inés, mejor te llamo yo"), await panel.innerText());
    if (shots) for (const width of [1440, 360]) { await page.setViewportSize({ width, height: 800 }); await page.screenshot({ path: `${shots}/late-words-${first ? "first" : "later"}-${width}.png` }); await page.setViewportSize({ width: 1440, height: 900 }); }
    await page.reload();
    await homeReady(page);
    await panel.getByText("Inés, mejor te llamo yo").first().waitFor();
    await panel.getByRole("button", { name: "Entendido" }).click();
    await panel.waitFor({ state: "detached" });
    assert.deepEqual(await there(), []);
    await own.close();
  }
  // «Descartar» on a page that still has the letter of before.
  const old = await write(), { own, page, panel, text } = await panelOf(), refuse = panel.getByRole("button", { name: "Descartar" });
  await text.waitFor();
  await write("Inés, son 90 euros.", old.id);
  await refuse.click();
  await panel.getByText("Algo ha cambiado desde que lo abriste", { exact: false }).waitFor();
  assert.deepEqual([await text.inputValue(), await there()], ["Inés, son 90 euros.", [["prepared", SUBJECT, "Inés, son 90 euros.", null]]]);
  if (shots) for (const width of [1440, 360]) { await page.setViewportSize({ width, height: 800 }); await page.screenshot({ path: `${shots}/old-no-${width}.png` }); await page.setViewportSize({ width: 1440, height: 900 }); }
  await refuse.click();
  await panel.waitFor({ state: "detached" });
  assert.deepEqual(await there(), []);
  await own.close();
  assert.equal((await press(old, "discard")).status, 404);
});
