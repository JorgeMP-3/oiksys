import T from "./es.mjs";

// A preview origin must never become another way into the portal, even for an old bookmark.
export function previewGone(res) {
  return res.writeHead(410, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    "x-content-type-options": "nosniff",
  }).end(T.previewGone);
}
