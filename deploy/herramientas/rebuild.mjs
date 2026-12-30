// The installed collector sends just the files that the kit packs. No Git metadata, submitted
// output, key or expected digest. Only a fixed failure or a SHA-256 can come back.
import { request } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
import { pipeline } from "node:stream/promises";
import { packed } from "../../devkit/bin/pack.mjs";
import { pageDigest } from "./page-digest.mjs";
import { refuse } from "./repositories.mjs";

export async function rebuild(work, files, socketPath = "/run/rebuild/build.sock") {
  if (!files.has("index.html")) throw refuse("build_failed");
  const source = packed(work).files;
  const signal = AbortSignal.timeout(40_000);
  const submit = () => new Promise((resolve, reject) => {
    const req = request({ socketPath, path: "/build", method: "POST", signal, agent: false }, async res => {
      try {
        let answer = "";
        for await (const chunk of res.setEncoding("utf8")) {
          answer += chunk;
          if (answer.length > 64) throw new Error("invalid_reply");
        }
        if (res.statusCode !== 200 || !/^(?:failed|[a-f0-9]{64})$/.test(answer)) throw new Error("invalid_reply");
        resolve(answer);
      } catch (error) { reject(error); }
    });
    req.on("error", reject);
    pipeline((async function* () {
      for (const path of source) yield JSON.stringify([path, files.get(path).toString("base64")]) + "\n";
    })(), req).catch(reject);
  });
  // A previous job may have forced the supervisor to restart. Wait briefly for its socket,
  // but never repeat a submission once the service has accepted the connection.
  let reply;
  for (let attempt = 0; ; attempt++) {
    try { reply = await submit(); break; }
    catch (error) {
      if (!["ECONNREFUSED", "ENOENT"].includes(error.code) || attempt >= 20) throw error;
      await wait(200, undefined, { signal });
    }
  }
  if (reply === "failed") throw refuse("build_failed");
  const page = new Map();
  for (const [path, bytes] of files) if (path.startsWith("dist/") && !path.includes("/.vite/")) page.set(path.slice(5), bytes);
  if (reply !== pageDigest(page)) throw refuse("build_mismatch");
}
