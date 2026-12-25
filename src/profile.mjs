// The server authenticates, validates Origin/CSRF and limits the JSON before it calls this module. The identity comes
// only from the verified token, never from the body.
import { DEPARTMENTS, ROLES, validateProfile } from "../public/profile-model.js";
export { validateProfile, profileBlocks, recommendations, newsRecommendationId } from "../public/profile-model.js";

// What is stored, as one object. A profile written by the old PATCH is an array: the object first, then each change
// as a JSON string (see patchProfile). Its parts are merged in order, so the person's last choices are kept and the
// next write stores the object alone.
export function storedProfile(text) {
  const value = JSON.parse(text);
  if (!Array.isArray(value)) return value;
  const part = item => { if (typeof item !== "string") return item; try { return JSON.parse(item); } catch { return null; } };
  return Object.assign({}, ...value.map(part).filter(item => item && typeof item === "object" && !Array.isArray(item)));
}

// A proposal never assigns the person a role. Forget only options the installation retired.
function currentProfile(text) {
  const value = storedProfile(text);
  for (const [key, choices] of [["proposed_role", ROLES], ["proposed_department", DEPARTMENTS]]) {
    if (typeof value?.[key] === "string" && !Object.hasOwn(choices, value[key])) value[key] = null;
  }
  return value;
}

export class ProfileStore {
  constructor(db) { this.db = db; }
  async getProfile(userId) {
    const [row] = await this.db.query("SELECT data FROM profiles WHERE user_id=$1", [userId]);
    return row ? validateProfile(currentProfile(row.data)) : null;
  }
  async putProfile(userId, data) {
    const profile = validateProfile(data);
    await this.db.run(`INSERT INTO profiles VALUES ($1, $2, $3)
      ON CONFLICT (user_id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at`, [userId, JSON.stringify(profile), Date.now()]);
    return profile;
  }
  // The merge happens here, under the row's lock, and always writes an object. It was `data::jsonb || $4::jsonb` in
  // SQL: with postgres.js a parameter typed jsonb is JSON-encoded again, so the changes arrived as a JSON *string* and
  // `object || string` stored an array; every read of that profile then failed (503, #1396).
  async patchProfile(userId, changes) {
    const initial = validateProfile(changes);
    return this.db.tx(async tx => {
      // The upsert creates the row or locks the existing one while returning its saved preferences.
      const [row] = await tx.query(`INSERT INTO profiles VALUES ($1, $2, $3)
        ON CONFLICT (user_id) DO UPDATE SET data=profiles.data RETURNING data`, [userId, JSON.stringify(initial), Date.now()]);
      const profile = validateProfile({ ...currentProfile(row.data), ...changes });
      await tx.run("UPDATE profiles SET data=$2, updated_at=$3 WHERE user_id=$1", [userId, JSON.stringify(profile), Date.now()]);
      return profile;
    });
  }
  async deleteProfile(userId) { await this.db.run("DELETE FROM profiles WHERE user_id=$1", [userId]); }
}

export async function handleProfile({ method, body, userId, db, csrfToken, identity }) {
  if (typeof userId !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(userId)) return { status: 401, body: { error: "authentication_required" } };
  if (!["GET", "PUT", "PATCH", "DELETE"].includes(method)) return { status: 405, body: { error: "method_not_allowed" } };
  const store = new ProfileStore(db);
  if (method === "GET") {
    let profile = await store.getProfile(userId);
    if (profile && identity?.is_guest) profile = { ...profile, proposed_role: null, proposed_department: null };
    return { status: 200, body: { profile, csrf_token: csrfToken } };
  }
  if (method === "DELETE") {
    await store.deleteProfile(userId);
    return { status: 200, body: { profile: null } };
  }
  if (method === "PATCH") {
    if (!body || typeof body !== "object" || Array.isArray(body) || !Object.keys(body).length ||
        Object.keys(body).some(key => !["proposed_role", "proposed_department"].includes(key)))
      return { status: 400, body: { error: "invalid_profile" } };
    try { validateProfile(body); }
    catch { return { status: 400, body: { error: "invalid_profile" } }; }
    if (identity?.is_guest) return { status: 400, body: { error: "guest_role_is_automatic" } };
    return { status: 200, body: { profile: await store.patchProfile(userId, body) } };
  }
  let profile;
  try { profile = validateProfile(body); }
  catch { return { status: 400, body: { error: "invalid_profile" } }; }
  if (identity?.is_guest && (profile.proposed_role !== null || profile.proposed_department !== null)) return { status: 400, body: { error: "guest_role_is_automatic" } };
  return { status: 200, body: { profile: await store.putProfile(userId, profile) } };
}
