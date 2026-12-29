// The trial supplies two already connected Playwright pages on the disposable portal.
import assert from "node:assert/strict";
import { requestCode, signIn } from "./code.mjs";

export async function handoff(origin, owner, member, receiveCode) {
  assert.ok(new URL(origin).hostname.endsWith(".test") || origin === "http://127.0.0.1:4395");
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

  // Tareas 1.7.2 uses the short link so a fresh Plane sign-in returns to this task.
  await member.goto(origin + "/tareas/?item=" + publishing.id);
  const link = member.getByRole("link", {name: "Abrir en Plane", exact: true});
  await link.waitFor();
  assert.match(await link.getAttribute("href"), /^https:\/\/plane\.example\.test\/equipo\/browse\/NUBE-\d+\/$/);
  assert.equal((await member.context().cookies("https://plane.example.test")).length, 0);
  await link.click();
  const email = "member@example.test";
  await requestCode({page: member, email});
  await signIn({page: member, email}, {[email]: await receiveCode(email)});
  await member.waitForFunction(() => [...document.querySelectorAll("textarea")].some(
    field => field.value === "Publicar" && field.getClientRects().length));
  console.log("Abrir en Plane reached Publicar after email sign-in");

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

// Call after the handoff so the new steps cannot affect the checks in Inicio.
export async function createVideo(ask, client) {
  const path = "/api/tareas/v1/crear";
  const {kinds, choices, people} = await ask(path + "?client=" + client);
  const video = kinds.find(kind => kind.id === "video");
  assert.deepEqual(video.missing, []);
  assert.deepEqual(video.steps, ["Diseño", "Publicar", "Vídeo", "Publicar vídeo"]);
  const web = choices.find(choice => choice.name === "Dónde sale").options.find(option => option.name === "web");
  const steps = video.steps.map((name, i) => ({name, people: [people[i % 2].id]}));
  const body = {id: crypto.randomUUID(), client, kind: video.id, title: "Test drive", labels: [web.id], steps};
  const start = performance.now();
  for (;;) {
    const made = await ask(path, "POST", body);
    if (made.done) {
      assert.equal(made.made, 5);
      assert.match(made.url, /^https:\/\/plane\.example\.test\/equipo\/browse\/NUBE-\d+\/$/);
      console.log("Tareas created a video and four steps in", Math.round(performance.now() - start), "ms");
      return made.item;
    }
    if (performance.now() - start > 60_000) throw Error("Tareas did not finish creating the piece");
    await new Promise(resolve => setTimeout(resolve, 1000 * (made.wait || 1)));
  }
}
