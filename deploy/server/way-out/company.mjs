// Company keys have no person, agent or general forwarding route. A read pushes a complete snapshot
// to the application's private listener. The final transaction here decides which snapshot is visible.
import { randomUUID } from "node:crypto";
import { graph, KeyRefused, RateLimited } from "./graph.mjs";

const COMPANY = "company", CLIENT = /^cl_[0-9a-hjkmnp-tv-z]{26}$/, ACCOUNT = /^[1-9][0-9]{0,24}$/;
const day = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, "0")).join("-");
const offset = (date, n) => new Date(Date.parse(date) + n * 864e5).toISOString().slice(0, 10);

export function companyReader({ keep, application, origin, salida, authorization, destination, calendar = keep.now, portal, repeated, no }) {
  const { db, now } = keep, network = salida.clave.red;
  const whole = salida.rutas.length === 5;
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  db.exec(`CREATE TABLE IF NOT EXISTS ties (
      id TEXT PRIMARY KEY, network TEXT NOT NULL, account TEXT NOT NULL, client TEXT NOT NULL,
      first TEXT, last TEXT, publication TEXT, succeeded INTEGER, scheduled TEXT NOT NULL);
    CREATE UNIQUE INDEX IF NOT EXISTS tied_once ON ties(network, account) WHERE last IS NULL;
    CREATE TABLE IF NOT EXISTS readings (
      kind TEXT PRIMARY KEY, tie TEXT NOT NULL, day TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS coverage (tie TEXT PRIMARY KEY, through TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS advert_coverage (tie TEXT NOT NULL, ad TEXT NOT NULL,
      through TEXT NOT NULL, PRIMARY KEY(tie,ad));
    UPDATE readings SET state='cut' WHERE state='reading';`);
  const current = () => db.prepare("SELECT * FROM ties WHERE network=? AND last IS NULL").get(network);
  const reading = kind => db.prepare("SELECT day, at, state FROM readings WHERE kind=? AND tie=?").get(kind, current()?.id ?? "") ?? null;
  const publications = () => db.prepare("SELECT * FROM ties WHERE publication IS NOT NULL").all();
  const today = () => day(new Date(calendar()));
  const saved = () => keep.row(COMPANY);
  const address = tie => tie.network + ":" + tie.account;
  let busy = false;

  async function exclusive(work) {
    if (busy) no(409, "busy");
    busy = true;
    try { return await work(); } finally { busy = false; }
  }

  async function active() {
    const list = await portal("permisos/v1/clientes?app=" + application + "&con=activos", { authorization });
    if (list?.schema_version !== "oiksys.permisos.v1" || list.app !== application || !Array.isArray(list.clientes)
      || list.clientes.some(id => typeof id !== "string" || !CLIENT.test(id))) throw Error();
    return list.clientes;
  }

  function disconnect(by, reason) {
    const row = saved();
    if (!row || row.state === "ended") return;
    if (row.state === "connected") keep.leave(row, reason);
    keep.remove(COMPANY, "ended");
    keep.note(by, COMPANY, "erased", reason);
  }

  function keyFor(tie) {
    const row = saved();
    if (row?.state !== "connected") return null;
    const key = row.until > now() && tie && row.account === address(tie) && keep.keyOf(row);
    if (!key) disconnect(null, row.until <= now() ? "a_year" : "lost");
    return key || null;
  }

  async function connect(by, key) {
    const tie = current();
    if (!tie) no(409, "no_tie");
    if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{16,255}$/.test(key)) no(422, "key_refused");
    if (!(await active()).includes(tie.client)) no(409, "inactive");
    const reader = graph({ origin, salida, account: tie.account, key, repeated, signal: AbortSignal.timeout(6000) });
    const currency = await reader.verify().catch(() => no(422, "key_refused"));
    if (currency !== "EUR") no(422, "currency");
    if (keyFor(tie) === key) return;
    // Use the existing encrypted file format. The authenticated context includes the network and account.
    if (saved()?.state === "connected") keep.leave(saved(), "replaced");
    else keep.name({ person: COMPANY, email: COMPANY, generation: COMPANY });
    keep.connect({ person: COMPANY, account: address(tie), key });
    keep.note(by, COMPANY, "connected");
  }

  async function deliver(path, body, signal) {
    const response = await fetch(destination + path, { method: "POST", redirect: "error", signal,
      headers: { authorization, "content-type": "application/json" }, body: JSON.stringify(body) });
    await response.body?.cancel();
    if (response.status !== 204) throw Error();
  }

  // An interrupted acknowledgement is reconciled with the same authoritative list on the next round.
  const prune = () => {
    const ties = publications();
    return deliver("/prune", { keep: ties.map(one => one.publication), ties }, AbortSignal.timeout(3000));
  };

  async function assign(by, body, remove) {
    const before = current(), { client, account, previous, reason } = body;
    if (previous !== (before?.id ?? null)) no(409, "changed");
    if (remove) {
      if (!before) no(409, "no_tie");
      disconnect(by, "untied");
    } else {
      if (body.network !== network || typeof account !== "string" || !ACCOUNT.test(account)
        || typeof client !== "string" || !CLIENT.test(client)) no(422, "invalid_request");
      if (before && (account !== before.account || client === before.client || !["transfer", "correction"].includes(reason))) no(422, "invalid_request");
      if (!(await active()).includes(client)) no(409, "inactive");
    }
    const transfer = !remove && before && reason === "transfer";
    const id = randomUUID(), copied = before?.publication && !remove && !transfer ? randomUUID() : null;
    // Stage a corrected copy under two new IDs. As with a read, only a committed publication is visible.
    if (copied) await deliver("/correct", { before, id, client, publication: copied }, AbortSignal.timeout(3000))
      .catch(() => no(503, "correction_failed"));
    db.exec("BEGIN IMMEDIATE");
    try {
      if (transfer) run("UPDATE ties SET last=? WHERE id=?", offset(today(), -1), before.id);
      // Retire the assignment and its figures, but keep evidence that this account has had an owner.
      else if (remove) run("UPDATE ties SET last=?,publication=NULL,succeeded=NULL WHERE id=?", offset(today(), -1), before.id);
      else if (before) run("DELETE FROM ties WHERE id=?", before.id);
      if (copied) {
        run("UPDATE coverage SET tie=? WHERE tie=?", id, before.id);
        run("UPDATE advert_coverage SET tie=? WHERE tie=?", id, before.id);
      } else if (before) {
        run("DELETE FROM coverage WHERE tie=?", before.id);
        run("DELETE FROM advert_coverage WHERE tie=?", before.id);
      }
      if (!remove) {
        // A correction keeps this assignment's boundary. A reconnection can go back only to the
        // latest assignment of the same client, never past an intervening owner.
        const last = before ?? db.prepare("SELECT client, first FROM ties WHERE network=? AND account=? ORDER BY rowid DESC LIMIT 1").get(network, account);
        const correction = before && !transfer;
        const first = !last ? null : correction || last.client === client ? last.first : today();
        const scheduled = new Date(calendar()).getHours() < 2 ? today() : offset(today(), 1);
        run("INSERT INTO ties(id,network,account,client,first,scheduled,publication,succeeded) VALUES(?,?,?,?,?,?,?,?)",
          id, network, account, client, first, scheduled, copied, copied ? before.succeeded : null);
      }
      keep.note(by, COMPANY, remove ? "untied" : transfer ? "transferred" : before ? "corrected" : "tied",
        JSON.stringify([network, before?.account ?? account, before?.client ?? null, remove ? null : client]));
      db.exec("COMMIT");
    } catch (error) { db.exec("ROLLBACK"); throw error; }
    if (before && !transfer) await prune().catch(() => {});
  }

  // A published list can have no adverts, or omit one. Only the adverts it included
  // have been read through that day. Earlier readers kept only the account date.
  function windows(tie, date) {
    const clamp = start => tie.first && tie.first > start ? tie.first : start;
    const recent = clamp(offset(date, -35));
    if (!whole) return { since: recent };
    const oldest = clamp(offset(date, -90));
    const from = through => {
      if (!through || through < oldest) return oldest;
      const missed = offset(through, 1);
      return missed < recent ? missed : recent;
    };
    const since = from(db.prepare("SELECT through FROM coverage WHERE tie=?").get(tie.id)?.through);
    const previous = db.prepare("SELECT through FROM advert_coverage WHERE tie=? AND ad=?");
    return { since, sinceFor: ad => from(previous.get(tie.id, ad)?.through) };
  }

  async function collect(kind, by) {
    const tie = current(), date = today();
    if (!tie) no(409, "no_tie");
    const mark = state => run("INSERT OR REPLACE INTO readings VALUES(?,?,?,?,?)", kind, tie.id, date, now(), state);
    mark("reading");
    keep.note(by, COMPANY, kind, tie.id);
    let state = "portal";
    try {
      if (!(await active()).includes(tie.client)) return mark("inactive");
      const key = keyFor(tie);
      if (!key) return mark("no_key");
      const window = windows(tie, date), until = offset(date, -1);
      if (window.since > until) return mark("tomorrow");
      state = "failed";
      const signal = AbortSignal.timeout(14000);
      const reader = graph({ origin, salida, account: tie.account, key, repeated, signal });
      if (await reader.verify() !== "EUR") return mark("currency");
      const data = await reader.read({ ...window, until });
      const since = whole ? data.reduce((start, item) => item.since < start ? item.since : start, window.since) : window.since;
      const publication = randomUUID();
      state = "delivery";
      await deliver("/read", { tie, publication, since, until, data }, signal);
      db.exec("BEGIN IMMEDIATE");
      try {
        run("UPDATE ties SET publication=?, succeeded=? WHERE id=?", publication, now(), tie.id);
        if (whole) {
          run("INSERT OR REPLACE INTO coverage VALUES(?,?)", tie.id, until);
          for (const { advert } of data) run("INSERT OR REPLACE INTO advert_coverage VALUES(?,?,?)", tie.id, advert.id, until);
        }
        mark("read");
        db.exec("COMMIT");
      } catch (error) { db.exec("ROLLBACK"); throw error; }
      if (whole && kind === "manual") await prune().catch(() => {});
    } catch (error) { mark(error instanceof KeyRefused ? "key_refused" : error instanceof RateLimited ? "limited" : state); }
  }

  async function round() {
    if (busy) return;
    await exclusive(async () => {
      for (const name of keep.strays()) {
        if (name === COMPANY && saved()) keep.leave(saved(), "cut_short");
        keep.discard(name);
      }
      const tie = current(), night = reading("night");
      keyFor(tie);
      // A backup may stop the portal or interrupt this very round. Retry when it comes back.
      if (tie && today() >= tie.scheduled && new Date(calendar()).getHours() >= 2
        && (night?.day !== today() || ["failed", "portal", "delivery", "cut", "limited"].includes(night.state)))
        await collect("night", null);
      else if (tie && reading("manual")?.state === "limited") await collect("manual", null);
      run("UPDATE ties SET publication=NULL WHERE succeeded < ?", now() - 730 * 864e5);
      keep.rounded();
      await prune().catch(() => {});
    });
  }

  function status(scope) {
    const tie = current(), row = saved();
    if (tie && !scope.clientes.includes(tie.client)) return {
      schema_version: "oiksys.way-out.v1", company: true, restricted: true,
      ...(scope.todos ? { retire: tie.id, clients: scope.clientes } : {}),
    };
    return { schema_version: "oiksys.way-out.v1", company: true, program: salida.programa, network, clients: scope.clientes,
      tie: tie ? { id: tie.id, account: tie.account, client: tie.client, first: tie.first, succeeded: tie.succeeded } : null,
      until: row?.state === "connected" ? row.until : null, pending: keep.left(COMPANY).map(({ at, reason }) => ({ at, reason })),
      night: reading("night"), manual: reading("manual"), busy };
  }

  async function administer(by, method, what, body, scope) {
    if (what === "me" && method === "GET") return status(scope);
    await exclusive(async () => {
      const tie = current();
      // Check both sides, even if the caller knows a previous assignment ID.
      if (tie && !scope.clientes.includes(tie.client)) {
        // All-client administrators may transfer an archived account by assignment ID alone.
        // A correction would expose the archived client's figures. Never accept it here.
        if (!scope.todos || what !== "tie" || (method !== "DELETE" && !(method === "PUT" && body.reason === "transfer"))
          || (await active()).includes(tie.client)) no(403, "forbidden");
        body = { ...body, account: tie.account, network };
      }
      if (what === "tie" && method === "PUT" && !scope.clientes.includes(body.client)) no(403, "forbidden");
      if (what === "me" && method === "PUT") return connect(by, body.key);
      if (what === "me" && method === "DELETE") return disconnect(by, "disconnected");
      if (what === "tie" && ["PUT", "DELETE"].includes(method)) return assign(by, body, method === "DELETE");
      if (what === "read" && method === "POST") return collect("manual", by);
      no(404, "not_found");
    });
    return status(scope);
  }
  return { administer, publications, round };
}
