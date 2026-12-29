// Each listener owns its directory. Only its client sees the same directory, mounted read-only.
import { chmod, lstat, unlink } from "node:fs/promises";
import { connect } from "node:net";
import { once } from "node:events";

export async function listen(server, path, mode = 0o600) {
  const prior = await lstat(path).catch(error => { if (error.code !== "ENOENT") throw error; });
  if (prior) {
    if (!prior.isSocket() || prior.uid !== process.getuid()) throw new Error("invalid_socket");
    const probe = connect(path);
    try {
      await once(probe, "connect");
      throw new Error("already_listening");
    } catch (error) {
      if (error.code !== "ECONNREFUSED" || (await lstat(path)).ino !== prior.ino) throw error;
      await unlink(path);
    } finally { probe.destroy(); }
  }
  server.listen(path);
  await once(server, "listening");
  await chmod(path, mode);
  return server;
}
