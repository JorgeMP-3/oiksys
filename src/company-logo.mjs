// The logo of the company. One person sends it and everybody loads it, also before signing in, so what the browser drew is
// decoded here and written again from its visible pixels alone: nothing of the file that was sent reaches the answer. It is
// kept as an SVG around those pixels, because that is what the pages, the accounts service and the installer read.
import { createHash } from "node:crypto";
import { crc32, inflateSync } from "node:zlib";
import { PNG } from "pngjs";
import { LOGO } from "../public/_frame/v1/company-model.js";

function check(ok) { if (!ok) throw new Error("invalid PNG"); }

function checkImage(bytes) {
  check(bytes.length <= LOGO.bytes && bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a");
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
      check(width && width <= LOGO.width && height && height <= LOGO.height);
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

/** An SVG of the company as it is kept. `id` says what it is and never changes for the same one. */
export function keptLogo(svg, more = {}) {
  const [, width, height] = /viewBox="\s*[\d.-]+[ ,]+[\d.-]+[ ,]+([\d.]+)[ ,]+([\d.]+)\s*"/.exec(svg) ?? [null, 160, 40];
  return { logo: { id: createHash("sha256").update(svg).digest("hex"), width: Number(width), height: Number(height), ...more }, svg };
}

/**
 * @param {{ png: string, on: "light" | "dark" | "any" }} sent  the PNG in base64, and the ground over which it can be seen
 * @returns {{ logo: { id: string, width: number, height: number, on: string }, svg: string } | null}
 */
export function companyLogo({ png, on }) {
  try {
    const bytes = Buffer.from(png, "base64");
    check(bytes.toString("base64") === png);
    check(["light", "dark", "any"].includes(on));
    checkImage(bytes);
    const { width, height, data } = PNG.sync.read(bytes);
    for (let i = 0; i < data.length; i += 4) if (!data[i + 3]) data.fill(0, i, i + 3);
    // A pale logo would not be seen on a light page, and the sign-in of the accounts is always light: it brings its ground.
    const edge = on === "dark" ? Math.round(height * 0.2) : 0, w = width + 2 * edge, h = height + 2 * edge;
    return keptLogo(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" data-on="${on}">${edge ? `<rect width="${w}" height="${h}" rx="${edge}" fill="#141519"/>` : ""}`
      + `<image x="${edge}" y="${edge}" width="${width}" height="${height}" href="data:image/png;base64,${PNG.sync.write({ width, height, data }).toString("base64")}"/></svg>`, { on });
  } catch { return null; }
}
