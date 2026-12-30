// The same Python fixture as the isolated installation. No key in an argument, a file or a log.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { once } from "node:events";
import { fileURLToPath } from "node:url";

export async function inventedMeta(t, account) {
  const script = fileURLToPath(new URL("../samples/ads/invented-meta/graph.py", import.meta.url));
  const child = spawn("python3", [script, "--reader", "--port", "0", ...(account ? ["--account", account] : [])]);
  t.after(() => child.kill());
  const key = randomBytes(32).toString("hex");
  child.stdin.end(createHash("sha256").update(key).digest("hex") + "\n");
  const port = await Promise.race([once(child.stdout, "data").then(([data]) => Number(data)),
    once(child, "exit").then(() => { throw Error("Graph stopped"); })]);
  const address = "http://127.0.0.1:" + port;
  return { address, key, async fixture(settings) {
    const response = await fetch(address + "/fixture", settings ? { method: "POST", body: new URLSearchParams(settings) } : {});
    if (!response.ok) throw Error();
    return response.json();
  } };
}
