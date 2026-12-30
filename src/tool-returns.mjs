// What is given back to whoever made a tool (oiksys-handed-in.v1, «Returning it»): the reason, who reads it, and what each person
// finds in Inicio of the tools that have been handed in. Whoever made a tool is only what its manifest says, which proves
// nothing: it chooses one reader of the company, whose name is shown before anything is sent, and it gives no permission.
import { createHash } from "node:crypto";
import { holdsAddress } from "./characters.mjs";
import { textProblem, written } from "../public/_frame/v1/problems-model.js";

export const REASON = 1000;
export const later = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/** The last version of a repository, as the collector left it. */
export const currentVersion = ({ versions }) => Object.keys(versions).sort((a, b) => (later(a, b) ? -1 : 1))[0] ?? null;
// A name with @ is an address, and does not come out.
export const named = (name) => (typeof name === "string" && name.trim() && !holdsAddress(name) ? name.trim() : null);

// The name of a note. Whoever reads it may not be who made the tool, and the digest is all that is needed to get its files:
// this one says which note it is and leads to nothing.
const noteId = (repository, digest) => createHash("sha256").update(`note ${repository} ${digest}`).digest("hex");

export class ToolReturns {
  constructor({ db, permissions, now }) { Object.assign(this, { db, permissions, now }); }

  /** The one person of the team who signs in with that address, by the name that the company has for them. */
  async reader(address, handle = this.db) {
    const email = typeof address === "string" ? address.trim().toLowerCase() : "", people = [];
    for (const row of email ? await handle.query(`SELECT DISTINCT u.id, n.name FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id
      LEFT JOIN identities n ON n.user_id=u.id WHERE u.status='active' AND i.email=$1`, [email]) : []) {
      if ((await this.permissions.person(row.id, handle))?.member_type === "team") people.push({ id: row.id, name: named(row.name) });
    }
    if (people.length > 1) return { state: "many" };
    return people[0]?.name ? { state: "one", ...people[0] } : { state: "nobody" };
  }

  /** What has been returned and not published since, by repository and digest. */
  async all() {
    const rows = await this.db.query(`SELECT t.repository::text AS repository, t.digest, t.reason, t.returned_at::text AS at, n.name AS reader, b.name AS by
      FROM oiksys_tool_returns t LEFT JOIN identities n ON n.user_id=t.reader LEFT JOIN identities b ON b.user_id=t.returned_by`);
    return new Map(rows.map((row) => [`${row.repository} ${row.digest}`, { reason: row.reason, at: Number(row.at), by: named(row.by), reader: named(row.reader) }]));
  }

  /** What was returned to this person and still waits for them: until another version of that tool arrives, or this one is published. */
  async of(person, repositories) {
    const rows = await this.db.query(`SELECT t.repository::text AS repository, t.digest, t.version, t.title, t.reason, t.returned_at::text AS at, b.name AS by
      FROM oiksys_tool_returns t LEFT JOIN identities b ON b.user_id=t.returned_by WHERE t.reader=$1
      AND NOT EXISTS (SELECT 1 FROM tool_bundles p JOIN tool_registry r ON r.id=p.tool_id WHERE r.repository=t.repository AND p.digest=t.digest)
      ORDER BY t.returned_at DESC`, [person]);
    const last = new Map(repositories.filter((one) => !one.gone).map((one) => [String(one.id), currentVersion(one)]));
    return rows.filter((row) => last.get(row.repository) === row.version)
      .map(({ repository, digest, version, title, reason, at, by }) => ({ id: noteId(repository, digest), version, title, reason, at: Number(at), by: named(by) }));
  }

  async save(tx, actor, tool, reason, reader) {
    return tx.run(`INSERT INTO oiksys_tool_returns (repository,digest,version,title,reason,reader,returned_by,returned_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING`, [tool.repository, tool.digest, tool.version, tool.title, reason, reader, actor.id, this.now()]);
  }
}

/** The reason as it is kept, or null if it cannot be. */
export function reasonOf(value) {
  if (typeof value !== "string") return null;
  const reason = written(value);
  return reason && reason.length <= REASON && !textProblem(reason) ? reason : null;
}
