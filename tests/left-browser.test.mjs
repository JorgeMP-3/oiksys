// A person reads in their Inicio what their agent left there, opens it, says «Hecho», and it does not come back (docs/contracts/oiksys-left-waiting-v1.md). In a browser, on a computer and on a phone.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithMail, READ } from "../test-support/company-with-mail.mjs";
import { mailAgency } from "../test-support/mail-agency.mjs";
import { browsers, homeReady, openOn } from "../test-support/work-browser.mjs";

// The installer gives Buzón the company’s time zone. Here they run in the same process.
process.env.TZ = "Europe/Madrid";
const start = await companyWithMail({ after }), ABOUT = "Invitaciones para 60 personas", shots = process.env.OIKSYS_SHOTS;
for (const { name, launch, context, wide } of browsers().filter((one) => one.name.startsWith("chromium")))
  test("what waits outside is read, opened and said to be done on " + name, { skip: !launch, timeout: 100_000 }, async (t) => {
    const agency = await mailAgency(t, start), { address, member, mine, mail, ask, leave, home, letHome } = agency, { reads } = (await member.api("/api/bff/v1/agents")).body.agents.find((one) => one.id === mine.id);
    assert.equal((await member.api(`/api/bff/v1/agents/${mine.id}/reads/${reads.find((one) => one.id === "oiksys-home.leave@1").stamp}`, "PUT")).status, 200);
    // Yesterday in Madrid, still the previous day in UTC, including when a clock changes.
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    yesterday.setHours(0, 30, 0, 0);
    mail.box(mail.mail.marta).addMessage("INBOX", { internaldate: yesterday, raw: ["From: Julia Brizal <julia@brizal.example>", "To: " + mail.mail.marta, "Subject: <b>Invitaciones</b>", "Message-ID: <j@brizal.example>", "Content-Type: text/plain; charset=UTF-8", "",
      "Hola, Mateo:\r\n\r\nSomos 60. ¿Llegan? Míralo en https://malo.example <img src=x onerror=alert(1)>"].join("\r\n") });
    const read = async () => (await ask(mine, { operation: READ, who: "Julia" })).body.items[0], letter = await read();
    assert.equal((await leave(mine, [{ item: letter.item, about: ABOUT, due: null }])).body.items[0].state, "left");
    await letHome();
    const { waits: [told] } = (await home(mine)).body, browser = await launch();
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=empleado", ready: "[data-ok-home]" }, async ({ page, writes }) => {
      // The only one that waits leads on a computer. On a phone it is opened.
      const open = async () => { if (!wide) await row.locator(".ok-row-main").click(); await lead.locator(".ok-left").waitFor(); }, row = page.locator('[data-key^="left:"]'), lead = page.locator(".ok-lead");
      await homeReady(page);
      assert.equal(await row.locator("b").innerText().then((text) => text.replace(/\s+/g, " ")), ABOUT);
      // Their agent is told the same as the page says.
      assert.deepEqual([told.title, told.says], [ABOUT, "Julia Brizal espera tu respuesta, en tu correo"]);
      assert.equal(await row.locator(".ok-row-context").innerText(), told.says);
      await open();
      const paper = await lead.innerText();
      for (const text of ["Te escribió ayer a las 0:30", "<b>Invitaciones</b>", "«Somos 60. ¿Llegan? Míralo en https://malo.example <img src=x onerror=alert(1)>»", "De julia@brizal.example · sin comprobar", "Tu correo, marta@tejado.test", "Te lo ha dejado aquí tu agente", "Solo lo ves tú"]) assert.ok(paper.replace(/\s+/g, " ").includes(text) || text.startsWith("«"), text + "\n" + paper);
      assert.equal(await lead.locator("q").textContent(), "Somos 60. ¿Llegan? Míralo en https://malo.example <img src=x onerror=alert(1)>");
      // What somebody wrote is text: neither a link nor a picture. The only way out is the page of the mail here.
      assert.deepEqual(await lead.locator("a").evaluateAll((all) => all.map((one) => one.getAttribute("href"))), ["/buzon/_key/open"]);
      // With a server of the company nobody knows where that mail is read, and it is the page of Buzón.
      const [other] = await Promise.all([page.context().waitForEvent("page"), lead.locator("a").click()]);
      await other.waitForURL(address + "/buzon/_key/");
      await other.close();
      assert.equal(await lead.locator(".ok-left img").count(), 0);
      if (shots) await page.screenshot({ path: `${shots}/left-${wide ? "computer" : "phone"}.png` });
      // The day after, and in another tab, it is still there.
      await page.goto(address + "/next/"); await homeReady(page);
      await open();
      const done = lead.getByRole("button", { name: "Hecho" });
      await done.click();
      await row.waitFor({ state: "detached" });
      assert.deepEqual(writes.filter((path) => path.endsWith("/left-waiting")), [], "for six seconds nothing has been said");
      await page.getByRole("button", { name: "Deshacer" }).click();
      await done.waitFor();
      await page.waitForTimeout(700);
      const sent = page.waitForResponse((answer) => answer.url().endsWith("/left-waiting") && answer.request().method() === "POST");
      await done.click();
      assert.equal((await sent).status(), 200);
      await page.goto(address + "/next/"); await homeReady(page);
      assert.equal(await row.count(), 0);
      assert.equal((await read()).in_home, "done");
    });
  });
