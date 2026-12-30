// GitHub, connected from Administración (oiksys-handed-in.v1, «Connecting GitHub»). An owner creates in GitHub an
// application of their organisation that only reads, and installs it. GitHub sends the browser back with a code that is worth
// the key of that application: here it only goes by, to the collector, and it stays in no answer, no log and no address.
import { randomBytes } from "node:crypto";

const ROUTE = /^\/api\/admin\/handed-in\/connection(?:\/(begin|finish|disconnect))?$/, METHODS = { state: "GET", begin: "POST", finish: "POST", disconnect: "POST" };
const RETURN = /^\/auth\/github\/(created|installed)$/;
export const connectionRoute = (path) => ROUTE.test(path);
export const connectionReturn = (path) => RETURN.test(path);
/** The page of Administración where it is connected. `said`: how the last step went, for the page to say it once. */
export const PAGE = "/equipo/", pageAt = (said) => `${PAGE}?${new URLSearchParams({ ver: "ajustes", abre: "github", github: said })}`;
const ORGANISATION = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/, NONCE = /^[A-Za-z0-9_-]{43}$/, CODE = /^[A-Za-z0-9_-]{8,200}$/;
const HOUR = 3600_000;
export const SETTING = "herramientas.github";
const fail = (status, error, more = {}) => ({ status, body: { error, ...more } });
// What the collector answers of what somebody did, to be said as it is. Anything else is a fault of ours.
const SAID = new Set(["code_refused", "other_organisation", "other_permissions", "nothing_pending", "not_installed", "refused", "not_connected", "another_organisation", "unreachable", "strange_answer"]);
const wordOf = (error) => (SAID.has(error?.message) ? error.message : "down");

export class ToolConnection {
  /**
   * @param {object} o
   *   collector: { connection, connect, finish, disconnect, pages }: what has the key. `pages`: where the pages of GitHub are
   *   index: () => what the collector left (src/handed-in.mjs) · flows: the SessionStore, where a state counts once
   */
  constructor({ db, collector, index, flows, origin, now = Date.now }) { Object.assign(this, { db, collector, index, flows, origin, now, turn: Promise.resolve(), doing: 0 }); }

  /** Where the page of an owner sends its form, for the policy of that page: the pages of GitHub, or nowhere else. */
  get formOrigin() { return /^https?:/.test(this.collector.pages) ? new URL(this.collector.pages).origin : null; }
  #apps(organisation) { return `${this.collector.pages}/organizations/${organisation}/settings/apps`; }
  #install(app) { return `${this.collector.pages}/apps/${app}/installations/new`; }

  async read(person) {
    const [own, index] = await Promise.all([this.collector.connection(), this.index()]);
    // What was left halfway in the record is finished by whoever looks. While something is being done, it is not halfway.
    if (!this.doing) await this.#settle(own).catch(() => {});
    const { by, organisation, app, all, pending, left } = own;
    // What was read of another organisation says nothing of this one.
    const same = organisation !== null && (index.organisation === undefined || index.organisation?.toLowerCase() === organisation.toLowerCase());
    return { schema_version: "oiksys-handed-in.v1", by, organisation, all: all ?? null, looked: same ? index.looked : null, state: same ? index.state : organisation ? "never" : "not_connected",
      pending: pending ? { organisation: pending.organisation } : null, left: left ? { organisation: left.organisation } : null, can_connect: person.is_owner === true,
      // Only who can do something there is told where.
      ...(person.is_owner === true ? { manage: by === "app" ? `${this.#apps(organisation)}/${app}` : left ? `${this.#apps(left.organisation)}/${left.app}` : null, install: pending ? this.#install(pending.app) : null } : {}) };
  }

  // Who asks is read again, and what is done stays in the record. The lock is that of the settings, whose record it is.
  async #owner(authorized, run = async () => true) {
    return this.db.tx(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('bff.ajustes'))");
      return (await authorized(tx))?.is_owner === true ? run(tx) : false;
    });
  }

  // The record. Who asks is written before the collector is told, and that it was done when it is known: by its answer or, if
  // that was lost, because what GitHub is connected with is what was asked for. So nothing is done without a name.
  async #close(request, action) {
    await this.db.tx(async (tx) => {
      if (!await tx.run("INSERT INTO tool_connection_audit (action, at, request_id) VALUES ($1, $2, $3) ON CONFLICT (request_id) DO NOTHING", [action, this.now(), request.id]) || action !== "done") return;
      await tx.run("INSERT INTO settings_audit (actor_id, key, previous_value, new_value, changed_at) VALUES ($1, $2, $3, $4, $5)",
        [request.actor_id, SETTING, JSON.stringify(request.previous), JSON.stringify(request.action === "connect" ? request.organisation : null), Number(request.at)]);
    });
  }
  // Only the last one that was not refused: what somebody else did afterwards is not the work of whoever asked before.
  async #settle(own) {
    const [last] = await this.db.query(`SELECT r.id, r.actor_id, r.action, r.organisation, r.app, r.previous, r.at::text AS at, o.id IS NOT NULL AS closed
      FROM tool_connection_audit r LEFT JOIN tool_connection_audit o ON o.request_id = r.id WHERE r.request_id IS NULL AND o.action IS DISTINCT FROM 'refused' ORDER BY r.id DESC LIMIT 1`);
    if (!last || last.closed || (last.action === "connect" ? own.by !== "app" || own.app !== last.app : own.left?.app !== last.app)) return false;
    await this.#close(last, "done");
    return true;
  }
  /** One at a time. `wanted(own)`: what is asked for, or the word that says why not, from what there is now. */
  #act(person, authorized, wanted, run) {
    const act = async () => {
      this.doing++;
      try {
        const own = await this.collector.connection();
        await this.#settle(own);
        const one = wanted(own);
        if (typeof one === "string") return fail(409, one);
        const asked = { ...one, actor_id: person.id, previous: own.organisation, at: this.now() };
        const id = await this.#owner(authorized, async (tx) => (await tx.query("INSERT INTO tool_connection_audit (actor_id, action, organisation, app, previous, at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
          [asked.actor_id, asked.action, asked.organisation, asked.app, asked.previous, asked.at]))[0].id);
        if (id === false) return fail(403, "forbidden");
        try { await run(); }
        catch (error) {
          if (SAID.has(error.message)) { await this.#close({ ...asked, id }, "refused").catch(() => {}); return fail(409, error.message); }
          // Nobody knows whether it was done. What there is now says it.
          if (!await this.#settle(await this.collector.connection())) throw error;
          return null;
        }
        // It is done. If this cannot be written now, whoever looks next finishes it.
        await this.#close({ ...asked, id }, "done").catch(() => {});
        return null;
      } catch { return fail(503, "collector_down"); }
      finally { this.doing--; }
    };
    const next = this.turn.then(act);
    this.turn = next;
    return next;
  }

  /**
   * What the page sends to GitHub, with everything filled in: only reading the contents, without calls, and only for that
   * organisation. `state` counts once, for an hour, for this session and this organisation, and only its hash is kept.
   */
  async begin(session, body, authorized) {
    const organisation = body?.organisation;
    if (!body || Object.keys(body).join() !== "organisation" || typeof organisation !== "string" || !ORGANISATION.test(organisation) || organisation.includes("--")) return fail(400, "invalid_organisation");
    if (!await this.#owner(authorized)) return fail(403, "forbidden");
    const nonce = randomBytes(32).toString("base64url");
    await this.flows.newFlow(this.#flow(nonce, session, organisation), this.now() + HOUR);
    const manifest = {
      // GitHub takes a name once in the whole of it, and up to 34 letters: with these four, trying again does not clash.
      name: `OikSys ${organisation.slice(0, 20)} ${randomBytes(2).toString("hex")}`,
      url: this.origin, redirect_url: this.origin + "/auth/github/created", setup_url: this.origin + "/auth/github/installed", public: false,
      // The guide asks for an address if there is this part. It is switched off, and it is not one of the company.
      hook_attributes: { url: "https://example.com/", active: false }, default_events: [], default_permissions: { contents: "read", metadata: "read" },
    };
    return { status: 200, body: { action: `${this.#apps(organisation)}/new?${new URLSearchParams({ state: `${nonce}.${organisation}` })}`, manifest: JSON.stringify(manifest) } };
  }
  #flow(nonce, session, organisation) { return ["github", nonce, session.id, organisation].join(" "); }

  /**
   * The return of «Create GitHub App». Nothing of the address is believed until the state says that this same session asked for
   * that organisation. Then the collector exchanges the code at once, and asks GitHub whose the application is.
   * @returns {Promise<string>} where the browser goes: to install it, or back to the page with what went wrong
   */
  async created(session, search, authorized) {
    const [nonce, organisation, extra] = (search.get("state") ?? "").split("."), code = search.get("code") ?? "";
    if (extra !== undefined || !NONCE.test(nonce) || !ORGANISATION.test(organisation ?? "") || !await this.flows.consumeFlow(this.#flow(nonce, session, organisation))) return pageAt("expired");
    if (!CODE.test(code) || [...search.keys()].length !== 2) return pageAt("code_refused");
    if (!await this.#owner(authorized)) return pageAt("forbidden");
    try { return this.#install((await this.collector.connect({ organisation, code })).pending.app); }
    catch (error) { return pageAt(wordOf(error)); }
  }

  /** The application is installed, or not: GitHub says it, and not the address that came back. */
  async finish(person, authorized) {
    return await this.#act(person, authorized, ({ pending }) => (pending ? { action: "connect", organisation: pending.organisation, app: pending.app } : "nothing_pending"), () => this.collector.finish())
      ?? this.#now(person);
  }
  async disconnect(person, body, authorized) {
    if (!body || Object.keys(body).join() !== "organisation" || typeof body.organisation !== "string") return fail(400, "invalid_organisation");
    const { organisation } = body, wanted = (own) => (own.by !== "app" ? "not_connected" : own.organisation.toLowerCase() !== organisation.toLowerCase() ? "another_organisation" : { action: "disconnect", organisation: own.organisation, app: own.app });
    return await this.#act(person, authorized, wanted, () => this.collector.disconnect({ organisation })) ?? this.#now(person);
  }
  async #now(person) { try { return { status: 200, body: await this.read(person) }; } catch { return fail(503, "collector_down"); } }
}

/** The addresses of Administración, once the session and, in a write, Origin and CSRF have been checked. */
export async function handleConnection(connection, session, person, { path, method, body, authorized }) {
  const operation = ROUTE.exec(path)[1] ?? "state";
  if (person.is_guest !== false || !person.can_manage_roles) return fail(403, "forbidden");
  if (!connection) return fail(404, "not_found");
  if (method !== METHODS[operation]) return fail(405, "method_not_allowed");
  if (operation === "state") { try { return { status: 200, body: await connection.read(person) }; } catch { return fail(503, "collector_down"); } }
  if (person.is_owner !== true) return fail(403, "forbidden");
  if (operation === "begin") return connection.begin(session, await body(), authorized);
  if (operation === "disconnect") return connection.disconnect(person, await body(), authorized);
  return connection.finish(person, authorized);
}
