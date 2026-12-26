import { randomUUID } from "node:crypto";
import { equalSecret, randomToken, tokenHash } from "./session-store.mjs";
import { UUID } from "./roles.mjs";
import { OAuthError } from "./oauth-client.mjs";
import { MATRIX } from "./installation-roles.mjs";
import { INSTALLATION } from "./installation.mjs";

export const LABEL = /^[a-z0-9][a-z0-9-]{0,79}$/;
const RESERVED = new Set(["api", "auth", "shell", "aplicaciones", "healthz", "admin"]);
const fail = (status, code) => { throw new OAuthError(status, code); };
const ACTIONS = ["read","create","publish","decide"];
const DEFAULT_PERMISSIONS = {read:{all_internal:true,roles:[],user_ids:[]},...Object.fromEntries(["create","publish","decide"].map(action=>[action,{all_internal:false,roles:["workspace_admin"],user_ids:[]}]))};
const webValue = row => row && ({ id:row.id, slug:row.slug, name:row.name, project_id:row.project_id,
  source:JSON.parse(row.source), created_by:row.created_by, created_at:row.created_at, updated_at:row.updated_at });
export const versionValue = row => row && ({ id:row.id, web_id:row.web_id, label:row.label, source:JSON.parse(row.source),
  created_at:row.created_at, state:row.state, size_bytes:row.size_bytes, sha256:row.sha256,
  preview_url:`${INSTALLATION.vista}/${row.slug}/${row.label}/` });
function object(body, keys) {
  if (!body || Array.isArray(body) || typeof body !== "object" || Object.keys(body).some(key => !keys.includes(key))) fail(400,"invalid_request");
}
export class WebsStore {
  // person(id, q): who somebody is now, for what arrives without their session. null: they may not come in.
  constructor(db, now = Date.now, person = async () => null) { this.db = db; this.now = () => new Date(now()).toISOString(); this.person = person; }
  async settings(q = this.db) {
    const [row] = await q.query("SELECT * FROM webs_settings WHERE id=1");
    return {revision:row.revision,permissions:JSON.parse(row.permissions),storage_warning_bytes:row.storage_warning_bytes};
  }
  async storage() {
    const [{bytes:used_bytes}] = await this.db.query("SELECT COALESCE(SUM(size_bytes),0)::bigint AS bytes FROM webs_versions");
    const warning_bytes = (await this.settings()).storage_warning_bytes;
    return {used_bytes,warning_bytes,warning:used_bytes>warning_bytes,retention:"keep_all"};
  }
  allowedBy(settings,action,user) {
    if (user.is_guest) return false;
    if (user.is_owner) return true;
    const rule = settings.permissions[action];
    return rule.all_internal || rule.user_ids.includes(user.id) || rule.roles.includes(user.role)
      || (user.plane_role === 20 && rule.roles.includes("workspace_admin"));
  }
  async allowed(action,user,q = this.db) { return this.allowedBy(await this.settings(q),action,user); }
  async require(action,user,q = this.db) { if (!await this.allowed(action,user,q)) fail(403,"forbidden"); }
  async capabilities(user) {
    const settings = await this.settings(), allowed = action => this.allowedBy(settings,action,user);
    return {can_read:allowed("read"),can_add:allowed("create"),can_publish:allowed("publish"),can_decide:allowed("decide"),can_admin:!user.is_guest && Boolean(user.is_owner),can_upload:allowed("publish")};
  }
  visibleBy(settings, web, user) { return this.allowedBy(settings,"read",user) && (user.is_owner || !web.project_id || user.projects?.some(p => p.id === web.project_id)); }
  async audit(q,user,action,webId,before,after,comment="") {
    await q.run("INSERT INTO webs_admin_audit(actor_id,created_at,action,web_id,before_value,after_value,comment) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [user.id,this.now(),action,webId,before == null ? null : JSON.stringify(before),after == null ? null : JSON.stringify(after),comment]);
  }
  async administration(user) {
    if (!user.is_owner || user.is_guest) fail(403,"forbidden");
    const audit = await this.db.query("SELECT * FROM webs_admin_audit ORDER BY id DESC");
    return {...await this.settings(),storage:await this.storage(),audit:audit.map(row=>({...row,before_value:row.before_value === null ? null : JSON.parse(row.before_value),after_value:row.after_value === null ? null : JSON.parse(row.after_value)}))};
  }
  async configure(body,user) {
    await this.administration(user); object(body,["permissions","expected_revision","comment","storage_warning_bytes"]);
    object(body.permissions,ACTIONS);
    if (Object.keys(body.permissions).length !== ACTIONS.length || !Number.isSafeInteger(body.expected_revision)
      || !Number.isSafeInteger(body.storage_warning_bytes) || body.storage_warning_bytes<1
      || typeof body.comment !== "string" || !body.comment.trim() || body.comment.length>1000) fail(400,"invalid_request");
    for (const rule of Object.values(body.permissions)) {
      object(rule,["all_internal","roles","user_ids"]);
      if (typeof rule.all_internal !== "boolean" || !Array.isArray(rule.roles) || rule.roles.length>20
        || rule.roles.some(role=>role !== "workspace_admin" && !MATRIX.roles.some(entry => entry.id === role))
        || !Array.isArray(rule.user_ids) || rule.user_ids.length>1000 || rule.user_ids.some(id=>typeof id!=="string" || !UUID.test(id))) fail(400,"invalid_request");
    }
    await this.db.tx(async tx => {
      const [row] = await tx.query("SELECT * FROM webs_settings WHERE id=1 FOR UPDATE");
      const old = {revision:row.revision,permissions:JSON.parse(row.permissions),storage_warning_bytes:row.storage_warning_bytes};
      if(old.revision!==body.expected_revision) fail(409,"settings_conflict");
      await tx.run("UPDATE webs_settings SET revision=revision+1,permissions=$1,storage_warning_bytes=$2 WHERE id=1",[JSON.stringify(body.permissions),body.storage_warning_bytes]);
      // Removing publishing rights also invalidates credentials previously issued under that policy.
      if(JSON.stringify(old.permissions.publish)!==JSON.stringify(body.permissions.publish)) await tx.run("UPDATE webs SET publish_token_hash=''");
      await this.audit(tx,user,"settings_changed",null,old,{permissions:body.permissions,storage_warning_bytes:body.storage_warning_bytes},body.comment.trim());
    });
    return this.administration(user);
  }
  async list(user) {
    const settings = await this.settings();
    return (await this.db.query("SELECT * FROM webs ORDER BY created_at DESC,seq DESC")).filter(web => this.visibleBy(settings,web,user)).map(webValue);
  }
  async get(slug, user, q = this.db) {
    const [web] = await q.query("SELECT * FROM webs WHERE slug=$1",[slug]);
    if (!web || (user && !this.visibleBy(await this.settings(q),web,user))) fail(404,"not_found");
    return webValue(web);
  }
  async create(body, user) {
    await this.require("create",user); object(body,["slug","name","project_id","source"]);
    object(body.source,["type","repository"]);
    if (typeof body.slug !== "string" || body.slug.length > 63 || !LABEL.test(body.slug) || RESERVED.has(body.slug)
      || typeof body.name !== "string" || !body.name.trim() || body.name.length > 120
      || (body.project_id != null && (typeof body.project_id!=="string" || !UUID.test(body.project_id))) || !["github","upload"].includes(body.source.type)
      || (body.source.type === "github" ? typeof body.source.repository!=="string" || !/^https:\/\/github\.com\/[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/.test(body.source.repository ?? "") : body.source.repository !== undefined)) fail(400,"invalid_request");
    const token = await this.allowed("publish",user) ? randomToken() : null, date = this.now(), id = randomUUID();
    await this.db.tx(async tx => {
      // ON CONFLICT: two instances creating the same slug do not fail with 503, one gets 409.
      if(!await tx.run("INSERT INTO webs VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (slug) DO NOTHING",
        [id,body.slug,body.name.trim(),body.project_id ?? null,JSON.stringify(body.source),user.id,date,date,token ? tokenHash(token) : ""])) fail(409,"slug_exists");
      await this.audit(tx,user,"web_created",id,null,{slug:body.slug});
    });
    return {web:await this.get(body.slug),...(token ? {publish_token:token} : {})};
  }
  async rotate(web, user, body) {
    await this.require("publish",user); object(body,[]); const token = randomToken();
    await this.db.tx(async tx => {
      await tx.run("UPDATE webs SET publish_token_hash=$1,updated_at=$2 WHERE id=$3",[tokenHash(token),this.now(),web.id]);
      await this.audit(tx,user,"publish_token_rotated",web.id,null,null);
    });
    return {publish_token:token};
  }
  async revoke(web,user) {
    await this.require("publish",user);
    await this.db.tx(async tx => {
      await tx.run("UPDATE webs SET publish_token_hash='',updated_at=$1 WHERE id=$2",[this.now(),web.id]);
      await this.audit(tx,user,"publish_token_revoked",web.id,null,null);
    });
    return {revoked:true};
  }
  // A token does what whoever made it may do now. The audit says who that is: it is written together with the token
  // and the database does not let it change.
  async authorizeToken(slug, token, q = this.db) {
    const [row] = await q.query(`SELECT w.*, COALESCE((SELECT a.actor_id FROM webs_admin_audit a WHERE a.web_id=w.id
      AND a.action='publish_token_rotated' ORDER BY a.id DESC LIMIT 1),w.created_by) AS token_by FROM webs w WHERE w.slug=$1`,[slug]);
    if (typeof token !== "string" || !equalSecret(row?.publish_token_hash ?? "0".repeat(64),tokenHash(token))) fail(401,"authentication_required");
    const user = await this.person(row.token_by,q), settings = await this.settings(q);
    const may = person => this.allowedBy(settings,"publish",person) && this.visibleBy(settings,row,person);
    if (user && may(user)) return webValue(row);
    // No is the answer until Plane speaks, but whoever has the right token can be told what is missing. Nobody else gets here.
    const waits = user?.plane_unknown === true && may({...user,plane_role:20,projects:[{id:row.project_id}]});
    fail(401,waits ? "token_waits_for_plane" : "token_without_permission");
  }
  async versions(web) { return (await this.db.query("SELECT v.*,w.slug FROM webs_versions v JOIN webs w ON w.id=v.web_id WHERE web_id=$1 ORDER BY v.created_at DESC,v.seq DESC",[web.id])).map(versionValue); }
  async version(web, label, q = this.db) {
    const [row] = await q.query("SELECT v.*,w.slug FROM webs_versions v JOIN webs w ON w.id=v.web_id WHERE web_id=$1 AND label=$2",[web.id,label]);
    if (!row) fail(404,"not_found"); return versionValue(row);
  }
  async hasVersion(web, label, q = this.db) { return (await q.query("SELECT 1 FROM webs_versions WHERE web_id=$1 AND label=$2",[web.id,label])).length === 1; }
  async decisions(version) { return this.db.query("SELECT * FROM webs_decisions WHERE version_id=$1 ORDER BY id",[version.id]); }
  // Called inside the transaction of Webs.ingest, which already has the lock of (web, label).
  async addVersion(web, label, source, archive, q = this.db) {
    const date = this.now();
    if (!await q.run("INSERT INTO webs_versions VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (web_id,label) DO NOTHING",
      [randomUUID(),web.id,label,JSON.stringify(source),date,"propuesta",archive.size,archive.sha256])) fail(409,"version_exists");
    await q.run("UPDATE webs SET updated_at=$1 WHERE id=$2",[date,web.id]);
    return this.version(web,label,q);
  }
  async decide(web, label, body, user) {
    await this.require("decide",user); object(body,["state","comment","expected_state"]);
    if (!["aprobada","descartada"].includes(body.state) || !["propuesta","aprobada","descartada"].includes(body.expected_state)
      || typeof body.comment !== "string" || !body.comment.trim() || body.comment.length > 1000) fail(400,"invalid_request");
    return this.db.tx(async tx => {
      const [locked] = await tx.query("SELECT state FROM webs_versions WHERE web_id=$1 AND label=$2 FOR UPDATE",[web.id,label]);
      if (!locked) fail(404,"not_found");
      const version = await this.version(web,label,tx);
      if (version.state !== body.expected_state || version.state === body.state) fail(409,"state_conflict");
      const [row] = await tx.query("INSERT INTO webs_decisions(actor_id,created_at,version_id,from_state,to_state,comment) VALUES($1,$2,$3,$4,$5,$6) RETURNING *",
        [user.id,this.now(),version.id,version.state,body.state,body.comment.trim()]);
      await tx.run("UPDATE webs_versions SET state=$1 WHERE id=$2",[body.state,version.id]);
      return {version:await this.version(web,label,tx),decision:row};
    });
  }
}
