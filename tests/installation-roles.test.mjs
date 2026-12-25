import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { tempDir } from "../test-support/tmp.mjs";
import { MATRIX, loadMatrix, validateMatrix } from "../src/installation-roles.mjs";
import { AccessStore } from "../src/acceso.mjs";
import { descriptor, SettingsStore } from "../src/ajustes.mjs";

const matrix = {
  version: 1, departments: ["repair"], administrators: ["admin"],
  sections: [{ id: "home", label: "Inicio", group: "general", status: "ready", icon: "home" }],
  roles: [
    { id: "admin", label: "Dirección", access: { home: "full" } },
    { id: "repair", label: "Reparación", access: { home: "full" } },
    { id: "client", label: "Invitado", access: {} },
  ],
};

test("only an absent legacy matrix gets the example defaults", async t => {
  const file = join(await tempDir(t, "roles-"), "roles.json");
  assert.deepEqual(loadMatrix(file), MATRIX);
  await writeFile(file, "{");
  assert.throws(() => loadMatrix(file), SyntaxError);
  for (const change of [
    m => m.roles.push(m.roles[0]), m => m.roles.pop(), m => m.sections.push(m.sections[0]),
    m => m.roles[1].access.home = "yes", m => m.roles[1].access.studio = "full",
    m => m.roles[1].id = "constructor", m => m.administrators.push("client"),
    m => m.sections.push({ id: "bad", label: "X", status: "module", href: "//away.example" }),
  ]) {
    const value = structuredClone(matrix); change(value);
    assert.throws(() => validateMatrix(value), /roles.json/);
  }
});

test("removed sections cannot be revived by old overrides or new writes", async () => {
  const store = new AccessStore({ query: async () => [{ role: "repair", section: "paid", level: "full" }] }, matrix);
  assert.deepEqual((await store.matrix()).repair, { home: "full" });
  assert.equal((await store.update({ can_manage_roles: true }, { version: 0, changes: [{ role: "repair", section: "paid", level: "full" }] })).status, 400);
  const settings = new SettingsStore({ query: async () => [{ key: "administran.roles", value: '["removed"]' }] }, matrix);
  assert.deepEqual((await settings.values())["administran.roles"], []);
  assert.deepEqual(descriptor(matrix).find(s => s.key === "administran.roles").default, ["admin"]);
});

test("the server, browser, profile proposals and plugin lists share one installation", async t => {
  const dir = await tempDir(t, "roles-build-");
  await cp("deploy/example", dir, { recursive: true });
  const plugins = JSON.parse(await readFile(join(dir, "roles-plugins.json"), "utf8"));
  plugins.manifest.roles = Object.fromEntries(matrix.roles.map(({ id }) => [id, { install: [], pending: [] }]));
  await writeFile(join(dir, "roles-plugins.json"), JSON.stringify(plugins));
  await writeFile(join(dir, "roles.json"), JSON.stringify(matrix));
  await promisify(execFile)(process.execPath, ["--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { build } from "./src/build.mjs";
    import { validateProfile } from "./src/profile.mjs";
    assert.equal(validateProfile({ proposed_role: "repair" }).proposed_role, "repair");
    assert.throws(() => validateProfile({ proposed_role: "studio" }));
    await build(process.argv[1]);
  `, join(dir, "dist")], { env: { ...process.env, OIKSYS_INSTALLATION_DIR: dir } });
  assert.deepEqual(JSON.parse(await readFile(join(dir, "dist/roles.json"), "utf8")), matrix);
  const { ROLES, DEPARTMENTS } = await import(join(dir, "dist/profile-model.js"));
  assert.deepEqual(ROLES, { admin: "Dirección", repair: "Reparación" });
  assert.deepEqual(DEPARTMENTS, { repair: "Reparación" });
});
