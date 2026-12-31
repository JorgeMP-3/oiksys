// The last hour of work is the queue, also when the portal has just started. There are no addresses,
// words or copies of a permission in it. The same link in every letter resolves only after sign-in.
// Whoever chose it has them in Telegram: the same work, and only the last step is another one.
import { areaTurn, ASKED_BACK, KIND, LAST } from "./requests.mjs";
import { waitingPosters } from "./poster-notices.mjs";

const MINUTE = 60_000, WAIT = 10 * MINUTE, HOUR = 60 * MINUTE, WEEK = 7 * 24 * HOUR, AGAIN = [2, 5, 15];
const RECENT = `SELECT DISTINCT request_id FROM oiksys_request_log WHERE at >= $1
  AND action IN ('asked', 'sent_message', 'drafted', 'seen')`;
const PEOPLE = `FROM oiksys_identities i JOIN oiksys_users u ON u.id=i.user_id
  LEFT JOIN oiksys_notice_preferences p ON p.person=i.user_id
  WHERE i.issuer=$2 AND u.status='active' AND i.last_seen IS NOT NULL AND p.enabled IS NOT FALSE`;
const MAIL = "(i.email IS NOT NULL AND i.email_verified_at IS NOT NULL)";

// One key for exactly what the person opened. A draft can be for the area while the conversation
// is waiting for its asker. Never let a change to that draft wake the asker again.
function question(id, asked, draft, last, at) {
  return { item: "requests:" + id, turn: !asked && draft ? "draft:" + draft : last ? "message:" + last : "question", at };
}

export class WorkNotices {
  /** `telegram`: the one of telegram-notices.mjs, or null without that application. */
  constructor({ requests, sectionAccess, gateway, issuer, posters, telegram = null }) {
    Object.assign(this, { requests, sectionAccess, gateway, issuer, posters, telegram });
    // Without Telegram, whoever had chosen it is as everybody else.
    this.people = PEOPLE + (telegram ? ` AND (${MAIL} OR p.way='telegram')` : " AND " + MAIL);
    const { db, now, permissions } = requests;
    Object.assign(this, { db, now, permissions });
  }

  async preference(person, tx) {
    if (!tx) return this.permissions.snapshot(tx => this.preference(person, tx));
    const [row] = await tx.query("SELECT enabled, way FROM oiksys_notice_preferences WHERE person=$1", [person]);
    const { enabled, way } = row ?? { enabled: true, way: "mail" }, telegram = await this.telegram?.state(tx, person);
    if (!telegram) return { enabled };
    // Whether what does not reach their Telegram has another place to go.
    const [address] = await tx.query(`SELECT 1 FROM oiksys_identities i WHERE i.user_id=$1 AND i.issuer=$2 AND ${MAIL}`, [person, this.issuer]);
    return { enabled, way, telegram, mail: Boolean(address) };
  }
  /** `way`: where, or nothing if they have not said. Null: they may not choose that. */
  async choose(person, enabled, way, authorized) {
    return this.db.tx(async tx => {
      if (!await authorized(tx) || way && !await this.telegram?.state(tx, person)) return null;
      // Only turning them on again leaves out what was there before: another way does not lose what is waiting.
      await tx.run(`INSERT INTO oiksys_notice_preferences (person,enabled,changed_at,way) VALUES ($1,$2,CASE WHEN $2 THEN 0 ELSE $3::bigint END,coalesce($4,'mail'))
        ON CONFLICT (person) DO UPDATE SET enabled=excluded.enabled, way=coalesce($4,oiksys_notice_preferences.way),
          changed_at=CASE WHEN oiksys_notice_preferences.enabled <> excluded.enabled THEN $3 ELSE oiksys_notice_preferences.changed_at END`,
      [person, enabled, this.now(), way ?? null]);
      return this.preference(person, tx);
    });
  }

  // Only a detail read by a person comes here. Lists, agents and the separate «Visto» action do not count.
  async opened(person, request) {
    if (!request?.turn) return;
    const { item, turn } = question(request.id, request.asked_by.id === person, request.draft?.id, request.messages.at(-1)?.id);
    await this.db.run(`INSERT INTO oiksys_work_notices (person,item,turn,at,opened) VALUES ($1,$2,$3,$4,true)
      ON CONFLICT (person,item,turn) DO UPDATE SET opened=true WHERE NOT oiksys_work_notices.opened`, [person, item, turn, this.now()]);
  }

  async candidates(since, hasPosters) {
    return this.db.query(`WITH active AS (SELECT r.area, r.asked_by FROM oiksys_requests r
      JOIN (${RECENT}) a ON a.request_id=r.id WHERE r.kind=$3 AND r.deleted_at IS NULL AND r.answered_by IS NULL)
      SELECT i.user_id ${this.people} AND ($5 OR i.user_id IN (SELECT asked_by FROM active)
        OR i.user_id IN (SELECT user_id FROM role_assignments WHERE role IN (SELECT area FROM active))
        OR (i.user_id = ANY($4) AND EXISTS (SELECT 1 FROM active WHERE area='admin')))`,
    [since, this.issuer, KIND, [...this.permissions.roles.owners], hasPosters]);
  }

  async questions(tx, person, since, role) {
    const rows = await tx.query(`SELECT r.id,r.client_id,r.kind,r.asked_by,r.asked_at,r.draft_id,r.drafted_at,r.drafted_by,
      r.answered_by,r.seen_message,l.id AS last,l.person,l.position,l.at AS said_at, (${ASKED_BACK}) AS back,
      EXISTS (SELECT 1 FROM oiksys_context c WHERE c.client_id=r.client_id) AS has_texts
      FROM oiksys_requests r JOIN (${RECENT}) a ON a.request_id=r.id ${LAST}
      WHERE r.kind=$2 AND r.deleted_at IS NULL AND r.answered_by IS NULL AND (r.asked_by=$3 OR r.area=$4)`,
    [since, KIND, person, role]);
    if (!rows.length) return [];
    const [listed, reads, edits, confirms] = await this.permissions.reaches(person,
      [["clientes", "leer"], ["context", "leer"], ["context", "editar"], ["context", "confirmar"]], tx);
    return rows.flatMap(row => {
      const asked = row.asked_by === person;
      if (!listed.has(row.client_id) || !reads.has(row.client_id)) return [];
      if (asked ? !row.back : !areaTurn(row, person, edits, confirms) || row.drafted_by === person) return [];
      // Saying «Visto» to the area's own message is not asking them something new.
      if (!asked && !row.draft_id && row.last && row.person !== row.asked_by) return [];
      return [question(row.id, asked, row.draft_id, row.last, !asked && row.draft_id ? row.drafted_at : row.said_at ?? row.asked_at)];
    });
  }

  async waiting(tx, person, now, posters = [], age = HOUR) {
    const [who] = await tx.query(`SELECT i.subject, i.email, ${MAIL} AS verified, p.way, greatest(i.email_verified_at, p.changed_at, $3::bigint) AS since
      ${this.people} AND i.user_id=$1`, [person, this.issuer, now - age]);
    if (!who) return null;
    const role = await this.requests.role(tx, person), levels = (await this.sectionAccess.matrix(tx))[role];
    if (!this.permissions.roles.canSee({ role, is_guest: false }, "home", levels)) return null;
    const work = await this.questions(tx, person, who.since, role);
    work.push(...await waitingPosters(tx, person, this.permissions, posters));
    const marks = await tx.query("SELECT * FROM oiksys_work_notices WHERE person=$1 AND item = ANY($2)", [person, work.map(one => one.item)]);
    const byTurn = new Map(marks.map(mark => [mark.item + "/" + mark.turn, mark]));
    const pending = work.filter(one => one.at >= who.since && one.at <= now)
      .map(one => ({ ...one, mark: byTurn.get(one.item + "/" + one.turn) })).filter(one => !one.mark?.opened);
    return { who, pending };
  }

  async destination(person) {
    const posters = await this.posters?.(true).catch(() => []) ?? [];
    const work = await this.permissions.snapshot(tx => this.waiting(tx, person, this.now(), posters, WEEK));
    const next = work?.pending.filter(one => one.mark?.attempts && !one.mark.retry_at).sort((a, b) => b.at - a.at)[0];
    if (!next) return "/next/";
    return next.href ?? "/next/?" + new URLSearchParams({ abre: next.item });
  }

  // Commit before the call. A cut or an answer lost after DATA must never produce a second mail.
  // Concurrent drains or a reader marking this turn conflict on the same unique row.
  async take(person, posters) {
    return this.db.tx(async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ");
      const now = this.now(), work = await this.waiting(tx, person, now, posters);
      if (!work) return;
      const batch = work.pending.filter(({ mark }) => !mark || mark.retry_at !== null && mark.retry_at <= now);
      if (!batch.some(one => one.at <= now - WAIT)) return;
      for (const { item, turn } of batch) {
        await tx.run(`INSERT INTO oiksys_work_notices (person,item,turn,at,attempts) VALUES ($1,$2,$3,$4,1)
          ON CONFLICT (person,item,turn) DO UPDATE SET attempts=oiksys_work_notices.attempts+1, retry_at=NULL`,
        [person, item, turn, now]);
      }
      const { subject, email, verified, way } = work.who;
      // While it is turned off, or they have lost it, their notices go by mail. Their choice stays.
      return { batch, mail: verified ? { subject, email } : null, telegram: way === "telegram" && await this.telegram?.state(tx, person) === "on",
        last: batch.some(({ mark }) => !AGAIN[mark?.attempts ?? 0]) };
    });
  }

  /** Whether it surely did not leave and is worth trying again. */
  async leave(person, { mail, telegram, last }) {
    const said = telegram ? await this.telegram.send(person) : "mail";
    // It surely did not leave, and it will not be asked again: the mail is what is left.
    if (said !== "mail" && !(said === "retry" && last && mail)) return said === "retry";
    return mail ? (await this.gateway.send("notice", mail))?.retry === true : false;
  }

  async deliver(person, posters) {
    const taken = await this.take(person, posters);
    if (!taken) return;
    const { batch } = taken;
    if (!await this.leave(person, taken)) return true;
    // Only the relay, or the way out of the bot, can tell us that a message definitely did not go out.
    await this.db.tx(async tx => {
      for (const { item, turn, mark } of batch) {
        const minutes = AGAIN[mark?.attempts ?? 0];
        if (minutes) await tx.run(`UPDATE oiksys_work_notices SET retry_at=$4
          WHERE person=$1 AND item=$2 AND turn=$3 AND NOT opened`, [person, item, turn, this.now() + minutes * MINUTE]);
      }
    });
    return true;
  }

  async drain() {
    if (this.busy) return;
    this.busy = true;
    try {
      const since = this.now() - HOUR;
      await this.db.run("DELETE FROM oiksys_work_notices WHERE at < $1", [this.now() - WEEK]);
      // Refresh after each mail attempt so somebody else's decision reaches the next recipient.
      const read = async () => await this.posters?.().catch(() => []) ?? [];
      let posters = await read(), refresh = false;
      for (const { user_id } of await this.candidates(since, posters.length > 0)) {
        if (posters.length && refresh) posters = await read();
        // No network call holds a database connection. Failure for one person leaves the others alone.
        refresh = await this.deliver(user_id, posters).catch(() => true);
      }
    } finally { this.busy = false; }
  }
}
