import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

// A longer key puts newly built URLs outside the old installed worker's ten-digit cache.
export const ASSET_VERSION_LENGTH = 16;
export const hashOfBytes = (data) => createHash("sha256").update(data).digest("hex").slice(0, ASSET_VERSION_LENGTH);
export const hashOf = async (file) => hashOfBytes(await readFile(file));
