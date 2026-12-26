// The browser sends the result of drawing on a canvas. Decode it and make a
// new file from visible pixels alone. No uploaded chunk reaches the response.
import { createHash } from "node:crypto";
import { crc32, inflateSync } from "node:zlib";
import { PNG } from "pngjs";
import { LOGO } from "../public/_frame/v1/company-model.js";

function check(ok) { if (!ok) throw new Error("invalid PNG"); }

function checkImage(bytes, limits) {
  check(bytes.length <= limits.bytes && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a");
  let size, ended = false;
  const data = [];
  for (let at = 8; at < bytes.length;) {
    const length = bytes.readUInt32BE(at), end = at + length + 8;
    const type = bytes.toString("latin1", at + 4, at + 8);
    check(end + 4 <= bytes.length && crc32(bytes.subarray(at + 4, end)) === bytes.readUInt32BE(end));
    if (at === 8) {
      check(type === "IHDR" && length === 13);
      const width = bytes.readUInt32BE(16), height = bytes.readUInt32BE(20);
      const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[bytes[25]];
      check(width && width <= limits.width && height && height <= limits.height);
      check(channels && bytes[24] === 8 && !bytes[26] && !bytes[27] && !bytes[28]);
      size = (width * channels + 1) * height;
    } else if (type === "IDAT") data.push(bytes.subarray(at + 8, end));
    else if (type === "IEND") {
      check(!length && end + 4 === bytes.length);
      ended = true;
    } else check(type === "PLTE" || /^[a-z][a-zA-Z]{3}$/.test(type));
    at = end + 4;
  }
  check(ended && inflateSync(Buffer.concat(data), { maxOutputLength: size }).length === size);
}

export function pixelPng(png, limits) {
  try {
    const bytes = Buffer.from(png, "base64");
    check(bytes.toString("base64") === png);
    checkImage(bytes, limits);
    const { width, height, data } = PNG.sync.read(bytes);
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) data.fill(0, i, i + 3);
    }
    return { bytes: PNG.sync.write({ width, height, data }), width, height };
  } catch { return null; }
}

export function companyLogo({ png, on }) {
  if (!["light", "dark", "any"].includes(on)) return null;
  const image = pixelPng(png, LOGO);
  if (!image) return null;
  const { bytes, width, height } = image;
  const id = createHash("sha256").update(bytes).update(on).digest("hex");
  return { logo: { id, src: "/brand/company/" + id + ".png", width, height, on }, bytes };
}
