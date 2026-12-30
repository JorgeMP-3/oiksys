// The photo of a person (docs/contracts/oiksys-photos-v1.md): who puts it, who sees it and when it stops being there. In an invented company.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { PNG } from "pngjs";

process.env.OIKSYS_INSTALLATION_DIR = fileURLToPath(new URL("../deploy/workshop/", import.meta.url));
const { company } = await import("../test-support/context-company.mjs"), { photosOf } = await import("../src/photos.mjs"), { IdentityMap } = await import("../src/auth-oidc/identity-map.mjs");

const [OWNER, ANA, OTHER, GUEST] = [1, 2, 3, 4].map(n => `00000000-0000-4000-8000-00000000000${n}`);
const NAMES = { [OWNER]: "Luis Pardo", [ANA]: "Ana Olmo", [OTHER]: "Leo Vega", [GUEST]: "Clara Prado" }, MINE = "/api/bff/v1/my-photo";
function face(shade, size = 64) { const image = new PNG({ width: size, height: size }); image.data.fill(255); for (let at = 0; at < image.data.length; at += 4) image.data[at] = shade; return { png: PNG.sync.write(image).toString("base64") }; }

async function start(t) {
  const f = await company(t, { names: NAMES, guests: [GUEST] });
  const look = async (id, src) => { const response = await fetch(f.base + src, { headers: id ? { cookie: "__Host-nexo=" + (await f.session(id)).cookie } : {} }); await response.arrayBuffer(); return response.status; };
  const kept = async () => (await f.db.query("SELECT user_id FROM oiksys_photos ORDER BY user_id")).map(row => row.user_id);
  return { ...f, look, kept, put: (id, body = face(90)) => f.as(id, "PUT", MINE, body), mine: async id => (await f.as(id, "GET", MINE)).body.photo };
}

test("each person puts and takes away their own, the team sees it, and a guest or somebody without a session never does", async t => {
  const f = await start(t);
  assert.deepEqual((await f.as(ANA, "GET", MINE)).body, { schema_version: "oiksys.photos.v1", photo: null });
  const { status, body: { photo } } = await f.put(ANA);
  assert.deepEqual([status, photo.width, photo.height], [200, 64, 64]);
  assert.deepEqual([await f.look(ANA, photo.src), await f.look(OTHER, photo.src), await f.look(GUEST, photo.src), await f.look(null, photo.src)], [200, 200, 403, 401]);
  assert.deepEqual([(await f.put(GUEST)).status, (await f.as(GUEST, "GET", MINE)).status, (await f.as(OTHER, "PUT", photo.src, face(1))).status], [403, 403, 405]);
  assert.deepEqual([await f.mine(OTHER), await photosOf(f.db, [ANA, OTHER, null])], [null, new Map([[ANA, photo]])]);
  // Beside the name, for the pages that only know somebody by their identifier.
  const named = async () => (await f.as(OTHER, "GET", `/api/bff/v1/people?ids=${ANA},${OTHER}`)).body.people;
  assert.deepEqual(await named(), [{ id: ANA, name: "Ana Olmo", photo }, { id: OTHER, name: "Leo Vega" }]);
  assert.deepEqual((await f.put(ANA)).body.photo, photo, "the same one again, when the answer was lost");

  // Another one has another address, and the one of before is over. The same when there is none.
  const other = (await f.put(ANA, face(200))).body.photo;
  assert.deepEqual([other.src === photo.src, await f.look(OTHER, photo.src), await f.look(OTHER, other.src), await f.look(OTHER, other.src.replace(ANA, OTHER))], [false, 404, 200, 404]);
  assert.deepEqual((await f.as(ANA, "DELETE", MINE)).body.photo, null);
  assert.deepEqual([await f.look(ANA, other.src), await f.kept(), (await f.as(ANA, "DELETE", MINE)).status], [404, [], 200]);
});

test("when somebody leaves, or stops being of the team, their photo is no longer given nor kept", async t => {
  const f = await start(t);
  // The door by itself, before anything is deleted: somebody closed by another way is not shown either.
  const other = (await f.put(OTHER)).body.photo;
  await f.db.run("UPDATE oiksys_users SET status='disabled' WHERE id=$1", [OTHER]);
  assert.deepEqual([await f.look(ANA, other.src), (await photosOf(f.db, [OTHER])).size], [404, 0]);
  await f.db.run("UPDATE oiksys_users SET status='active' WHERE id=$1", [OTHER]);
  assert.equal(await f.look(ANA, other.src), 200);
  await new IdentityMap({ db: f.db }).setStatus(OTHER, "disabled", OWNER);
  assert.deepEqual([await f.look(ANA, other.src), await f.kept()], [404, []]);
  assert.deepEqual((await f.as(ANA, "GET", "/api/bff/v1/people?ids=" + OTHER)).body.people, [{ id: OTHER, name: "Leo Vega" }], "the name stays in what they did");

  const ana = (await f.put(ANA)).body.photo;
  assert.equal((await f.as(OWNER, "PUT", "/api/admin/membership", { user_id: ANA, member_type: "client" })).status, 200);
  assert.deepEqual([await f.look(OWNER, ana.src), await f.kept(), (await f.put(ANA)).status], [404, [], 403]);
});

test("only a picture that a browser drew, and of its size", async t => {
  const f = await start(t);
  for (const body of [{ png: "no" }, { png: 3 }, face(1, 300), { png: Buffer.from("<svg/>").toString("base64") }]) assert.deepEqual((await f.put(ANA, body)).body, { error: { code: "picture_invalid" } });
  for (const body of [{}, { ...face(1), person: OTHER }, null]) assert.deepEqual((await f.put(ANA, body)).body, { error: { code: "invalid_request" } });
  assert.deepEqual([await f.put(ANA, { png: "A".repeat(500_000) }).then(({ status }) => status, () => 413), (await f.as(ANA, "POST", MINE, face(1))).status, (await f.as(ANA, "GET", MINE + "?of=" + OTHER)).status, await f.kept()], [413, 405, 400, []]);
});
