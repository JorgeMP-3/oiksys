// OikSys frame v1 · an OikSys client ID and the page of that client. Apart from clients-model.js so the search
// box can lead to a client without loading what the page of Clients reads and sums.

// An OikSys client ID as the frame accepts it: `cl_` and lower-case letters and digits (the registry's are 26 of
// Crockford's base32). Anything else is never matched, written or sent.
export const CLIENT_ID = /^cl_[0-9a-z]{1,40}$/;

/** The page of one client, for a link: null when `id` is not an OikSys client ID or there is no page of Clients. */
export const clientPageOf = (id, base) => (typeof id === "string" && CLIENT_ID.test(id) && base ? `${base}?cliente=${encodeURIComponent(id)}` : null);
