/** Why something was not done outside (docs/contracts/oiksys-outside-mcp-v1.md, section 5). The list is closed, and none of them is that there is nothing. */
export const FAILURES = ["no_match", "several", "not_connected", "reconnect", "not_ready", "action_closed", "try_later", "unreachable"];
export class Failure extends Error {
  /** `undone`: the program refused it without doing anything. Without it, of a change nobody knows. `seen`: `{ status, code, text }`, what it answered, for the log, that covers it. */
  constructor(code, { undone = false, seen = null } = {}) { if (!FAILURES.includes(code)) throw Error("unknown failure " + code); super(code); Object.assign(this, { code, undone, seen }); }
}
