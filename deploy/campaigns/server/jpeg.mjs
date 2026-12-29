// What somebody uploads is served to other people, so it is not kept as it came. It is read part by part and written again with
// only what draws the picture: a page or a program that calls itself a picture does not get through, and what a camera writes
// beside it (the place, the date, the device, a smaller copy) stays out, whoever sent it and by whatever way.
const SOI = 0xd8, EOI = 0xd9, SOS = 0xda, FRAMES = new Set([0xc0, 0xc1, 0xc2]);
// The tables the picture is drawn with: Huffman, quantization and how often it restarts.
const TABLES = new Set([0xc4, 0xdb, 0xdd]);
// The one every program writes, so that the colours are read in the usual way: «JFIF», version 1.1, square pixels, nothing else.
const HEAD = Buffer.from([0xff, SOI, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
// A picture that comes little by little has ten passes. Hundreds of them take minutes of the phone that opens it.
const PASSES = 12;
// One has tens of parts, with what a camera writes. Of half a million, of four bytes each, everybody else would wait for the end.
const PARTS = 200;

/**
 * @param {Buffer} bytes
 * @param {{ side: number, pixels: number, bytes: number }} most  how long a side may be, how many pixels it may have and how much it may weigh
 * @returns {{ bytes: Buffer, width: number, height: number } | null}  null when it is not a picture that can be shown
 */
export function cleanJpeg(bytes, most) {
  if (bytes.length > most.bytes || bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== SOI) return null;
  const kept = [HEAD];
  let at = 2, size = null, passes = 0, parts = 0;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const kind = bytes[at + 1];
    // Any number of these may go before a part.
    if (kind === 0xff) { at++; continue; }
    // What comes after the end is not of the picture, and is not kept.
    if (kind === EOI) return size && passes ? { bytes: Buffer.concat([...kept, Buffer.from([0xff, EOI])]), width: size.width, height: size.height } : null;
    if (at + 4 > bytes.length || ++parts > PARTS) return null;
    const end = at + 2 + bytes.readUInt16BE(at + 2);
    if (end < at + 4 || end > bytes.length) return null;
    if (FRAMES.has(kind)) {
      size = size ? null : frame(bytes.subarray(at + 4, end), most);
      if (!size) return null;
    } else if (kind === SOS) {
      if (!size || ++passes > PASSES || !head(bytes.subarray(at + 4, end), size.colours)) return null;
      const next = drawn(bytes, end);
      if (next < 0) return null;
      kept.push(bytes.subarray(at, next));
      at = next;
      continue;
    } else if (!TABLES.has(kind)) {
      // What programs write for themselves, and comments: read over and left out. Nothing else belongs here.
      if ((kind & 0xf0) !== 0xe0 && kind !== 0xfe) return null;
      at = end;
      continue;
    } else if (!exact(kind, bytes.subarray(at + 4, end))) return null;
    kept.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

/** Its size, when it is one that a phone can open: eight bits, in grey or in colour. */
function frame(part, most) {
  if (part.length < 6) return null;
  const height = part.readUInt16BE(1), width = part.readUInt16BE(3), colours = part[5];
  if (part[0] !== 8 || ![1, 3].includes(colours) || part.length !== 6 + colours * 3) return null;
  return width && height && width <= most.side && height <= most.side && width * height <= most.pixels ? { width, height, colours } : null;
}
/** The head of a pass, with nothing after what it has to say. */
const head = (part, colours) => part[0] >= 1 && part[0] <= colours && part.length === 4 + part[0] * 2;
/** Whether a part is made of whole tables and ends with the last one: what comes after it draws nothing, and is of whoever wrote it. */
function exact(kind, part) {
  if (kind === 0xdd) return part.length === 2;
  let at = 0;
  while (at < part.length) {
    const type = part[at] >> 4;
    if (type > 1 || (part[at] & 15) > 3) return false;
    if (kind === 0xdb) at += 65 + type * 64;
    else { let codes = 0; for (let n = 1; n <= 16; n++) codes += part[at + n]; at += 17 + codes; }
  }
  return at > 0 && at === part.length;
}

/** Where what is drawn ends: at the first mark that is not a byte `ff` of the drawing itself nor a restart. */
function drawn(bytes, from) {
  // One by one: a drawing may be made of these bytes alone, and looking for each with `indexOf` takes a hundred times more.
  for (let at = from; at + 1 < bytes.length; at++) {
    if (bytes[at] !== 0xff) continue;
    const kind = bytes[at + 1];
    if (kind !== 0 && kind !== 0xff && (kind < 0xd0 || kind > 0xd7)) return at;
  }
  return -1;
}
