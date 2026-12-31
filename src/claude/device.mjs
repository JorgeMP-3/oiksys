import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { es } from "./es.mjs";

const windows = process.platform === "win32";
const system = name => join(process.env.SystemRoot, "System32", name);
const options = { timeout: 8000, windowsHide: true, stdio: "pipe" };

// A child process's arguments can be visible to other users. Only hand off the path
// of a private document. Set its permissions before writing the authorization URL.
function openBrowser(page, url) {
  try {
    writeFileSync(page, "", { mode: 0o600, flag: "wx" });
    if (windows) {
      const script = [
        "$ErrorActionPreference='Stop'",
        "$path=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))",
        "$me=[Security.Principal.WindowsIdentity]::GetCurrent().User",
        "$acl=[Security.AccessControl.FileSecurity]::new()",
        "$acl.SetAccessRuleProtection($true,$false)",
        "$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($me,'FullControl','Allow'))",
        "[IO.File]::SetAccessControl($path,$acl)",
        "if (!([IO.File]::GetAccessControl($path).AreAccessRulesProtected)) { exit 1 }",
      ].join("; ");
      execFileSync(system("WindowsPowerShell/v1.0/powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", script],
        { ...options, input: Buffer.from(page).toString("base64") });
    } else if (process.platform === "darwin") {
      execFileSync("/bin/chmod", ["-N", page], options);
    }
    const target = url.href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
    writeFileSync(page, '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">' +
      '<meta http-equiv="refresh" content="0;url=' + target + '"><a href="' + target + '">' + es.continue + '</a>', { flag: "r+" });
  } catch { throw es.local; }
  try {
    const file = pathToFileURL(page).href;
    if (windows) execFileSync(system("rundll32.exe"), ["url.dll,FileProtocolHandler", file], options);
    else execFileSync("/usr/bin/open", [file], options);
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
    "try { $out=[Security.Cryptography.ProtectedData]::" + (seal ? "Protect" : "Unprotect") + "($data,$null,'CurrentUser') } " +
      "catch [Security.Cryptography.CryptographicException] { [Console]::Write('invalid-data'); exit }",
    "[Console]::Write([Convert]::ToBase64String($out))",
  ].join("; ");
  const output = execFileSync(system("WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-Command", script], { ...options, input: bytes.toString("base64"), encoding: "utf8" });
  if (!seal && output === "invalid-data") return null;
  if (!output || output === "invalid-data" || Buffer.from(output, "base64").toString("base64") !== output) throw es.local;
  return Buffer.from(output, "base64");
}

function privateEntry(path, directory) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1)
      || (!windows && (stat.uid !== process.getuid() || (stat.mode & 0o077)))) throw es.local;
  return true;
}

export const opaque = value => typeof value === "string" && /^[A-Za-z0-9_-]{16,256}$/.test(value);

function read(path) {
  if (!privateEntry(path)) return null;
  const bytes = readFileSync(path);
  // Only malformed data starts a fresh consent. An inaccessible file or unavailable
  // Windows helper leaves both the previous file and an interrupted save untouched.
  const clear = bytes.length && protect(bytes, false);
  if (clear) {
    let data;
    try { data = JSON.parse(clear); } catch {}
    if (opaque(data?.client_id) && opaque(data.refresh_token)
        && (data.installation === undefined || opaque(data.installation))) return data;
  }
  rmSync(path);
  return null;
}

// Only one bridge may rotate this grant. Reserve a loopback port per home and
// company. No requests or replies. The OS releases it even on a forced exit.
async function lock(dir) {
  const socket = createSocket("udp4");
  const port = 10240 + createHash("sha256").update(dir).digest().readUInt16BE() % 20000;
  socket.bind({ address: "127.0.0.1", port, exclusive: true });
  await once(socket, "listening");
  socket.unref();
}

export async function device(address, installation) {
  const id = createHash("sha256").update(address).digest("hex");
  const dir = join(homedir(), ".oiksys-" + id), file = join(dir, "connection");
  const pending = join(dir, "new"), page = join(dir, "connect.html");
  const closePage = () => rmSync(page, { force: true });
  try {
    await lock(dir);
    if (!privateEntry(dir, true)) mkdirSync(dir, { mode: 0o700 });
    process.on("exit", () => { try { closePage(); } catch {} });
    closePage();
    // A crash before rename may have left a rotated value. Finish that write if complete.
    const saved = read(pending);
    if (saved) renameSync(pending, file);
    return {
      saved: saved || read(file),
      openBrowser: url => openBrowser(page, url),
      closePage,
      save(client_id, refresh_token) {
        try {
          const data = protect(Buffer.from(JSON.stringify({ installation, client_id, refresh_token })), true);
          writeFileSync(pending, data, { mode: 0o600, flag: "wx" });
          renameSync(pending, file);
        } catch { throw es.local; }
      },
      remove() {
        try {
          rmSync(file, { force: true });
          rmSync(pending, { force: true });
        } catch { throw es.local; }
      },
    };
  } catch { throw es.local; }
}
