// A zip file with some text and image files, for `proponer`: every computer opens one with a double click, and the kit
// has no dependencies. It says nothing of the computer: no owner, no permissions, and every file with the same date.
import { crc32, deflateRawSync, inflateRawSync } from "node:zlib";
import { closeSync, constants, fstatSync, openSync, readSync } from "node:fs";

/** @param {[string, Buffer][]} files each name with `/`, and its content */
export function zip(files) {
  return archive(files.map(([name, content]) => [name, content, deflateRawSync(content)]));
}

function archive(files) {
  const bodies = [], index = [];
  let offset = 0;
  for (const [name, content, packed] of files) {
    const path = Buffer.from(name), header = Buffer.alloc(26);
    header.writeUInt16LE(20, 0);        // the version of the format that reads it
    header.writeUInt16LE(0x0800, 2);    // the names are UTF-8
    header.writeUInt16LE(8, 4);         // deflate
    header.writeUInt16LE(0x0021, 8);    // 1 January 1980, the first day of the format
    header.writeUInt32LE(crc32(content), 10);
    header.writeUInt32LE(packed.length, 14);
    header.writeUInt32LE(content.length, 18);
    header.writeUInt16LE(path.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(offset, 10);
    bodies.push(Buffer.from("PK\x03\x04", "latin1"), header, path, packed);
    index.push(Buffer.from("PK\x01\x02\x14\x00", "latin1"), header, place, path);
    offset += 30 + path.length + packed.length;
  }
  const list = Buffer.concat(index), end = Buffer.alloc(22);
  end.write("PK\x05\x06", 0, "latin1");
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(list.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...bodies, list, end]);
}

// Only read the format above. Limit input before reading it and output while inflating, even for a false size.
// The collector's limits apply to all entries together, including the proposal. Allow space for names and headers.
const MAX = { entries: 2000, file: 5_000_000, all: 40_000_000, archive: 45_000_000 };
const requireValid = (ok) => { if (!ok) throw new Error("invalid_archive"); };

function bytesOf(file) {
  const fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    requireValid(stat.isFile() && stat.size <= MAX.archive);
    const bytes = Buffer.alloc(stat.size);
    for (let at = 0; at < bytes.length;) {
      const read = readSync(fd, bytes, at, bytes.length - at);
      requireValid(read);
      at += read;
    }
    return bytes;
  } finally { closeSync(fd); }
}

export function readZip(file) {
  const bytes = bytesOf(file), entries = [];
  let at = 0, total = 0;
  while (bytes.readUInt32LE(at) === 0x04034b50) {
    const length = bytes.readUInt16LE(at + 26), start = at + 30 + length;
    const size = bytes.readUInt32LE(at + 22), end = start + bytes.readUInt32LE(at + 18);
    requireValid(entries.length < MAX.entries && length <= 1033 && end <= bytes.length
      && size <= MAX.file && (total += size) <= MAX.all);
    const name = bytes.toString("utf8", at + 30, start), packed = bytes.subarray(start, end);
    const { buffer, engine } = inflateRawSync(packed, { maxOutputLength: Math.max(1, size), info: true });
    requireValid(buffer.length === size && engine.bytesWritten === packed.length);
    entries.push([name, buffer, packed]);
    at = end;
  }
  // Recreate both headers from the bytes, keeping the original compressed stream. This also checks the CRC,
  // offsets, encoding and flags and excludes links, permissions, extra fields and a conflicting central directory.
  requireValid(entries.length && bytes.equals(archive(entries)));
  return entries;
}
