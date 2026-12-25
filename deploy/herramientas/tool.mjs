#!/usr/bin/env node
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { loadDatabaseConfig, loadToolsConfig } from "../../src/config.mjs";
import { connect, ready } from "../../src/db.mjs";
import { isBuildDiagnostic, stageBundle } from "./bundle.mjs";
import { publish } from "./publish.mjs";

function example(directory, operation) {
  return new Promise((accept, reject) => {
    const req = request({ socketPath: join(directory, "tools.sock"), method: "POST" }, res => {
      let text = "";
      res.setEncoding("utf8").on("data", chunk => { text += chunk; });
      res.on("end", () => {
        if (res.statusCode !== 200) return reject(new Error(text));
        try { accept(JSON.parse(text)); } catch { reject(new Error("invalid_example_response")); }
      });
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end(JSON.stringify(operation));
  });
}

async function main(args) {
  const command = args.shift();
  if (command === "check" && args.length === 1) {
    const { manifest, digest, cleanup } = await stageBundle(tmpdir(), resolve(args[0]), true);
    await cleanup();
    return { name: manifest.nombre, version: manifest.version, digest };
  }
  const id = command === "publish" ? undefined : args.shift();
  const source = command === "withdraw" ? undefined : args.shift();
  const digest = command === "withdraw" ? undefined : args.shift();
  if (!["publish", "update", "withdraw"].includes(command) || args.length !== 1 || !["--example", "--installation"].includes(args[0]))
    throw new Error("usage: tool.mjs check DIR | (publish DIR DIGEST | update UUID DIR DIGEST | withdraw UUID) (--example | --installation)");
  const operation = { command, id, source: source && resolve(source), digest };
  if (args[0] === "--example") {
    if (!process.env.OIKSYS_EXAMPLE_ADMIN_DIR) throw new Error("set OIKSYS_EXAMPLE_ADMIN_DIR");
    return example(process.env.OIKSYS_EXAMPLE_ADMIN_DIR, operation);
  }
  const config = loadToolsConfig();
  if (!config) throw new Error("tools_disabled");
  const db = connect(await loadDatabaseConfig());
  try {
    if (!await ready(db)) throw new Error("migration_required");
    return await publish({ db, root: config.dir, b2: config.b2 }, operation);
  } finally { await db.close(); }
}

try { console.log(JSON.stringify(await main(process.argv.slice(2)))); }
catch (error) {
  // Never print database details, connection strings or manifest contents.
  const reason = error.code ?? error.message;
  console.error(/^[a-zA-Z0-9_: ()|.-]+$/.test(reason) || isBuildDiagnostic(reason) ? reason : "publication_failed");
  process.exitCode = 1;
}
