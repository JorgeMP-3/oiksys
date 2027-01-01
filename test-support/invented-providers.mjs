// The providers of an invented company, made as the way out makes the true ones (deploy/server/mail-out/providers.mjs). None of them is outside.
import { imap } from "../deploy/server/mail-out/imap.mjs";
import { providersOf } from "../deploy/server/mail-out/providers.mjs";

/**
 * `mail`: the server of the company, from inventedMail(), that was accepted with `--outside`. Its real port to send would be 465, so `send` says how it sends here.
 * `now`, its clock. `more`, others accepted by their name, and `list` and `pages`, the ones that would come with the release: by default none, because those are true ones.
 */
export function providersFor(mail, { look, now, send = null, more = [], list = [], pages = [] } = {}) {
  const tls = { ca: mail.ca }, [own, ...rest] = providersOf({ outside: mail.address, more, list, pages, sends: true, tls });
  return [{ ...own, ...imap({ address: mail.address, tls, now, look }), send }, ...rest];
}
