// Nothing that is started here outlives the process that started it: not a program with an account, nor its folder. It
// goes when the process ends by itself, with Ctrl+C, when its terminal is closed, and also when it is killed without
// warning, which no process can hear. For that last case a shell of its own waits for the other end of a pipe to close.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";

const WATCH = `while read -r line; do group=$line; done
[ -n "$group" ] && kill -s KILL -- "-$group" 2>/dev/null
rm -rf -- "$1" 2>/dev/null || { sleep 1; rm -rf -- "$1"; }`;
const kept = new Set();
const dropAll = () => { for (const one of kept) one.drop(); };
process.on("exit", dropAll);

/**
 * A folder that is removed whatever happens. `prefix` is the beginning of its path.
 * `group` ties to it the number of a program that leads a process group of its own, which is stopped first.
 */
export function keep(prefix) {
  // At once, without giving way: between creating it and noting it down, nothing can end the process.
  const dir = mkdtempSync(prefix), watch = spawn("/bin/sh", ["-c", WATCH, "watch", dir], { detached: true, stdio: ["pipe", "ignore", "ignore"] });
  watch.on("error", () => {});
  watch.stdin.on("error", () => {});
  watch.unref();
  watch.stdin.unref();
  let group = null;
  const one = {
    dir,
    group(pid) { group = pid; watch.stdin.write(`${pid}\n`); },
    stop() { if (group) try { process.kill(-group, "SIGKILL"); } catch { /* it had already ended */ } },
    drop() {
      if (!kept.delete(one)) return;
      one.stop();
      // What was just killed may still be writing.
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
      watch.kill("SIGKILL");
    },
  };
  kept.add(one);
  return one;
}

/** For whoever starts programs: Ctrl+C and the like stop them and remove their folders. Then `last`, which may take a moment. */
export function endOnSignals(last = () => {}) {
  let ending = false;
  async function end(code) {
    if (ending) return;
    ending = true;
    dropAll();
    try { await last(); } finally { process.exit(code); }
  }
  for (const [signal, code] of [["SIGINT", 130], ["SIGTERM", 143], ["SIGHUP", 129]]) process.on(signal, () => end(code));
  return end;
}
