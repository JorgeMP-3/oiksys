// The kinds of piece of a company and their steps («The kinds of piece», docs/contracts/oiksys-plane-tasks-v1.md): a file of its
// installation, beside the data of this application. The product brings none, and without the file nobody creates or copies anything.
//   node /server/kinds.mjs   in the container of the application says whether the file can be read, and why not.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const FILE = "/data/kinds.json", SCHEMA = "oiksys.plane-tasks.kinds.v1";
// The name of a step goes before the one of its piece, and Plane has 255 characters for both.
const STEP = 60, MOST = 20;

const wrong = (what) => { throw Error("kinds: " + what); };
const text = (value, most) => typeof value === "string" && value.length <= most && value.trim() === value && value !== "" && !/[\x00-\x1f\x7f]/.test(value);
const only = (value, names) => value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).every((name) => names.includes(name));
const texts = (value, most, long = STEP) => Array.isArray(value) && value.length <= most && value.every((one) => text(one, long)) && new Set(value).size === value.length;

/** What the file says, or an error that says what is wrong with it: one that is half understood creates nothing. */
export function readKinds(content) {
  let said;
  try { said = JSON.parse(content); } catch { wrong("it is not JSON"); }
  if (!only(said, ["schema_version", "kinds", "choices", "carried"]) || said.schema_version !== SCHEMA) wrong(`it needs schema_version "${SCHEMA}", and no other fields than kinds, choices and carried`);
  const { kinds, choices = [], carried = [] } = said;
  if (!Array.isArray(kinds) || !kinds.length || kinds.length > MOST) wrong("kinds has to have from 1 to 20");
  for (const one of kinds) {
    if (!only(one, ["id", "name", "steps", "labels"]) || !/^[a-z][a-z0-9-]{0,31}$/.test(one.id ?? "") || !text(one.name, STEP)) wrong("each kind has an id, in small letters, and a name");
    if (!texts(one.steps, MOST) || !texts(one.labels ?? [], MOST, 255)) wrong(`the steps and the labels of ${one.id} are lists of different names`);
  }
  if (new Set(kinds.map(({ id }) => id)).size !== kinds.length) wrong("two kinds have the same id");
  if (!Array.isArray(choices) || choices.length > MOST || !choices.every((one) => only(one, ["name", "prefix"]) && text(one.name, STEP) && typeof one.prefix === "string" && one.prefix.trim() && one.prefix.length <= STEP)) wrong("each of choices has a name and a prefix");
  if (!Array.isArray(carried) || carried.length > MOST || !carried.every((one) => typeof one === "string" && one.trim() && one.length <= STEP)) wrong("carried is a list of prefixes");
  return { kinds: kinds.map(({ id, name, steps, labels = [] }) => ({ id, name, steps, labels })), choices: choices.map(({ name, prefix }) => ({ name, prefix })), carried: [...carried] };
}
/** The file as it is now, or null if there is none. It is read each time, so a change needs no restart. */
export function kindsIn(file = FILE) {
  let content;
  try { content = readFileSync(file, "utf8"); } catch (error) { if (error.code === "ENOENT") return null; throw error; }
  return readKinds(content);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try { const found = kindsIn(process.argv[2]); console.log(found ? "Kinds: " + found.kinds.map(({ name, steps }) => `${name} (${steps.join(", ")})`).join("; ") : "There is no file: nobody can create or copy."); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
