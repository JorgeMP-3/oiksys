import { randomUUID } from "node:crypto";
import { searchRateLimit } from "./search-rate-limit.mjs";

export const FILE_BURST = 32;

// An opaque frame's pictures arrive without a cookie. Give each opening its own
// folder under the displayed revision. The folder identifies a budget, never
// permission to read the document. Only the authenticated outer page creates one.
export function privateFiles(now) {
  const frames = new Map(), byPage = searchRateLimit(now, 2, FILE_BURST), byAuthor = searchRateLimit(now, 6, 96);

  function open(session, row) {
    const frame = randomUUID();
    if (frames.size >= 4096) frames.delete(frames.keys().next().value);
    frames.set(frame, { person: session.user.id, id: row.id, version: row.displayed, expires: session.expires, limited: false });
    return frame;
  }

  function find(id, version, frame) {
    const one = frames.get(frame);
    return one && one.id === id && one.version === version && one.expires > now() ? one : null;
  }

  // There are no separate draft assets. Refuse even the first missing file
  // here, before the session lookup or any service. Only a real iframe from
  // the outer page may go on to the normal author and revision checks.
  function refuse(path, headers) {
    const [, id, version, frame, file] = /^\/m\/~draft-([a-f0-9-]+)\/([a-f0-9-]+)\/([a-f0-9-]+)\/(.*)$/.exec(path) ?? [];
    if (!frame) return 404;
    const one = find(id, version, frame);
    if (!one) return 404;
    if (one.limited) return 429;
    if ((file === "index.html" || file === "~paper.html") &&
        headers["sec-fetch-dest"] === "iframe" && headers["sec-fetch-site"] === "same-origin") return 0;
    if (byPage(id) && byAuthor(one.person)) return 404;
    one.limited = true;
    return 429;
  }

  return { open, find, refuse };
}
