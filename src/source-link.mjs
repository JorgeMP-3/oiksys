import T from "../public/_frame/v1/es.js";

// Only the installer serves a matching archive. No URL can point outside the portal.
export function sourceLink(revision = process.env.OIKSYS_SOURCE_REVISION) {
  if (revision === undefined) return "";
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Invalid source revision");
  return `<a class="ok-link" href="/source/oiksys-${revision}.tar.gz" download>${T.sourceCode} · ${revision.slice(0, 10)}</a>`;
}
