// The latest work of each client in the list: asked for only of the ones that are seen, a few at a time, and never the one of another client.
import assert from "node:assert/strict";
import { test } from "node:test";
import { createWorks } from "../public/_frame/v1/client-works.js";

const ID = (n) => "cl_" + String(n).padStart(26, "0"), tick = async () => { for (let i = 0; i < 40; i++) await null; }, settle = () => new Promise((done) => setTimeout(done, 5));
const picture = (v) => ({ src: "/api/campanas/v1/imagen?v=" + v, small: "/api/campanas/v1/miniatura?v=" + v, width: 10, height: 12, alt: "Cartel" });
const blocks = [{ id: "app:appointments", endpoint: "/api/citas/v1/cliente", href: "/citas/" }, { id: "app:campaigns", endpoint: "/api/campanas/v1/cliente", href: "/campanas/" }, { id: "ads" }];
function setup(answer) {
  const asked = [], waits = []; let now = 0;
  const works = createWorks({ blocks, tell() {}, now: () => now, read: (url) => { asked.push(url); return new Promise((resolve, reject) => { const go = () => { try { resolve(answer(new URL(url, "http://x"))); } catch (error) { reject(error); } }; waits.push(go); }); } });
  return { works, asked, later: (ms) => { now += ms; }, all: async () => { while (waits.length) { waits.splice(0).forEach((go) => go()); await settle(); } } };
}
const body = (url, work = []) => ({ schema_version: "oiksys-work.v1", client_id: url.searchParams.get("client"), items: [], work });
const cartel = { id: "a", title: "Cartel", state: "Aprobada", done: true, picture: picture("a") };

test("three at a time, each client once, and who gives pictures is asked first from then on", async () => {
  const { works, asked, all } = setup((url) => body(url, url.pathname.includes("campanas") ? [cartel] : []));
  for (let n = 1; n < 7; n++) { works.ask(ID(n)); works.ask(ID(n)); }
  assert.equal(asked.length, 3);
  assert.equal(works.of(ID(1)), null, "nothing is said while nobody knows");
  await all();
  assert.equal(works.of(ID(6)).name, "Cartel");
  assert.equal(asked.filter((url) => url.includes("citas")).length, 3, "the first three taught that pictures come from the other one");
});

test("«none» only when every application has said so: one that fails, or that speaks of another client, leaves it unknown", async () => {
  const none = setup((url) => body(url)), down = setup((url) => { if (url.pathname.includes("citas")) throw Object.assign(new Error("x"), { status: 503 }); return body(url); }), other = setup((url) => ({ ...body(url, [cartel]), client_id: ID(9) })), closed = setup((url) => { if (url.pathname.includes("citas")) throw Object.assign(new Error("x"), { status: 403 }); return body(url); });
  for (const one of [none, down, other, closed]) { one.works.ask(ID(1)); await one.all(); }
  assert.deepEqual([none, down, other, closed].map(({ works }) => works.of(ID(1))), ["none", null, null, "none"]);
});

test("whoever comes back a while later has it read again, with what there was in sight meanwhile", async () => {
  let title = "Cartel";
  const { works, asked, later, all } = setup((url) => body(url, [{ ...cartel, title }]));
  works.ask(ID(1)); await all();
  title = "Otro";
  works.again(); await tick();
  assert.equal(asked.length, 1, "not each time that they come back");
  later(6 * 60_000); works.again();
  assert.equal(works.of(ID(1)).name, "Cartel");
  await all();
  assert.equal(works.of(ID(1)).name, "Otro");
});
