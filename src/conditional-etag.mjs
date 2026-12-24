import { createHash } from "node:crypto";

// Call only after authorization and after obtaining the exact bytes to be served.
export function conditionalEtag(req, res, bytes) {
  const etag = `"${createHash("sha256").update(bytes).digest("hex")}"`;
  const header = req.headers["if-none-match"]?.trim();
  const tag = '(?:W/)?"[\\x21\\x23-\\x7e\\x80-\\xff]*"';
  const validList = header && new RegExp(`^${tag}(?:[\\t ]*,[\\t ]*${tag})*$`).test(header);
  if (header === "*" || (validList && [...header.matchAll(new RegExp(tag, "g"))].some(([value]) => value.replace(/^W\//, "") === etag))) {
    res.setHeader("ETag", etag);
    res.writeHead(304).end();
    return true;
  }
  const writeHead = res.writeHead;
  res.writeHead = function (status, ...args) {
    if (status === 200) this.setHeader("ETag", etag);
    return writeHead.call(this, status, ...args);
  };
  return false;
}
