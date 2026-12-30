// The photo of each person of the team (oiksys.photos.v1): they put it and take it away themselves, and the rest of the team sees it. A guest never does, and
// neither is it given once its person has left. Whoever leaves loses it for good (`forgetPerson`, views.mjs).
import { randomUUID } from "node:crypto";
import { exactly, fail, invalid } from "./context.mjs";
import { drawInTurn, pixelPng } from "./pixel-png.mjs";
import { UUID } from "./roles.mjs";
import { PHOTO } from "../public/_frame/v1/client-card-model.js";

export const PHOTOS_SCHEMA = "oiksys.photos.v1";
// An open account that is of the team now, as `Membership.resolve` says it.
const OF_THE_TEAM = `FROM oiksys_photos p LEFT JOIN oiksys_users u ON u.id = p.user_id LEFT JOIN identities i ON i.user_id = p.user_id
  WHERE u.status IS DISTINCT FROM 'disabled' AND CASE (SELECT mode FROM local_membership_mode WHERE id = 1)
    WHEN '1' THEN EXISTS (SELECT 1 FROM local_membership l WHERE l.user_id = p.user_id AND l.member_type = 'team') ELSE i.is_guest IS FALSE END`;
const view = row => ({ src: `/api/bff/v1/people/${row.user_id}/photo/${row.id}.png`, width: row.width, height: row.height });

/** The photos of these people, by their identifier: only of who has one and is of the team now. **For an answer to somebody of the team, never to a guest.** */
export async function photosOf(tx, ids) {
  return new Map((await tx.query(`SELECT p.user_id, p.id, p.width, p.height ${OF_THE_TEAM} AND p.user_id = ANY($1)`, [[...new Set(ids.filter(Boolean))]])).map(row => [row.user_id, view(row)]));
}

const MINE = "/api/bff/v1/my-photo", ONE = /^\/api\/bff\/v1\/people\/([^/]+)\/photo\/([^/]+)\.png$/;
export const photoRoute = path => path === MINE || ONE.test(path);
export const PHOTO_BODY = Math.ceil(PHOTO.bytes / 3) * 4 + 1024;

/** As handleContext: the caller has checked the session, and `Origin` and CSRF in a write. It gives `{ image }` for a photo. */
export async function handlePhoto({ db, permissions, now }, { path, search, method, body, identity, authorized }) {
  if (identity.is_guest !== false) fail(403, "forbidden");
  if (search) invalid();
  const mine = async tx => ({ schema_version: PHOTOS_SCHEMA, photo: (await photosOf(tx, [identity.id])).get(identity.id) ?? null });
  if (path !== MINE) {
    if (method !== "GET") fail(405, "method_not_allowed");
    const [, person, id] = ONE.exec(path);
    const [row] = UUID.test(id) ? await db.query(`SELECT p.png ${OF_THE_TEAM} AND p.user_id = $1 AND p.id = $2`, [person.toLowerCase(), id]) : [];
    return { image: Buffer.from(row?.png ?? fail(404, "not_found")) };
  }
  if (!["GET", "PUT", "DELETE"].includes(method)) fail(405, "method_not_allowed");
  if (method === "GET") return mine(db);
  let drawn = null;
  if (method === "PUT") {
    const given = await body();
    exactly(given, ["png"]);
    drawn = (typeof given.png === "string" ? await drawInTurn(identity.id, () => pixelPng(given.png, PHOTO)) : null) ?? fail(400, "picture_invalid");
  }
  return db.tx(async tx => {
    // The lock of whoever takes somebody out of the team: a photo is put before that, and goes with them, or not at all.
    await permissions.lock(tx);
    if (!await authorized(tx)) fail(403, "forbidden");
    // Who enters in two ways, with their account and with Plane, may have put one with each: they are one person, and take away both.
    if (!drawn) await tx.run(`DELETE FROM oiksys_photos WHERE user_id = $1 OR user_id IN (SELECT plane_user_id FROM oiksys_users WHERE id = $1)
      OR user_id IN (SELECT id FROM oiksys_users WHERE plane_user_id = $1 AND plane_link_generation IS NOT NULL)`, [identity.id]);
    else await tx.run(`INSERT INTO oiksys_photos VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (user_id) DO UPDATE SET id = excluded.id, png = excluded.png, width = excluded.width,
      height = excluded.height, at = excluded.at WHERE oiksys_photos.png <> excluded.png`, [identity.id, randomUUID(), drawn.bytes, drawn.width, drawn.height, now()]);
    return mine(tx);
  });
}
