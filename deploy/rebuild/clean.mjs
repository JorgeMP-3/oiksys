// A fresh unprivileged process, working from the read-only image after the build has exited.
import { readdir, rm } from "node:fs/promises";

for (const name of await readdir("/work")) await rm("/work/" + name, { recursive: true, force: true });
