// The scripts of the browser go through no build: if one cannot be read, the browser discards it whole and the page is
// left without what it did. All are checked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const pub = fileURLToPath(new URL("../public/", import.meta.url));
const scripts = (await readdir(pub, { recursive: true })).filter((f) => f.endsWith(".js"));

for (const file of scripts) {
  test(`public/${file} se puede leer`, async () => {
    await assert.doesNotReject(promisify(execFile)(process.execPath, ["--check", join(pub, file)]), file);
  });
}
