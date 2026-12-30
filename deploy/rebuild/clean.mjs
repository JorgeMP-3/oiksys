// A fresh unprivileged process, working from the read-only image after the build has exited.
import { chmod, readdir, rm } from "node:fs/promises";

// The compiler owns the scratch mount. Even when it leaves no files it can have changed its
// permissions. Restore the original mode and remove entries by their exact bytes.
await chmod("/work", 0o755);
for (const name of await readdir("/work", { encoding: "buffer" })) {
  await rm(Buffer.concat([Buffer.from("/work/"), name]), { recursive: true, force: true });
}
if ((await readdir("/work")).length) process.exitCode = 1;
