// OikSys frame v1 · an OikSys client ID and the page of that client. Apart from clients-model.js so the search
// box can lead to a client without loading what the page of Clients reads and sums.

// An OikSys client ID as the frame accepts it: `cl_` and lower-case letters and digits (the registry's are 26 of
// Crockford's base32). Anything else is never matched, written or sent.
export const CLIENT_ID = /^cl_[0-9a-z]{1,40}$/;

/** The page of one client, optionally at a version of one text. */
export function clientPageOf(id, base, text = null) {
  if (typeof id !== "string" || !CLIENT_ID.test(id) || !base) return null;
  const page = `${base}?cliente=${encodeURIComponent(id)}`;
  return text ? `${page}&texto=${encodeURIComponent(text.id)}&version=${encodeURIComponent(text.version)}` : page;
}

const SHORT = 4;
/**
 * What tells apart the clients that are called the same: the end of the reference of each one, as long as it takes to be
 * different. The whole reference is in the page of the client, «Copiar referencia». Who has a name of their own is not here.
 * @param {{ id: string, name: string }[]} clients
 * @returns {Map<string, string>}
 */
export function refsOf(clients) {
  const called = new Map(), refs = new Map();
  for (const one of clients) if (CLIENT_ID.test(one.id ?? "")) { const name = one.name.trim().toLocaleLowerCase("es"); called.set(name, [...(called.get(name) ?? []), one]); }
  for (const same of called.values()) {
    if (same.length < 2) continue;
    const ids = same.map(({ id }) => id.slice(3)), end = (n) => ids.map((id) => id.slice(-n)), longest = Math.max(...ids.map((id) => id.length));
    let n = SHORT;
    while (n < longest && new Set(end(n)).size < ids.length) n++;
    end(n).forEach((ref, i) => refs.set(same[i].id, ref));
  }
  return refs;
}
