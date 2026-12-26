import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, realpath, rename, stat, writeFile, rm } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { WebsStore, LABEL } from "./webs-store.mjs";
import { WEB_MIME, validPath, readArchive } from "./webs-archive.mjs";
import { staticResponse } from "./serve.mjs";
import { OAuthError } from "./oauth-client.mjs";
import { INSTALLATION } from "./installation.mjs";
import T from "./es.mjs";

// Vista is the installation's own host for previews, framed only by the installation's pages.
export const VISTA_HOST = INSTALLATION.vistaHost;
export const VISTA_CSP = "default-src 'none'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; media-src 'self'; connect-src 'self'; frame-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors " + INSTALLATION.origin;
const fail = (status, code) => { throw new OAuthError(status,code); };
// The body of an error. Some say what to do too, for whoever reads why their publication failed.
export const websError = code => ({code,...(Object.hasOwn(T.webs,code) ? {message:T.webs[code]} : {})});
export function requestHost(req) {
  const count = req.rawHeaders.filter((_,i) => i % 2 === 0 && req.rawHeaders[i].toLowerCase() === "host").length;
  const host = req.headers.host ?? "";
  if (count !== 1 || !/^[a-z0-9.-]+(?::[0-9]{1,5})?$/i.test(host)) return null;
  return host.toLowerCase().replace(/:443$/, "");
}
export class Webs {
  constructor(db, directory, now, person) { this.store = new WebsStore(db,now,person); this.directory = resolve(directory); this.ingesting = false; }
  async ingest(req, slug, params, user) {
    let web;
    let bearer;
    if (user) { await this.store.require("publish",user); web = await this.store.get(slug,user); }
    else {
      if (req.headers.origin !== undefined || req.headers.cookie !== undefined) fail(403,"forbidden");
      const auth = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? "");
      bearer = auth?.[1]; web = await this.store.authorizeToken(slug,bearer);
    }
    if (req.method !== "POST") fail(405,"method_not_allowed");
    const label = params.get("label"), type = params.get("source_type"), ref = params.get("source_ref") ?? "";
    if (!LABEL.test(label ?? "") || !["commit","branch","upload"].includes(type) || ref.length>200 || /[\u0000-\u001f\u007f]/.test(ref)
      || (type !== "upload" && !ref) || (type === "commit" && !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(ref))
      || [...params.keys()].some(k => !["label","source_type","source_ref"].includes(k) || params.getAll(k).length !== 1)) fail(400,"invalid_request");
    if (await this.store.hasVersion(web,label)) fail(409,"version_exists");
    // Bound decompression and materialization memory to one artifact in this BFF.
    if (this.ingesting) fail(429,"ingest_busy"); this.ingesting = true;
    // Hidden staging (it starts with a dot: neither LABEL nor validPath serve it) in the same volume as the
    // destination.
    const staging = join(this.directory,web.slug,".staging-"+randomUUID()), destination = join(this.directory,web.slug,label);
    try {
      const archive = await readArchive(req);
      await mkdir(staging,{recursive:true,mode:0o700});
      for (const [name, bytes] of archive.files) {
        const target = join(staging,name);
        await mkdir(resolve(target,".."),{recursive:true,mode:0o700});
        await writeFile(target,bytes,{flag:"wx",mode:0o444});
      }
      // Two instances share the volume: the lock of (web, label) orders folder and row.
      const version = await this.store.db.tx(async tx => {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext('webs:'||$1||':'||$2))",[web.id,label]);
        if (user) { await this.store.require("publish",user,tx); await this.store.get(slug,user,tx); }
        else await this.store.authorizeToken(slug,bearer,tx);
        if (await this.store.hasVersion(web,label,tx)) fail(409,"version_exists");
        // With the lock and no row, a folder with that name is what is left of an attempt that failed.
        await rm(destination,{recursive:true,force:true});
        await rename(staging,destination);
        try { return await this.store.addVersion(web,label,{type,ref},archive,tx); }
        catch (error) { await rm(destination,{recursive:true,force:true}); throw error; }
      });
      return {version};
    } finally {
      this.ingesting = false;
      await rm(staging,{recursive:true,force:true}).catch(() => {});
    }
  }
  async api(req,path,url,user,body) {
    if (user.is_guest) fail(403,"forbidden");
    const capabilities = await this.store.capabilities(user), parts = path.split("/").slice(3);
    if (!parts.length) {
      if (req.method === "GET") { await this.store.require("read",user); return {status:200,body:{webs:await this.store.list(user),capabilities}}; }
      if (req.method === "POST") return {status:201,body:await this.store.create(body,user)};
      fail(405,"method_not_allowed");
    }
    if (parts[0] === "admin" && parts.length === 1) {
      if(req.method === "GET") return {status:200,body:await this.store.administration(user)};
      if(req.method === "PUT") return {status:200,body:await this.store.configure(body,user)};
      fail(405,"method_not_allowed");
    }
    const web = await this.store.get(parts[0],user);
    if (parts.length === 1 && req.method === "GET") return {status:200,body:{web,versions:await this.store.versions(web),capabilities}};
    if (parts.length === 2 && parts[1] === "publish-token") {
      if (req.method === "POST") return {status:200,body:await this.store.rotate(web,user,body)};
      if (req.method === "DELETE") return {status:200,body:await this.store.revoke(web,user)};
      fail(405,"method_not_allowed");
    }
    if (parts.length === 2 && parts[1] === "versions" && req.method === "GET") return {status:200,body:{versions:await this.store.versions(web),capabilities}};
    if (parts[1] === "versions" && parts[2] && LABEL.test(parts[2])) {
      if (parts.length === 3 && req.method === "GET") {
        const version = await this.store.version(web,parts[2]); return {status:200,body:{web,version,decisions:await this.store.decisions(version),capabilities}};
      }
      if (parts.length === 4 && parts[3] === "decisions") {
        if (req.method !== "POST") fail(405,"method_not_allowed");
        return {status:200,body:await this.store.decide(web,parts[2],body,user)};
      }
    }
    fail(404,"not_found");
  }
  async serve(req,res) {
    res.setHeader("Content-Security-Policy",VISTA_CSP);
    res.setHeader("X-Content-Type-Options","nosniff");
    res.setHeader("Referrer-Policy","no-referrer");
    res.setHeader("Cache-Control","no-store");
    res.setHeader("X-Robots-Tag","noindex, nofollow");
    const missing = () => res.writeHead(404).end();
    try {
      if (!["GET","HEAD"].includes(req.method) || !req.url.startsWith("/") || req.url.startsWith("//") || req.url.length>8192) return missing();
      // Validate the raw path before URL dot-segment normalization can erase traversal.
      const raw = req.url.split("?")[0], path = decodeURIComponent(raw), parts = path.slice(1).split("/");
      const slug = parts.shift(), label = parts.shift();
      if (!LABEL.test(slug ?? "") || !LABEL.test(label ?? "") || ["api","auth","shell","aplicaciones","healthz"].includes(slug)) return missing();
      const requested = parts.join("/");
      const candidates = !requested ? ["index.html"] : requested.endsWith("/")
        ? [requested+"index.html",requested.slice(0,-1)+".html"]
        : extname(requested) ? [requested] : [requested,requested+".html",requested+"/index.html"];
      if (candidates.some(name=>!validPath(name))) return missing();
      const web = await this.store.get(slug); await this.store.version(web,label);
      // The volume itself may be reached through a link (/tmp on a Mac); nothing below it may.
      const root = join(await realpath(this.directory),slug,label);
      let name, canonical;
      for (const candidate of candidates) {
        const target=join(root,candidate);
        try {
          const actual=await realpath(target);
          if (actual!==target || !actual.startsWith(root+sep)) return missing();
          if ((await stat(actual)).isFile()) {name=candidate;canonical=actual;break;}
        } catch { /* Astro emits either page.html or page/index.html. */ }
      }
      if (!canonical) return missing();
      const mime = WEB_MIME[extname(name).toLowerCase()]; if (!mime) return missing();
      const bytes = await readFile(canonical);
      if (extname(name).toLowerCase() === ".html") {
        const hashes = [...bytes.toString("utf8").matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)]
          .filter(match => match[1].trim()).map(match => "'sha256-"+createHash("sha256").update(match[1]).digest("base64")+"'");
        res.setHeader("Content-Security-Policy",VISTA_CSP.replace("script-src 'self'",["script-src 'self'",...new Set(hashes)].join(" ")));
      }
      return staticResponse(req,res,bytes,mime,{cache:"public, max-age=31536000, immutable",etag:`"${createHash("sha256").update(bytes).digest("hex")}"`});
    } catch { if (!res.headersSent) return missing(); res.end(); }
  }
}
