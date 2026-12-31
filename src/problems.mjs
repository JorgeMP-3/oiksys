// oiksys-problems.v1. A problem belongs to its author. Who administers it
// is a decision of the current session, never a list of recipients.
import { createHash, randomUUID } from "node:crypto";
import { API, KINDS, LIMITS, SCHEMA, UUID, oneLine, written, textProblem, titleProblem } from "../public/_frame/v1/problems-model.js";
import { holdsAddress } from "./characters.mjs";
import { drawInTurn, pixelPngApart } from "./pixel-png.mjs";

const HOUR = 3600000, DAY = 24 * HOUR;
const iso = ms => new Date(ms).toISOString();
const validId = id => typeof id === "string" && UUID.test(id);
const label = text => typeof text === "string" && text.trim() && !holdsAddress(text) ? text : null;
const writer = row => ({ id: row.writer, name: label(row.current_name) ?? label(row.writer_name) });
const answer = (status, data) => ({ status, body: { schema_version: SCHEMA, ...data } });

export function problemError(status, code, { item, by, retry } = {}) {
  return { ...answer(status, { error: { code, by }, item }), retry };
}
class Refusal extends Error {
  constructor(...args) { super(args[1]); this.result = problemError(...args); }
}
function requireThat(ok, status = 422, code = "invalid_request") {
  if (!ok) throw new Refusal(status, code);
}
function only(body, keys) {
  requireThat(body && typeof body === "object" && !Array.isArray(body) && Object.keys(body).every(key => keys.includes(key)));
  return body;
}
function line(value, max) {
  if (value === null) return null;
  requireThat(typeof value === "string" && value === oneLine(value) && value.length <= max && !titleProblem(value));
  return value;
}
// Everything else is right, and the picture has not been drawn yet. That takes a moment, and it is not done with the database held.
class ToDraw extends Error {}
function pictureOf(value, { drawn, refused }, at) {
  if (value === null) return null;
  only(value, ["png"]);
  if (typeof value.png === "string" && drawn === undefined) throw new ToDraw();
  if (!drawn) refused.push(at);
  requireThat(drawn, 422, "picture_invalid");
  return drawn;
}

// Who can read what they told: an open account that is of the team now, as `Membership.resolve` says it. Nobody waits for the rest.
const reads = `u.status IS DISTINCT FROM 'disabled' AND CASE (SELECT mode FROM local_membership_mode WHERE id=1)
      WHEN '1' THEN EXISTS (SELECT 1 FROM local_membership l WHERE l.user_id=p.author AND l.member_type='team')
      ELSE a.is_guest IS FALSE END`;
const summary = `SELECT p.*, m.writer, m.writer_name, m.did, m.body, i.name AS current_name,
    a.name AS author_name, first.writer_name AS original_name, first.at AS created_at,
    ${reads} AS active,
    NOT EXISTS (SELECT 1 FROM problem_messages r WHERE r.problem_id=p.id AND r.writer<>p.author) AS alone,
    (SELECT count(*)::int FROM problem_messages r
      WHERE r.problem_id=p.id AND r.revision>p.seen AND r.writer<>p.author) AS unread
  FROM problems p
  JOIN problem_messages m ON m.problem_id=p.id AND m.revision=p.revision
  JOIN problem_messages first ON first.problem_id=p.id AND first.revision=1
  LEFT JOIN identities i ON i.user_id=m.writer
  LEFT JOIN identities a ON a.user_id=p.author
  LEFT JOIN oiksys_users u ON u.id=p.author`;
function summaryOf(row, me) {
  const state = row.solved_at === null ? "open" : "solved";
  return {
    id: row.id, kind: row.kind, title: row.title, state, revision: row.revision,
    waits_for: state === "solved" ? null : row.writer === row.author ? "admin" : row.active ? "author" : null,
    unread: row.author === me.id ? row.unread : 0,
    author: { id: row.author, name: label(row.author_name) ?? label(row.original_name), active: row.active },
    created_at: iso(row.created_at), updated_at: iso(row.updated_at),
    last: { by: writer(row), text: row.body, did: row.did },
    can: ["reply", state === "open" ? "solve" : "reopen", ...(me.admin || row.alone ? ["delete"] : [])],
  };
}

async function item(tx, id, me) {
  const [row] = await tx.query(summary + " WHERE p.id=$1 AND (p.author=$2 OR $3)", [id, me.id, me.admin]);
  requireThat(row, 404, "not_found");
  const messages = await tx.query(`SELECT m.*, i.name AS current_name, pic.message_id IS NOT NULL AS present
    FROM problem_messages m LEFT JOIN identities i ON i.user_id=m.writer
    LEFT JOIN problem_pictures pic ON pic.message_id=m.id WHERE m.problem_id=$1 ORDER BY m.revision`, [id]);
  return { ...summaryOf(row, me), page: row.page, device: row.device,
    messages: messages.map(m => ({ id: m.id, at: iso(m.at), by: writer(m), text: m.body, did: m.did,
      picture: !m.width ? null : m.present ? { src: `${API}/${id}/pictures/${m.id}.png`, width: m.width, height: m.height } : { removed: true } })) };
}

async function list(tx, me, cursor) {
  const args = [me.id, me.admin], where = " WHERE (p.author=$1 OR $2)";
  const [counts] = await tx.query(`SELECT count(*) FILTER (WHERE solved_at IS NULL)::int AS open,
    count(solved_at)::int AS solved FROM problems p` + where, args);
  let after = "";
  if (cursor !== null) {
    const [closed, at, id, extra] = Buffer.from(cursor, "base64url").toString().split(":");
    requireThat(extra === undefined && validId(id) && ["0", "1"].includes(closed) && /^\d+$/.test(at)
      && Number.isSafeInteger(Number(at)) && Buffer.from(`${closed}:${at}:${id}`).toString("base64url") === cursor);
    args.push(closed === "1", Number(at), id);
    after = " AND ((p.solved_at IS NOT NULL), -p.updated_at, p.id) > ($3::boolean, -$4::bigint, $5)";
  }
  const rows = await tx.query(summary + where + after +
    ` ORDER BY (p.solved_at IS NOT NULL), p.updated_at DESC, p.id LIMIT ${LIMITS.list + 1}`, args);
  const last = rows[LIMITS.list - 1];
  const next = rows.length > LIMITS.list
    ? Buffer.from(`${Number(last.solved_at !== null)}:${last.updated_at}:${last.id}`).toString("base64url") : null;
  return answer(200, { counts, next, items: rows.slice(0, LIMITS.list).map(row => summaryOf(row, me)) });
}

async function home(tx, me) {
  // Writing in one's own thread marks everything up to that revision seen.
  // Therefore any unseen last message was written by somebody else.
  const rows = await tx.query(`SELECT p.id, p.title, p.kind, p.author, m.id AS last, m.at,
      m.writer, m.writer_name, m.body, m.did, i.name AS current_name, count(*) OVER () AS total
    FROM problems p JOIN problem_messages m ON m.problem_id=p.id AND m.revision=p.revision
    LEFT JOIN identities i ON i.user_id=m.writer
    WHERE (p.author=$1 AND p.seen<p.revision)
       OR ($2 AND p.author<>$1 AND p.solved_at IS NULL AND m.writer=p.author)
    ORDER BY p.updated_at DESC, p.id LIMIT $3`, [me.id, me.admin, LIMITS.home]);
  return answer(200, { more: (rows[0]?.total ?? 0) - rows.length, items: rows.map(row => ({
    id: row.id, title: row.title, kind: row.kind, at: iso(row.at), last: row.last, text: row.body, from: writer(row),
    what: row.author !== me.id ? "told" : row.did === "open" ? "reopened" : row.did ?? "answered",
  })) });
}

async function read(tx, me, route, cursor) {
  if (!route) return list(tx, me, cursor);
  if (route === "/home") return home(tx, me);
  const [, id, message] = /^\/([^/]+)(?:\/pictures\/([^/]+)\.png)?$/.exec(route) ?? [];
  if (!validId(id)) {
    requireThat(!/^\/[^/]+\/(messages|seen|delete)$/.test(route), 405, "method_not_allowed");
    throw new Refusal(404, "not_found");
  }
  if (!message) return answer(200, { item: await item(tx, id, me) });
  const [picture] = await tx.query(`SELECT pic.pixels FROM problem_pictures pic JOIN problem_messages m ON m.id=pic.message_id
    JOIN problems p ON p.id=m.problem_id WHERE p.id=$1 AND m.id=$2 AND (p.author=$3 OR $4)`, [id, message, me.id, me.admin]);
  requireThat(picture, 404, "not_found");
  return { status: 200, image: Buffer.from(picture.pixels) };
}

async function revisionOf(tx, me, one, revision) {
  requireThat(Number.isSafeInteger(revision) && revision > 0);
  if (one.revision !== revision) {
    const current = await item(tx, one.id, me);
    throw new Refusal(409, "changed", { by: current.last.by.name ?? undefined, item: current });
  }
}

async function save(tx, me, one, sent, at) {
  const { request_id, revision, kind, title, page = null, device = null, text = "", picture = null, state = null } =
    only(sent, one ? ["request_id", "revision", "text", "picture", "state"] : ["request_id", "kind", "title", "text", "page", "device", "picture"]);
  requireThat(validId(request_id));
  const content = one ? [one.id, text, picture, state] : [kind, title, text, page, device, picture];
  const digest = createHash("sha256").update(JSON.stringify(content)).digest("hex");
  const [receipt] = await tx.query("SELECT digest, problem_id FROM problem_receipts WHERE sender=$1 AND request_id=$2", [me.id, request_id]);
  if (receipt) {
    const kept = await item(tx, receipt.problem_id, me);
    if (digest !== receipt.digest) throw new Refusal(409, "already_sent", { item: kept });
    return answer(200, { item: kept });
  }

  requireThat(typeof text === "string" && !textProblem(written(text)));
  const body = written(text), id = one?.id ?? randomUUID(), next = (one?.revision ?? 0) + 1;
  if (one) {
    await revisionOf(tx, me, one, revision);
    requireThat([null, "open", "solved"].includes(state) && state !== (one.solved_at === null ? "open" : "solved"));
    requireThat(body || picture || state);
  } else requireThat(KINDS.includes(kind) && typeof title === "string" && !titleProblem(oneLine(title)));
  const from = one ? [] : [line(page, LIMITS.page), line(device, LIMITS.device)];

  const [recent] = await tx.query("SELECT count(*) AS n, min(sent_at) AS first FROM problem_receipts WHERE sender=$1 AND sent_at>$2", [me.id, at - HOUR]);
  const first = Math.min(recent.first ?? at, me.refused[0] ?? at);
  if (recent.n + me.refused.length >= LIMITS.hourly) throw new Refusal(429, "too_many", { retry: Math.max(1, Math.ceil((first + HOUR - at) / 1000)) });
  const image = pictureOf(picture, me, at), message = randomUUID();
  if (one) {
    const solved = state === "solved" ? at : state === "open" ? null : one.solved_at;
    await tx.run(`UPDATE problems SET revision=$2, updated_at=$3, solved_at=$4,
      seen=CASE WHEN author=$5 THEN $2 ELSE seen END WHERE id=$1`, [id, next, at, solved, me.id]);
  } else {
    await tx.run(`INSERT INTO problems(id,author,kind,title,page,device,revision,seen,updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,1,1,$7)`, [id, me.id, kind, oneLine(title), ...from, at]);
  }
  await tx.run(`INSERT INTO problem_messages(id,problem_id,revision,at,writer,writer_name,body,did,width,height)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [message, id, next, at, me.id, label(me.display_name), body, state, image?.width ?? null, image?.height ?? null]);
  if (image) await tx.run("INSERT INTO problem_pictures(message_id,pixels) VALUES ($1,$2)", [message, image.bytes]);
  await tx.run("INSERT INTO problem_receipts(sender,request_id,sent_at,digest,problem_id) VALUES ($1,$2,$3,$4,$5)", [me.id, request_id, at, digest, id]);
  return answer(201, { item: await item(tx, id, me) });
}

async function write(tx, me, route, sent, at) {
  if (!route) return save(tx, me, null, sent, at);
  const [, id, action] = /^\/([^/]+)\/(messages|seen|delete)$/.exec(route) ?? [];
  if (!id && /^\/[^/]+(?:\/pictures\/[^/]+\.png)?$/.test(route)) throw new Refusal(405, "method_not_allowed");
  requireThat(validId(id), 404, "not_found");
  const [one] = await tx.query("SELECT * FROM problems WHERE id=$1 AND (author=$2 OR $3) FOR UPDATE", [id, me.id, me.admin]);
  requireThat(one, 404, "not_found");
  if (action === "messages") return save(tx, me, one, sent, at);
  if (action === "seen") {
    requireThat(one.author === me.id, 403, "forbidden");
    const { last } = only(sent, ["last"]);
    requireThat(validId(last));
    const updated = await tx.run(`UPDATE problems SET seen=greatest(seen,m.revision) FROM problem_messages m
      WHERE problems.id=$1 AND m.problem_id=problems.id AND m.id=$2`, [id, last]);
    requireThat(updated === 1);
  } else {
    const { revision } = only(sent, ["revision"]);
    if (!me.admin) {
      const other = await tx.query("SELECT 1 FROM problem_messages WHERE problem_id=$1 AND writer<>$2 LIMIT 1", [id, me.id]);
      requireThat(!other.length, 403, "forbidden");
    }
    await revisionOf(tx, me, one, revision);
    await tx.run("DELETE FROM problems WHERE id=$1", [id]);
    await tx.run("INSERT INTO problem_deletions(deleted_at,actor,author) VALUES ($1,$2,$3)", [at, me.id, one.author]);
  }
  return answer(200, { id });
}

export function problemStore(db, now) {
  let cleaned;
  // Decoding a picture takes a moment, and the next one waits for it, also one that is refused and leaves nothing in the database. So the refused ones of the
  // last hour count for the limit of each person. They are forgotten when the portal starts again.
  const refused = new Map();
  function refusedOf(person) {
    const times = refused.get(person) ?? [];
    while (times[0] <= now() - HOUR) times.shift();
    refused.set(person, times);
    return times;
  }
  async function prune() {
    const at = now(), today = Math.floor(at / DAY);
    if (cleaned === today) return;
    await db.run(`WITH expired AS (SELECT id FROM problems WHERE solved_at<=$1 FOR UPDATE)
      DELETE FROM problem_pictures pic USING problem_messages m, expired p
      WHERE pic.message_id=m.id AND p.id=m.problem_id`, [at - LIMITS.pictureDays * DAY]);
    cleaned = today;
  }
  async function perform(method, route, query, body, identity, authorized) {
    const reading = method === "GET" || method === "HEAD";
    try {
      requireThat(identity.is_guest === false, 403, "forbidden");
      requireThat(reading || method === "POST", 405, "method_not_allowed");
      requireThat(![...query.keys()].some(key => key !== "cursor" || route || !reading) && query.getAll("cursor").length <= 1);
      const me = { ...identity, admin: identity.can_manage_roles === true, refused: refusedOf(identity.id) };
      if (!reading) await prune();
      const once = drawn => db.tx(async tx => {
        if (reading) {
          await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
          return read(tx, me, route, query.get("cursor"));
        }
        // Shared with other senders but exclusive against role and membership
        // changes. Serialize the sender's receipts and hourly limit as well.
        await tx.query("SELECT pg_advisory_xact_lock_shared(hashtext('bff.ajustes'))");
        await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.problems'), hashtext($1))", [me.id]);
        const current = await authorized(tx);
        requireThat(current, 403, "forbidden");
        return write(tx, { ...me, admin: current.can_manage_roles === true, drawn }, route, body, now());
      });
      if (!body?.picture) return await once();
      // With a picture, twice: what is not right is refused before drawing it, and after drawing it everything is looked at again.
      return await drawInTurn(identity.id, async () => {
        try { return await once(); } catch (error) { if (!(error instanceof ToDraw)) throw error; }
        return once(await pixelPngApart(body.picture.png, LIMITS.picture));
      });
    } catch (error) {
      if (error instanceof Refusal) return error.result;
      return problemError(503, reading ? "unavailable" : "result_unknown");
    }
  }
  return { perform, prune };
}
