/**
 * Why a mailbox was not read (docs/contracts/oiksys-mail-v1.md, section 5). The list is closed and is the same for every provider: whoever
 * reads it says one sentence for each one, and none of them is «there is no mail».
 */
export const FAILURES = ["reconnect", "not_allowed", "registration_expired", "try_later", "needs_confirmation", "unreachable", "gone"];
export class Failure extends Error {
  /** `ended`: the provider itself said that the key is of no use any more. `alone`: what is wrong was seen in one key, and may not be of the others. `asks`: the provider asks its person, and Buzón has more to tell them. */
  constructor(code, more = {}) { if (!FAILURES.includes(code)) throw Error("unknown failure " + code); super(code); Object.assign(this, { code, ...more }); }
}
/**
 * The answers by HTTP with which a provider says that it did nothing with a letter. The list is closed: after any other, a 408 too, the letter may have left, and nobody
 * is told that it did not.
 */
export const NOT_TAKEN = [400, 401, 403, 404, 413, 429];
