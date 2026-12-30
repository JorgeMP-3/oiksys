// Compare just the page, including every public asset and path. The collector already has the manifest
// of the commit. Neither the submitted page nor its expected fingerprint goes to the build.
import { createHash } from "node:crypto";

export function pageDigest(files) {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const bytes = files.get(path);
    hash.update(JSON.stringify([path, bytes.length])).update("\n").update(bytes);
  }
  return hash.digest("hex");
}
