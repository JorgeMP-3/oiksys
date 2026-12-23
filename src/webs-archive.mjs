import { createHash } from "node:crypto";
import { gunzip } from "node:zlib";
import { promisify } from "node:util";
import { extname } from "node:path";
import { OAuthError } from "./oauth-client.mjs";

export const MAX_UPLOAD = 25 * 1024 * 1024, MAX_EXPANDED = 100 * 1024 * 1024;
export const WEB_MIME = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".mjs":"text/javascript; charset=utf-8",
  ".json":"application/json; charset=utf-8", ".txt":"text/plain; charset=utf-8", ".xml":"application/xml", ".svg":"image/svg+xml", ".ico":"image/x-icon",
  ".png":"image/png", ".jpg":"image/jpeg", ".jpeg":"image/jpeg", ".gif":"image/gif", ".webp":"image/webp", ".avif":"image/avif",
  ".woff":"font/woff", ".woff2":"font/woff2", ".ttf":"font/ttf", ".otf":"font/otf", ".mp4":"video/mp4", ".webm":"video/webm", ".mp3":"audio/mpeg", ".ogg":"audio/ogg", ".vtt":"text/vtt; charset=utf-8", ".pdf":"application/pdf", ".wasm":"application/wasm" };
export const validPath = name => typeof name === "string" && Buffer.byteLength(name) <= 1024 && !/[\\\u0000-\u0020\u007f%?#:]/.test(name)
  && name.split("/").every(part => part && !part.startsWith(".") && Buffer.byteLength(part) <= 255);
const bad = () => { throw new OAuthError(400, "invalid_archive"); };
const unzip = promisify(gunzip);
function field(header, start, length) {
  const bytes = header.subarray(start, start + length), end = bytes.indexOf(0);
  const content = end < 0 ? bytes : bytes.subarray(0, end);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(content); } catch { bad(); }
}
function octal(header, start, length) {
  const value = field(header, start, length).trim();
  if (!/^[0-7]+$/.test(value)) bad();
  const number = parseInt(value, 8); if (!Number.isSafeInteger(number)) bad(); return number;
}
export async function readArchive(req) {
  if (Number(req.headers["content-length"]) > MAX_UPLOAD) throw new OAuthError(413, "body_too_large");
  if (req.headers["content-type"] !== "application/gzip" || req.headers["content-encoding"]) throw new OAuthError(415, "gzip_required");
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length; if (size > MAX_UPLOAD) throw new OAuthError(413, "body_too_large"); chunks.push(chunk);
  }
  return parseArchive(Buffer.concat(chunks));
}
export async function parseArchive(compressed) {
  if (compressed.length > MAX_UPLOAD) throw new OAuthError(413, "body_too_large");
  let tar;
  try { tar = await unzip(compressed, { maxOutputLength: MAX_EXPANDED }); }
  catch (error) { if (error.code === "ERR_BUFFER_TOO_LARGE") throw new OAuthError(413, "body_too_large"); bad(); }
  const files = new Map(), entries = new Set(); let offset = 0, ended = false, total = 0, count = 0;
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512); offset += 512;
    if (header.every(byte => byte === 0)) {
      if (tar.length - offset < 512 || !tar.subarray(offset).every(byte => byte === 0)) bad();
      ended = true; break;
    }
    if (++count > 10000) bad();
    let sum = 0; for (let i = 0; i < 512; i++) sum += i >= 148 && i < 156 ? 32 : header[i];
    if (sum !== octal(header, 148, 8)) bad();
    const magic = field(header, 257, 6); if (magic !== "ustar" && magic !== "ustar ") bad();
    let name = field(header, 0, 100), prefix = field(header, 345, 155);
    if (prefix) name = prefix + "/" + name;
    const type = header[156], directory = type === 53, length = octal(header, 124, 12);
    if (![0, 48, 53].includes(type) || field(header, 157, 100)) bad();
    if (name.startsWith("./")) name = name.slice(2);
    if (directory && name.endsWith("/")) name = name.slice(0, -1);
    if (directory && name === "") { if (length) bad(); continue; }
    if (!validPath(name) || entries.has(name) || entries.size >= 10000 || (directory && length)) bad();
    entries.add(name);
    if (offset + Math.ceil(length / 512) * 512 > tar.length) bad();
    if (!directory) {
      if (!WEB_MIME[extname(name).toLowerCase()]) bad();
      files.set(name, tar.subarray(offset, offset + length)); total += length;
    }
    offset += Math.ceil(length / 512) * 512;
  }
  if (!ended || !files.has("index.html")) bad();
  for (const name of entries) {
    const parts = name.split("/"); parts.pop();
    while (parts.length) { if (files.has(parts.join("/"))) bad(); parts.pop(); }
  }
  const digest = createHash("sha256");
  for (const name of [...files.keys()].sort()) {
    const bytes = files.get(name); digest.update(name + "\0" + bytes.length + "\0"); digest.update(bytes);
  }
  return { files, size: total, sha256: digest.digest("hex") };
}
