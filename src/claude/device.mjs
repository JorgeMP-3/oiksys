import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { es } from "./es.mjs";

const windows = process.platform === "win32";
const system = name => join(process.env.SystemRoot, "System32", name);
const options = { timeout: 8000, windowsHide: true, stdio: "pipe" };

// Only fixed OS entry points. No shell, no interpolation of addresses into commands.
export function openBrowser(url) {
  try {
    if (windows) execFileSync(system("rundll32.exe"), ["url.dll,FileProtocolHandler", url.href], options);
    else execFileSync("/usr/bin/open", [url.href], options);
  } catch { throw es.cancelled; }
}

// File modes do not restrict access on Windows. Use DPAPI for this Windows account.
// Data travels over the child's private pipes, never on a command line or in its environment.
function protect(bytes, seal) {
  if (!windows) return bytes;
  const script = [
    "$ErrorActionPreference='Stop'",
    "Add-Type -AssemblyName System.Security",
    "$data=[Convert]::FromBase64String([Console]::In.ReadToEnd())",
    "$out=[Security.Cryptography.ProtectedData]::" + (seal ? "Protect" : "Unprotect") + "($data,$null,'CurrentUser')",
    "[Console]::Write([Convert]::ToBase64String($out))",
  ].join("; ");
  const output = execFileSync(system("WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", script], { ...options, input: bytes.toString("base64"), encoding: "utf8" });
  if (!output) throw es.local;
  return Buffer.from(output, "base64");
}

function privateEntry(path, directory) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1)
      || (!windows && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) throw es.local;
  return true;
}

export function device(address) {
  const id = createHash("sha256").update(address).digest("hex");
  const dir = join(homedir(), ".oiksys-" + id), file = join(dir, "connection"), lock = join(dir, "owner");
  const pending = join(dir, "new");
  try {
    if (!privateEntry(dir, true)) mkdirSync(dir, { mode: 0o700 });
    // The connector rotates every refresh token and ends the connection on reuse.
    // Only one bridge on this device may own it. Recover a lock left by a crash.
    if (privateEntry(lock)) {
      const pid = Number(readFileSync(lock, "utf8"));
      if (!Number.isSafeInteger(pid) || pid <= 0) throw es.local;
      try { process.kill(pid, 0); throw es.local; }
      catch (error) { if (error.code !== "ESRCH") throw es.local; }
      rmSync(lock);
    }
    writeFileSync(lock, String(process.pid), { flag: "wx", mode: 0o600 });
    process.on("exit", () => { try { rmSync(lock); } catch {} });
    // A crash before rename may have left a rotated value. Finish that write if complete.
    if (privateEntry(pending)) {
      try { JSON.parse(protect(readFileSync(pending), false)); }
      catch { rmSync(pending); }
      if (privateEntry(pending)) renameSync(pending, file);
    }
    const saved = privateEntry(file) ? JSON.parse(protect(readFileSync(file), false)) : null;
    return {
      saved,
      save(client_id, refresh_token) {
        try {
          const data = protect(Buffer.from(JSON.stringify({ client_id, refresh_token })), true);
          writeFileSync(pending, data, { mode: 0o600, flag: "wx" });
          renameSync(pending, file);
        } catch { throw es.local; }
      },
      remove() {
        try { rmSync(file, { force: true }); } catch { throw es.local; }
      },
    };
  } catch { throw es.local; }
}
