import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { installationFile } from "./installation.mjs";

export const PLUGINS_ROLES = ["admin", "management", "studio", "paid", "accounts", "agile", "administration", "client"];
export const DEFAULT_PLUGINS_FILE = installationFile("roles-plugins.json");

export function validatePlugins({ source, manifest } = {}) {
  assert.match(source?.repository ?? "", /^[\w-]+(?:\.[\w-]+)*\/[\w-]+(?:\.[\w-]+)*$/, "Origen de plugins inválido");
  assert.match(source?.commit ?? "", /^[a-f0-9]{40}$/, "Se necesita el SHA completo de plugins");
  assert.equal(manifest?.schema_version, "oiksys.roles-plugins.v1", "Esquema de plugins inválido");
  assert.deepEqual(Object.keys(manifest.roles ?? {}).sort(), [...PLUGINS_ROLES].sort(), "Se necesitan los ocho roles de plugins");
  for (const role of PLUGINS_ROLES) {
    const entry = manifest.roles[role];
    assert.deepEqual(Object.keys(entry ?? {}).sort(), ["install", "pending"]);
    for (const list of [entry.install, entry.pending]) {
      assert(Array.isArray(list) && list.every(id => typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)), "Lista de plugins inválida");
    }
    const all = [...entry.install, ...entry.pending];
    assert.equal(new Set(all).size, all.length, "Plugin duplicado o pendiente ofrecido para instalar");
  }
  assert.equal(manifest.roles.client.install.length + manifest.roles.client.pending.length, 0, "El cliente no instala plugins del equipo");
  return { source: { repository: source.repository, commit: source.commit }, manifest };
}

export async function loadPlugins(file = DEFAULT_PLUGINS_FILE) {
  return validatePlugins(JSON.parse(await readFile(file, "utf8")));
}

export const installationUrl = source => `https://github.com/${source.repository}/blob/${source.commit}/INSTALACION.md`;
