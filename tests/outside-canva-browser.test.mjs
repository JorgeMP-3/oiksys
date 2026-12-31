// Canva does not say whose an account is. Lucía comes in where a colleague had left theirs open, and what she reads before her yes, and on the page of
// her account, never says that it goes with her name.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { companyWithChat, talking } from "../test-support/company-with-chat.mjs";
import { inventedCanva } from "../test-support/invented-canva.mjs";
import { browsers, openOn } from "../test-support/work-browser.mjs";

const start = await companyWithChat({ after }, {}, {
  APP: "canva", PACKAGE: "deploy/canva", READ: "canva.comments@1", SAY: "canva.comment@1",
  MCP: "https://api.canva.com/connect/v1/mcp", SIGN_IN: ["https://www.canva.com", "https://api.canva.com"], invented: inventedCanva, registered: (chat, back) => chat.create(back),
});
for (const { name, launch, context, wide } of browsers().filter((one) => one.name.startsWith("chromium"))) {
  test("whose account it is, when the program does not say it, on " + name, { skip: !launch, timeout: 100_000 }, async (t) => {
    const { address, chat, owner, connect, agentOf, prepare } = await talking(t, start), theirs = await agentOf(owner);
    assert.equal((await connect(owner, "marta")).status, 200, "Mateo has it connected already, and nobody can know it");
    assert.equal((await prepare(theirs, "Boceto privado", "Lo escribe Lucía")).status, 200);
    const browser = await launch(), before = chat.threads.length;
    t.after(() => browser.close());
    await openOn(t, { browser, context, origin: address, path: "/__entrar?quien=dueno", ready: "[data-ok-home]", old: !wide }, async ({ page }) => {
      const panel = page.locator(".ok-panel.is-changes");
      await page.locator('[data-key^="changes:"] .ok-row-main').first().press("Enter");
      await panel.waitFor();
      const says = await panel.innerText();
      assert.match(says, /En Canva\s+Diseño Boceto privado[\s\S]*Saldrá una sola vez, con el nombre de la cuenta con la que entraste en Canva\. OikSys no puede borrarlo después\./);
      assert.doesNotMatch(says, /con tu (nombre|cuenta)/);
      await panel.getByRole("button", { name: "Enviar mensaje", exact: true }).press("Enter");
      await panel.getByText("Enviado. Ya está en Canva.").waitFor({ timeout: 30_000 });
      assert.deepEqual(chat.threads.slice(before).map(({ author, thread_type }) => [author.id, thread_type.content.plaintext]), [["marta", "Lo escribe Lucía"]], "it is of the account that was used, as it was said");
      await page.goto(address + "/canva/_key/");
      await page.getByText("Tu cuenta de Canva está conectada.").waitFor();
      const account = await page.locator("main").innerText();
      assert.match(account, /Comprueba en Canva que has entrado con tu cuenta\. OikSys no puede saber si otra persona ya la ha conectado\./);
      assert.doesNotMatch(account, /Nadie más|con tu nombre/);
    });
  });
}
