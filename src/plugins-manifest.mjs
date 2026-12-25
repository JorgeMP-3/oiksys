import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { installationFile } from "./installation.mjs";

import { MATRIX } from "./installation-roles.mjs";

export const PLUGINS_ROLES = MATRIX.roles.map(role => role.id);
export const DEFAULT_PLUGINS_FILE = installationFile("roles-plugins.json");

export function validatePlugins({ source, manifest } = {}) {
  assert.match(source?.repository ?? "", /^[\w-]+(?:\.[\w-]+)*\/[\w-]+(?:\.[\w-]+)*$/, "Invalid origin of the plugins");
  assert.match(source?.commit ?? "", /^[a-f0-9]{40}$/, "The full SHA of the plugins is required");
  assert.equal(manifest?.schema_version, "oiksys.roles-plugins.v1", "Invalid schema of the plugins");
  assert.deepEqual(Object.keys(manifest.roles ?? {}).sort(), [...PLUGINS_ROLES].sort(), "Plugin roles must match the installation");
  for (const role of PLUGINS_ROLES) {
    const entry = manifest.roles[role];
    assert.deepEqual(Object.keys(entry ?? {}).sort(), ["install", "pending"]);
    for (const list of [entry.install, entry.pending]) {
      assert(Array.isArray(list) && list.every(id => typeof id === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)), "Invalid list of plugins");
    }
    const all = [...entry.install, ...entry.pending];
    assert.equal(new Set(all).size, all.length, "A plugin is repeated, or pending and offered for installation");
  }
  assert.equal(manifest.roles.client.install.length + manifest.roles.client.pending.length, 0, "A client does not install the plugins of the team");
  return { source: { repository: source.repository, commit: source.commit }, manifest };
}

export async function loadPlugins(file = DEFAULT_PLUGINS_FILE) {
  return validatePlugins(JSON.parse(await readFile(file, "utf8")));
}

export const installationUrl = source => `https://github.com/${source.repository}/blob/${source.commit}/INSTALACION.md`;
