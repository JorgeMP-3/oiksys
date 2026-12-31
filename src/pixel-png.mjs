// The browser sends the result of drawing on a canvas. Decode it and make a
// new file from visible pixels alone. No uploaded chunk reaches the response.
import { Worker } from "node:worker_threads";
import { crc32, inflateSync } from "node:zlib";
import { PNG } from "pngjs";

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
      check(width && width <= limits.width && height && height <= limits.height && width * height <= (limits.dots ?? Infinity));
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

// A new file weighs about what was sent, a little less or half as much again. One made on purpose may be a hundred times more, in the
// database and in every copy.
const MORE = 2;

/** `png` in base64, with the `limits` of the page: { width, height, bytes, dots? }. Null when it is anything else. `bytes` is the new file, and `pixels` what it draws. */
export function pixelPng(png, limits) {
  try {
    const bytes = Buffer.from(png, "base64");
    check(bytes.toString("base64") === png);
    checkImage(bytes, limits);
    const { width, height, data } = PNG.sync.read(bytes);
    for (let i = 0; i < data.length; i += 4) {
      if (!data[i + 3]) data.fill(0, i, i + 3);
    }
    const drawn = PNG.sync.write({ width, height, data });
    check(drawn.length <= limits.bytes * MORE);
    return { bytes: drawn, width, height, pixels: data };
  } catch { return null; }
}

const drawing = new Map();
/** Draws for one person one picture at a time, and between two of them the portal answers whoever is waiting: drawing one stops everything else. */
export async function drawInTurn(person, draw) {
  const mine = (drawing.get(person) ?? Promise.resolve()).then(() => new Promise(setImmediate)).then(draw), ended = mine.then(() => {}, () => {});
  drawing.set(person, ended);
  try { return await mine; } finally { if (drawing.get(person) === ended) drawing.delete(person); }
}

let before = Promise.resolve();
/** As `pixelPng`, without `pixels`, for one that may be large: in a thread of its own, so the portal goes on answering. One at a time, and no more memory than for one. It rejects when the thread could not end. */
export function pixelPngApart(png, limits) {
  const mine = before.then(() => new Promise((done, failed) => {
    const thread = new Worker(new URL("./pixel-png-thread.mjs", import.meta.url), { workerData: { png, limits }, env: {} });
    thread.once("message", (drawn) => done(drawn && { ...drawn, bytes: Buffer.from(drawn.bytes) }));
    thread.once("error", failed);
    thread.once("exit", () => failed(new Error("the picture was not drawn")));
  }));
  before = mine.catch(() => {});
  return mine;
}
