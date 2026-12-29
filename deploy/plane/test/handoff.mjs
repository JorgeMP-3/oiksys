// The trial supplies two already connected Playwright pages on the disposable portal.
import assert from "node:assert/strict";

export async function handoff(origin, owner, member) {
  assert.ok(new URL(origin).hostname.endsWith(".test"));
  assert.notEqual(owner.context(), member.context());
  const list = async (page, path) => {
    const response = await page.request.get(origin + "/api/tareas/v1/" + path);
    assert.equal(response.status(), 200);
    const body = await response.json();
    assert.ok(!body.incomplete);
    return body.items;
  };
  const waiting = await list(member, "lista");
  const publishing = waiting.find(item => item.title === "Publicar");
  assert.deepEqual(publishing?.waits, ["Diseño"]);
  assert.ok(!(await list(member, "inicio")).some(item => item.id === publishing.id));
  const design = (await list(owner, "inicio")).find(item => item.title === "Diseño");
  assert.ok(design?.completion);
  assert.equal(design.id.split(".")[0], publishing.id.split(".")[0]);

  await owner.goto(origin + "/next/");
  await owner.locator(".ok-row").filter({has: owner.getByText("Diseño", {exact: true})}).locator(".ok-row-main").click();
  const finish = {name: "Terminar", exact: true};
  await owner.locator(".ok-panel").getByRole("button", finish).click();
  await owner.getByRole("dialog").getByRole("button", finish).click();
  await owner.locator(".ok-done").getByText("Diseño", {exact: true}).waitFor();

  // The other person's reading can be cached for up to 30 seconds.
  const start = performance.now();
  for (;;) {
    const rows = await list(member, "inicio");
    assert.ok(!rows.some(item => item.title === "Publicar vídeo"));
    if (rows.some(item => item.id === publishing.id)) break;
    if (performance.now() - start > 35_000) throw Error("Publishing did not reach Inicio");
    await member.waitForTimeout(2000);
  }
  await member.goto(origin + "/next/");
  await member.locator(".ok-row").getByText("Publicar", {exact: true}).waitFor();
  console.log("Publicar appeared in the other person's Inicio in", Math.round(performance.now() - start), "ms");
}
