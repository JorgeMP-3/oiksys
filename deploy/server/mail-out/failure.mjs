/**
 * Why a mailbox was not read (docs/contracts/oiksys-mail-v1.md, section 5). The list is closed and is the same for every provider: whoever
 * reads it says one sentence for each one, and none of them is «there is no mail».
 */
export const FAILURES = ["reconnect", "not_allowed", "registration_expired", "try_later", "needs_confirmation", "unreachable", "gone"];
export class Failure extends Error {
  /** `ended`: the provider itself said that the key is of no use any more. */
  constructor(code, more = {}) { if (!FAILURES.includes(code)) throw Error("unknown failure " + code); super(code); Object.assign(this, { code, ...more }); }
}
