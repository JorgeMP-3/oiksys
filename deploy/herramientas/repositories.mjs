// The questions the collector asks the Git host of the company: which repositories there are, which versions each one
// has, and the files of one commit. It is the only file of the portal's side that knows it is GitHub. It only reads, only
// from the address of its API, and follows it nowhere else.
import { createHash } from "node:crypto";

export const LIMITS = { repositories: 1000, versions: 300, files: 2000, file: 5_000_000, all: 40_000_000 };
const SHA = /^[0-9a-f]{40}$/, VERSION = /^v((?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5})\.(?:0|[1-9]\d{0,5}))$/;
const NAME = /^[A-Za-z0-9._-]{1,100}$/, PART = /^(?!\.{1,2}$)[^/\\\0]+$/;
// `refused` is of this version, and stays. Any other fault is of the moment, and is asked again.
export const refuse = (reason) => Object.assign(new Error(reason), { refused: reason });
const down = (reason) => Object.assign(new Error(reason), { reason });

/** @param {{ address: string, key: string, fetchImpl?: typeof fetch }} options `address`: the organisation, as in the kit */
export function repositories({ address, key, fetchImpl = fetch }) {
  const { origin, hostname, pathname, protocol } = new URL(address), owner = pathname.slice(1);
  if (!NAME.test(owner) || (protocol !== "https:" && !(protocol === "http:" && ["localhost", "127.0.0.1"].includes(hostname)))) throw new Error("invalid_address");
  const api = hostname === "github.com" ? "https://api.github.com" : `${origin}/api/v3`;
  async function ask(route, accept = "application/vnd.github+json") {
    let response;
    try {
      response = await fetchImpl(api + route, { redirect: "error", signal: AbortSignal.timeout(30_000),
        headers: { accept, authorization: `Bearer ${key}`, "x-github-api-version": "2022-11-28", "user-agent": "oiksys-collector" } });
    } catch { throw down("unreachable"); }
    if ([401, 403].includes(response.status)) throw down(response.headers.get("x-ratelimit-remaining") === "0" ? "unreachable" : "key_refused");
    if (!response.ok) throw down("unreachable");
    return response;
  }
  async function pages(route, most) {
    const all = [];
    for (let page = 1; all.length < most; page++) {
      const some = await (await ask(`${route}?per_page=100&page=${page}`)).json().catch(() => null);
      if (!Array.isArray(some)) throw down("unreachable");
      all.push(...some);
      if (some.length < 100) break;
    }
    return all;
  }

  return {
    async list() {
      return (await pages(`/orgs/${owner}/repos`, LIMITS.repositories))
        .filter((one) => Number.isSafeInteger(one?.id) && NAME.test(one.name ?? "") && one.archived !== true)
        // What does not say that it is private is taken for public.
        .map((one) => ({ id: one.id, name: one.name, private: one.private === true }));
    },
    async versions(name) {
      return (await pages(`/repos/${owner}/${name}/tags`, LIMITS.versions)).flatMap((tag) => {
        const version = VERSION.exec(tag?.name ?? "")?.[1];
        return version && SHA.test(tag.commit?.sha ?? "") ? [{ version, commit: tag.commit.sha }] : [];
      });
    },
    /** The files of a commit, each one checked against the name Git gives its content. Nothing of them is run. */
    async files({ id, name }, commit) {
      const found = await (await ask(`/repos/${owner}/${name}/git/trees/${commit}?recursive=1`)).json().catch(() => null);
      if (!Array.isArray(found?.tree)) throw down("unreachable");
      if (found.truncated !== false || found.tree.length > LIMITS.files) throw refuse("too_big");
      const wanted = found.tree.filter((entry) => entry?.type !== "tree");
      // No links, no other repositories inside, and no path that leaves the folder.
      if (wanted.some((entry) => entry.type !== "blob" || !["100644", "100755"].includes(entry.mode) || !SHA.test(entry.sha ?? "") || typeof entry.path !== "string"
        || Buffer.byteLength(entry.path) > 1000 || !entry.path.split("/").every((part) => PART.test(part) && Buffer.byteLength(part) <= 200 && !["node_modules", ".git"].includes(part.toLowerCase())))) throw refuse("strange_files");
      if (wanted.some((entry) => !(entry.size <= LIMITS.file)) || wanted.reduce((sum, entry) => sum + entry.size, 0) > LIMITS.all) throw refuse("too_big");
      const files = new Map(), queue = [...wanted];
      await Promise.all(Array.from({ length: 8 }, async () => {
        for (let entry; (entry = queue.pop());) {
          const bytes = Buffer.from(await (await ask(`/repos/${owner}/${name}/git/blobs/${entry.sha}`, "application/vnd.github.raw+json")).arrayBuffer().catch(() => { throw down("unreachable"); }));
          if (createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex") !== entry.sha) throw down("unreachable");
          files.set(entry.path, bytes);
        }
      }));
      // The questions go by name, and a name can pass to another repository between two of them.
      const still = await (await ask(`/repos/${owner}/${name}`)).json().catch(() => null);
      if (still?.id !== id) throw down("unreachable");
      if (still.private !== true) throw refuse("public");
      return files;
    },
  };
}
