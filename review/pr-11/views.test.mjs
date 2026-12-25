import test from "node:test";
import { bff, ANA, OWNER } from "../test-support/herramientas.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
test("a role whose Inicio the panel closed, and its own views", async t => {
  const f = await bff(t, { views: true, newFrame: true });
  const cookie = await f.sesion(ANA), s = await (await f.pedir("/auth/session", cookie)).json();
  const mine = { origin: PUBLIC_ORIGIN, "x-csrf-token": s.csrf_token, "content-type": "application/json" };
  const send = async (method, path, body) => { const r = await f.pedir(path, cookie, { method, headers: mine, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };
  const [a, made] = await send("POST", "/api/views/v1", { name: "La mía", menu: ["home", "paid"], inicio: [], shared: false }); console.log("Inicio open: create", a);
  await f.server.db.run("INSERT INTO role_access VALUES ('paid','home','none',$1,1)", [OWNER]);
  const cat = await (await f.pedir("/api/views/v1/catalogue", cookie)).json(); console.log("Inicio closed: catalogue", cat.entries?.map(e => e.id).slice(0, 4).join());
  const [b, x] = await send("POST", "/api/views/v1", { name: "Otra", menu: ["home", "paid"], inicio: [], shared: false }); console.log("create with home", b, JSON.stringify(x.error ?? ""));
  const [c, y] = await send("POST", "/api/views/v1", { name: "Otra más", menu: ["paid"], inicio: [], shared: false }); console.log("create without home", c, JSON.stringify(y.error ?? ""));
  const [d, z] = await send("PUT", `/api/views/v1/${made.view.id}`, { name: "La mía", menu: ["home", "ads"], inicio: [], shared: false, revision: made.view.revision }); console.log("change the saved one", d, JSON.stringify(z.error ?? ""));
});
