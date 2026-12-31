// The connector sends text only. No path, package, configuration or manifest is supplied by an agent.
import { fail } from "./context.mjs";
const names = ["App.tsx", "es.ts", "data.ts", "logic.ts"];
export const refuse = message => fail(400, "invalid_draft", { message });

export function fields(value, allowed) {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some(key => !allowed.includes(key)))
    refuse("Allowed fields only: " + allowed.join(", "));
}

function line(value, size, key) {
  if (typeof value !== "string" || !value.trim() || value.length > size || /[\p{Cc}\p{Cf}<>]/u.test(value))
    refuse(key + " needs one plain line up to " + size + " characters.");
  return value.trim();
}

export function changeSource(input, previous = {}) {
  fields(input, ["id", "base", "title", "purpose", "files", "edits"]);
  const title = line(input.title ?? previous.title, 75, "title");
  const purpose = line(input.purpose ?? previous.purpose, 240, "purpose");
  if (input.files !== undefined) fields(input.files, names);
  const files = { ...previous.files, ...input.files }, edits = input.edits ?? [];
  if (!Array.isArray(edits) || edits.length > 30) refuse("Send up to 30 edits.");
  for (const edit of edits) {
    fields(edit, ["file", "find", "replace"]);
    const { file, find, replace } = edit;
    if (!names.includes(file) || typeof files[file] !== "string" || typeof find !== "string" || !find || typeof replace !== "string")
      refuse("Each edit needs file, nonempty find and replace.");
    const at = files[file].indexOf(find);
    if (at < 0 || at !== files[file].lastIndexOf(find)) refuse(file + ": find must match exactly once. Read again and include surrounding text.");
    files[file] = files[file].replace(find, () => replace);
  }
  if (!files["App.tsx"] || !files["es.ts"]) refuse("Send App.tsx (named App) and es.ts for Spanish strings.");
  for (const [file, text] of Object.entries(files))
    if (typeof text !== "string" || Buffer.byteLength(text) > 32768 || text.includes("\0") || !text.isWellFormed())
      refuse(file + ": use plain source up to 32768 bytes per file.");
  if (Buffer.byteLength(JSON.stringify(files)) > 65536) refuse("Use at most 65536 bytes of source including JSON.");
  return { title, purpose, files };
}
