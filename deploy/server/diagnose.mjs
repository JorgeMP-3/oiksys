// Only this descriptor goes to Docker's bounded log. Never copy an exception
// message, stack, request or the application's standard streams there.
import { writeSync } from "node:fs";
import "./ending.mjs";

const reasons = new Map([
  ["ERR_MODULE_NOT_FOUND", "Missing module. Check imports and bundled dependencies."],
  ["MODULE_NOT_FOUND", "Missing module. Check imports and bundled dependencies."],
  ["ERR_UNKNOWN_FILE_EXTENSION", "Unsupported module extension."],
  ["ERR_PACKAGE_PATH_NOT_EXPORTED", "Package does not export the requested path."],
  ["ERR_INVALID_PACKAGE_CONFIG", "Invalid package configuration."],
  ["ERR_SQLITE_ERROR", "SQLite operation failed. Check the database and storage."],
  ["EACCES", "Permission denied. Check access for UID 1000."],
  ["EROFS", "Write to the read-only filesystem. Use /data for persistent writes."],
  ["ENOENT", "File or directory missing."],
  ["ENOSPC", "No space left on the device."],
  ["EADDRINUSE", "Address already in use."],
  ["SyntaxError", "Syntax error. Check the code with the installed Node version."],
  ["ReferenceError", "Reference error. Check for an undefined variable."],
  ["TypeError", "Type error."],
]);
process.on("uncaughtExceptionMonitor", error => {
  const reason = reasons.get(error?.code) ?? reasons.get(error?.name) ?? "Unhandled application error.";
  writeSync(3, reason + "\n");
});
