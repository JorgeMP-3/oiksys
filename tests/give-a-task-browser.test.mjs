// Mateo reads in Inicio the task that his agent prepared for Lucía, corrects its words and says yes once. In the windows of a computer. With OIKSYS_SHOTS, a folder, it leaves pictures.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { agency, GIVE, people } from "../test-support/agency.mjs";
import { cafe, companyWithTasks } from "../test-support/company-with-tasks.mjs";
import { task } from "../test-support/invented-plane.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithTasks({ after }), shots = process.env.OIKSYS_SHOTS, [chromium] = browsers();
const said = async (place) => (await place.innerText()).replace(/\s+/g, " ").trim();

test("a task for somebody is read whole, its words are corrected in their place, and one press puts it in Plane as they were left", { skip: !chromium.launch, timeout: 110_000 }, async (t) => {
  const { company, owner, agent, connect } = await agency(t, start), { plane } = company, browser = await chromium.launch();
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
    assert.match(await said(row), /Una tarea para Lucía Roble: «Enviar el presupuesto» Para el viernes 8 de enero de 2027 · Cubiertas Benimar/);
    await shot("1-list");
    await row.locator(".ok-row-main").click();
    await title.waitFor();
    const all = await said(panel);
    for (const what of ["Una tarea para Lucía Roble", "Tu agente propone poner una tarea en Plane", "Cubiertas Benimar", "para el viernes 8 de enero de 2027", "La tendrá en su Inicio", "Ya hay otra tarea abierta con ese nombre. Si dices que sí, habrá dos.", "Se crea en Plane con tu nombre."]) assert.ok(all.includes(what), what + " · " + all);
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
    await title.fill("Enviar el presupuesto de la cubierta");
    for (const one of [yes, panel.getByRole("button", { name: "Descartar", exact: true })]) assert.equal(await one.evaluate((button) => { const { top, bottom } = button.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight; }), true, "both answers are in sight");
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
