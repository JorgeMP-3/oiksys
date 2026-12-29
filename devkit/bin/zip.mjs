// A zip file with some text and image files, for `proponer`: every computer opens one with a double click, and the kit
// has no dependencies. It says nothing of the computer: no owner, no permissions, and every file with the same date.
import { crc32, deflateRawSync } from "node:zlib";

/** @param {[string, Buffer][]} files each name with `/`, and its content */
export function zip(files) {
  const bodies = [], index = [];
  let offset = 0;
  for (const [name, content] of files) {
    const path = Buffer.from(name), packed = deflateRawSync(content), header = Buffer.alloc(26);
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
