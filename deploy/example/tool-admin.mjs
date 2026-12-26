// The example has an in-memory database. This optional, local-only socket gives
// the operator's CLI the same publisher as the database-backed installation.
import { once } from "node:events";
import { lstat } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import { isBuildDiagnostic } from "../herramientas/bundle.mjs";
import { publish } from "../herramientas/publish.mjs";

export async function exampleAdmin(directory, portal) {
  const info = await lstat(directory);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077)) throw new Error("private_directory_required");
  const server = createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/") return res.writeHead(404).end();
    try {
      let text = "";
      for await (const chunk of req.setEncoding("utf8")) {
        text += chunk;
        if (text.length > 8192) throw new Error("command_too_large");
      }
      const result = await publish({ db: portal.server.db, root: portal.toolsRoot }, JSON.parse(text));
      res.writeHead(200).end(JSON.stringify(result));
    } catch (error) {
      res.writeHead(400).end(/^[a-z_]+$/.test(error.message) || isBuildDiagnostic(error.message) ? error.message : "publication_failed");
    }
  });
  server.listen(join(directory, "tools.sock"));
  await once(server, "listening");
  return () => new Promise(resolve => server.close(resolve));
}
