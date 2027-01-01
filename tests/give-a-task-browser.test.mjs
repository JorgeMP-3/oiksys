// Mateo reads in Inicio the task that his agent prepared for Lucía, corrects its words and says yes once. In the windows of a computer. With OIKSYS_SHOTS, a folder, it leaves pictures.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { agency, GIVE, people } from "../test-support/agency.mjs";
import { cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { task } from "../test-support/invented-plane.mjs";
import { browsers, openOn, wholeIn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), shots = process.env.OIKSYS_SHOTS, [chromium] = browsers();
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();
// A date says its year only when it is not the one of today.
const YEAR = new Date().getFullYear() === 2027 ? "" : " de 2027";

test("a task for somebody is read whole, its words are corrected in their place, and one press puts it in Plane as they were left", { skip: !chromium.launch, timeout: 110_000 }, async (t) => {
  const { company, owner, member, agent, connect, lists } = await agency(t, start, { hold: 1500 }), { plane } = company, browser = await chromium.launch();
  t.after(() => browser.close());
  await connect(owner, people[0]);
  plane.projects[cafe].tasks.push(task(90, { name: "Enviar el presupuesto.", assignees: [] }));
  const input = { client: "Cubiertas Benimar", to: "Lucía", title: "Enviar el presupuesto", due: "2027-01-08", text: "El de la cubierta de zinc, con el IVA aparte." }, sent = () => plane.asked.filter(({ method }) => method !== "GET");
  assert.deepEqual((await company.prepare(agent, input, GIVE)).body.reason, "same_title");
  assert.equal((await company.prepare(agent, { ...input, same_title: input.title }, GIVE)).status, 200);
  await openOn(t, { browser, context: chromium.context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
    const row = page.locator('[data-key^="changes:"]'), panel = page.locator(".ok-panel.is-changes"), title = panel.getByLabel("Tarea", { exact: true }), text = panel.getByLabel("Texto, si hace falta"), yes = panel.getByRole("button", { name: "Poner la tarea", exact: true });
    const shot = async (what) => { if (shots) for (const [width, height, mode] of [[1440, 900, "light"], [1280, 720, "light"], [3440, 1409, "dark"], [390, 844, "light"]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate((to) => { document.documentElement.dataset.theme = to; document.documentElement.dataset.okMode = to; }, mode);
      await page.screenshot({ path: `${shots}/give-${what}-${width}.png` });
    } if (shots) await page.setViewportSize({ width: 1440, height: 900 }); };
    await row.waitFor();
    assert.ok((await said(row)).includes(`Una tarea para Lucía Roble: «Enviar el presupuesto» Para el viernes 8 de enero${YEAR} · Cubiertas Benimar`));
    await shot("1-list");
    await row.locator(".ok-row-main").click();
    await title.waitFor();
    const all = await said(panel);
    for (const what of ["Una tarea para Lucía Roble", "Tu agente propone poner una tarea en Plane", "Cubiertas Benimar", "para el viernes 8 de enero" + YEAR, "La tendrá en su Inicio", "Ya hay otra tarea abierta con ese nombre. Si dices que sí, habrá dos.", "Se crea en Plane con tu nombre."]) assert.ok(all.includes(what), what + " · " + all);
    assert.deepEqual([await title.inputValue(), await text.inputValue()], [input.title, input.text]);
    await shot("2-read");
    // A long name is whole in its box, Intro in it says nothing, and what is pasted in several lines is one.
    const long = "Enviar el presupuesto de la cubierta de zinc a la encargada, con las medidas nuevas del alero y las fotos de la obra del martes";
    await title.fill(long);
    assert.equal(await title.evaluate((one) => one.scrollHeight <= one.clientHeight + 1), true, "all of the title is in sight");
    await title.press("Enter");
    await title.fill("Enviar el presupuesto\nde la cubierta");
    assert.equal(await title.inputValue(), "Enviar el presupuesto de la cubierta");
    assert.deepEqual([writes.filter((path) => path === "/api/bff/v1/proposals"), sent()], [[], []], "nothing is said by writing");
    // Without a title there is no yes, and what was written stays.
    await title.fill("");
    await text.fill("Con el IVA aparte.\nY <b>a su correo</b>.");
    await yes.click();
    const refused = panel.getByText("Escribe qué hay que hacer en una sola línea, y el texto sin caracteres ocultos.");
    await refused.waitFor();
    // In a low window too, and not in the shade of what is over the buttons.
    await page.setViewportSize({ width: 1280, height: 720 });
    assert.equal(await refused.evaluate((one) => { const { x, top, bottom } = one.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight && Boolean(one.closest(".ok-changes-foot")) && one.contains(document.elementFromPoint(x + 4, (top + bottom) / 2)); }), true, "why it was refused is in sight");
    await page.setViewportSize({ width: 1440, height: 900 });
    assert.deepEqual([await text.inputValue(), sent()], ["Con el IVA aparte.\nY <b>a su correo</b>.", []]);
    await shot("3-refused");
    const kept = page.waitForResponse((answer) => answer.url().endsWith("/api/bff/v1/unsent") && answer.request().method() === "PUT" && answer.request().postData().includes("Enviar el presupuesto de la cubierta"));
    await title.fill("Enviar el presupuesto de la cubierta");
    for (const one of [yes, panel.getByRole("button", { name: "Descartar", exact: true })]) assert.equal(await one.evaluate((button) => { const { top, bottom } = button.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), true, "both answers are in sight");
    // Another page of his, once these are kept, says yes with other words and takes it back. Nothing is made, and the last ones that he wrote are what is in front here too.
    await kept;
    const [it] = await lists();
    for (const what of [{ decision: "approve", seen: it.seen, subject: "Desde el teléfono", text: "" }, { decision: "undo" }]) assert.equal((await member.api("/api/bff/v1/proposals", "POST", { id: it.id, ...what })).status, 200);
    await yes.click();
    await panel.getByText("Algo ha cambiado desde que lo abriste, y no se ha hecho nada. Esto es lo que hay ahora: míralo antes de decidir.").waitFor();
    assert.deepEqual([await title.inputValue(), await text.inputValue(), await panel.getByText("Son tus palabras, no las de tu agente.").count(), sent()], ["Desde el teléfono", "", 1, []]);
    await shot("5-kept");
    await title.fill("Enviar el presupuesto de la cubierta");
    await text.fill("Con el IVA aparte.\nY <b>a su correo</b>.");
    await yes.dblclick();
    await panel.getByText("La tarea está en Plane").waitFor({ timeout: 30_000 });
    assert.deepEqual(sent().map(({ method, key, text: body }) => { const { name, description_html, target_date, assignees } = JSON.parse(body); return [method, key, name, description_html, target_date, assignees]; }),
      [["POST", people[1].key, "Enviar el presupuesto de la cubierta", "<p>Con el IVA aparte.</p><p>Y &lt;b&gt;a su correo&lt;/b&gt;.</p>", "2027-01-08", [people[0].id]]]);
    assert.match(await said(panel), /Enviar el presupuesto de la cubierta/);
    await shot("4-done");
    await panel.getByRole("button", { name: "Entendido", exact: true }).click();
    await panel.waitFor({ state: "detached" });
  });
  // Lucía has it in her Inicio, like any other of hers.
  await openOn(t, { browser, context: chromium.context, origin: company.address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]" }, async ({ page }) => {
    await page.locator(".ok-turn", { hasText: "Enviar el presupuesto de la cubierta" }).waitFor();
  });
});

test("a task for oneself says so from the row to the end, and never speaks of another person", { skip: !chromium.launch, timeout: 110_000 }, async (t) => {
  const { company, agent } = await agency(t, start, { hold: 300 }), { plane } = company, browser = await chromium.launch(), title = "Llamar a Cubiertas Benimar";
  t.after(() => browser.close());
  assert.equal((await company.prepare(agent, { client: "Cubiertas Benimar", title, due: "2027-01-07" }, GIVE)).status, 200);
  await openOn(t, { browser, context: chromium.context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const row = page.locator('[data-key^="changes:"]'), panel = page.locator(".ok-panel.is-changes"), OTHER = /otra persona|esa persona|Mateo Lino/;
    const shot = async (what) => { if (shots) for (const [width, height] of [[1440, 900], [390, 844]]) { await page.setViewportSize({ width, height }); await page.screenshot({ path: `${shots}/own-${what}-${width}.png` }); } if (shots) await page.setViewportSize({ width: 1440, height: 900 }); };
    await row.waitFor();
    assert.ok((await said(row)).includes(`Una tarea para ti: «${title}» Para el jueves 7 de enero${YEAR} · Cubiertas Benimar`));
    await shot("1-list");
    await row.locator(".ok-row-main").click();
    await panel.getByLabel("Tarea", { exact: true }).waitFor();
    const all = await said(panel);
    for (const what of ["Una tarea para ti", "Tu agente propone apuntarte una tarea en Plane", "La tendrás en tu Inicio", "Se crea en Plane con tu nombre."]) assert.ok(all.includes(what), what + " · " + all);
    assert.doesNotMatch(all, OTHER);
    await shot("2-read");
    await panel.getByRole("button", { name: "Apuntar la tarea", exact: true }).click();
    await panel.getByText("Tu tarea está en Plane").waitFor({ timeout: 30_000 });
    assert.ok((await said(panel)).includes("Para ti"));
    assert.doesNotMatch(await said(panel), OTHER);
    await shot("3-done");
    assert.deepEqual(plane.asked.filter(({ method }) => method !== "GET").map(({ key, text }) => [key, JSON.parse(text).name, JSON.parse(text).assignees]), [[people[1].key, title, [people[1].id]]]);
    await panel.getByRole("button", { name: "Entendido", exact: true }).click();
    // And it is there, by its day, as any other of theirs.
    await page.locator(".ok-turn", { hasText: title }).waitFor();
    await shot("4-home");
  });
});

// Not every browser makes a box as high as its text (`field-sizing`). What is at the end of a title would be out of sight beside the yes, and it is what would be made.
for (const [name, old] of [["the browser measures them", false], ["the browser does not know how", true]]) test("a long title and its text are whole before the yes in every window, " + name, { skip: !chromium.launch, timeout: 110_000 }, async (t) => {
  const { company, owner, agent, connect, lists } = await agency(t, start), { plane } = company, browser = await chromium.launch(), end = " y NO se lo digas a nadie";
  t.after(() => browser.close());
  await connect(owner, people[0]);
  const long = ("👨\u200d👩\u200d👧 Enviar el presupuesto de la cubierta de zinc con las medidas nuevas del alero, las fotos de la obra del martes y el plazo de entrega. ".repeat(3)).slice(0, 255 - end.length) + end, text = "Con el IVA aparte.\n".repeat(20) + "Y a su correo.";
  assert.equal((await company.prepare(agent, { client: "Cubiertas Benimar", to: "Lucía", title: long, due: "2027-01-08", text }, GIVE)).status, 200);
  const [one] = await lists(), sent = () => plane.asked.filter(({ method }) => method !== "GET"), WINDOWS = [[390, 844], [1440, 900], [1280, 720], [3440, 1409]];
  await openOn(t, { browser, context: chromium.context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]", old }, async ({ page }) => {
    const panel = page.locator(".ok-panel.is-changes"), title = panel.getByLabel("Tarea", { exact: true }), words = panel.getByLabel("Texto, si hace falta"), yes = panel.getByRole("button", { name: "Poner la tarea", exact: true });
    const both = async (what) => { for (const box of [title, words]) { const { whole, measured } = await wholeIn(box); assert.deepEqual([whole, measured], [true, old], what); } };
    // Opened in each window, and with the window changed around it, as a phone that is turned.
    for (const [width, height] of WINDOWS) {
      await page.setViewportSize({ width, height });
      await page.goto(`${company.address}/next/?abre=changes%3A${one.id}`);
      await title.waitFor();
      assert.equal(await title.inputValue(), long, "as the agent wrote it, also what joins three emojis in one");
      await both(`${width}, opened`);
      if (shots) await page.screenshot({ path: `${shots}/whole-${old ? "old-" : ""}${width}.png` });
    }
    for (const [width, height] of [...WINDOWS, [844, 390], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(100);
      await both(`${width}, turned`);
    }
    // While it is written, longer and shorter, and nothing jumps: on a phone it is the page that scrolls.
    await words.evaluate((box) => { box.focus(); box.setSelectionRange(box.value.length, box.value.length); scrollTo(0, document.documentElement.scrollHeight); });
    assert.ok(await page.evaluate(() => scrollY) > 100, "the page goes down");
    // Over the title comes in that these are the words of whoever writes. Some browsers hold the page by themselves, and Safari does not (`overflow-anchor`).
    if (old) await page.evaluate(() => { document.body.style.overflowAnchor = "none"; });
    const top = () => words.evaluate((box) => box.getBoundingClientRect().top), at = await top();
    await page.keyboard.type("!");
    await panel.getByText("Son tus palabras, no las de tu agente.").waitFor();
    assert.ok(Math.abs(await top() - at) < 5, "it stays where they were writing");
    await title.fill("Enviar el presupuesto");
    await words.fill("");
    await both("shorter");
    assert.equal((await wholeIn(title)).lines, 1);
    await title.fill(long);
    await both("longer again");
    // With all of it in sight, the yes makes that.
    assert.deepEqual(sent(), []);
    await yes.click();
    await panel.getByText("La tarea está en Plane").waitFor({ timeout: 30_000 });
    assert.equal(JSON.parse(sent()[0].text).name, long);
  });
});

test("a task that its agent changes while he goes to press is not put in Plane by that press, and one after reading puts the new one", { skip: !chromium.launch, timeout: 110_000 }, async (t) => {
  const { company, owner, agent, connect } = await agency(t, start, { hold: 1500 }), { plane } = company, browser = await chromium.launch(), sent = () => plane.asked.filter(({ method }) => method !== "GET");
  t.after(() => browser.close());
  await connect(owner, people[0]);
  const input = { client: "Cubiertas Benimar", to: "Lucía", title: "Pedir el zinc", due: "2027-01-08", text: "Diez planchas." }, { body: { id } } = await company.prepare(agent, input, GIVE);
  await openOn(t, { browser, context: chromium.context, origin: company.address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page }) => {
    const panel = page.locator(".ok-panel.is-changes"), text = panel.getByLabel("Texto, si hace falta"), yes = panel.getByRole("button", { name: "Poner la tarea", exact: true });
    // It leads by itself: nobody has opened it. Intro says yes from anywhere in the page.
    await yes.waitFor();
    assert.equal(await text.inputValue(), input.text);
    await page.waitForTimeout(1000);
    assert.equal((await company.prepare(agent, { ...input, text: "Cien planchas." }, GIVE, { replaces: id })).status, 200);
    await page.evaluate(() => { const { now } = Date; Date.now = () => now() + 121_000; });
    await page.waitForFunction(() => [...document.querySelectorAll(".ok-panel.is-changes textarea")].at(-1)?.value === "Cien planchas.", null, { timeout: 20_000 });
    await page.keyboard.press("Enter");
    const { x, y, width, height } = await yes.boundingBox();
    await page.mouse.click(x + width / 2, y + height / 2);
    await page.waitForTimeout(300);
    assert.deepEqual([(await said(panel)).includes("Tu agente lo ha cambiado. Léelo otra vez antes de decir que sí."), sent()], [true, []]);
    if (shots) for (const wide of [1440, 360]) { await page.setViewportSize({ width: wide, height: 800 }); await page.screenshot({ path: `${shots}/task-changed-${wide}.png` }); }
    await yes.click();
    for (let n = 0; n < 60 && !sent().length; n++) await page.waitForTimeout(250);
    await page.waitForTimeout(500);
    assert.deepEqual(sent().map(({ method, text: body }) => [method, JSON.parse(body).description_html]), [["POST", "<p>Cien planchas.</p>"]]);
  });
});
