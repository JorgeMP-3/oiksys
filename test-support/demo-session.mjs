import assert from "node:assert/strict";

export async function checkDemoSession(t, start) {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const demo = await start({ port: 0, frame: "defecto" });
  t.after(demo.close);
  const login = await fetch(demo.address + "/__entrar", { redirect: "manual" });
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  const get = path => fetch(demo.address + path, { redirect: "manual", headers: { cookie } });
  const initial = await (await get("/auth/session")).json();
  assert.ok(initial.user.id);
  for (const minutes of [80, 1420, 1379]) {
    t.mock.timers.tick(minutes * 60_000);
    const page = await get("/next/");
    assert.equal(page.status, 200);
    assert.match(page.headers.get("content-type"), /text\/html/);
    assert.equal((await (await get("/auth/session")).json()).user.id, initial.user.id);
  }
  t.mock.timers.tick(2 * 60_000);
  assert.equal((await get("/auth/session")).status, 401);
  const entry = await get("/next/");
  assert.equal(entry.status, 200);
  assert.match(entry.headers.get("content-type"), /text\/html/);
}
