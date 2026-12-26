// The only adapter for proposed work routes. It runs in front of the two loopback example servers.
import { readFile } from "node:fs/promises";
import { myClients } from "../src/my-clients.mjs";
import { ClientRegistry } from "../src/clients.mjs";
import { writeFrame } from "../src/frame-person.mjs";
import { PUBLIC_ORIGIN } from "../src/oauth-client.mjs";
import { tasksBlock } from "../src/person-menu.es.mjs";
import { workDay } from "../src/work.mjs";
import W from "../public/_frame/v1/es-work.js";
import { IN_MEMORY, SIMULATED, workDemo } from "./work-demo.mjs";
import { demoOrigin } from "./demo.mjs";
import { choicesFile, withChoices } from "./choices/choices.mjs";

export function workPage(company, page) {
  const { data } = page, items = data.catalogue.flatMap(group => group.items);
  data.simulated = [...SIMULATED, ...(company === "agency" ? IN_MEMORY : [])];
  const home = items.some(item => item.id === "home");
  if (company === "agency") {
    data.can = [...new Set([...data.can, "later", "done", "outcome"])];
    if (home) {
      data.sources = [...new Set([...data.sources, "todos", "reception", "agents"])];
      data.can.push("todos");
      const order = ["tasks", "todos", "pieces", "reception", "signals", "problems", "notifications", "agents"];
      data.sources.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    }
    for (const block of data.blocks) block.simulated = ["ads", "crm"].includes(block.id);
    if (home) data.blocks.push({ id: "todos", label: tasksBlock, href: null, simulated: false }, { id: "reception", label: W.home.sources.reception, href: null, simulated: false });
  } else {
    // Their to-dos are those of the portal: it has already said so.
    const tool = items.find(item => item.id === "tool:cortes");
    if (tool) data.blocks.push({ id: tool.id, label: tool.label, href: tool.href, simulated: false });
  }
  return page;
}

// Over the page already written goes the strip of the proposal. It offers every role but the guest's, whose page has no
// strip to come back from.
export const presentWork = (company, matrix, html, own) =>
  withChoices(writeFrame(html, own), { current: own.person.role,
    roles: [...matrix.roles.filter(role => role.id !== "client"), ...(company === "agency" ? [{ id: "sin", label: "" }] : [])] });
export const renderWork = (company, matrix, configure = page => page) => (html, page, module) => {
  const own = configure(workPage(company, page));
  return module ? writeFrame(html, own, module) : presentWork(company, matrix, html, own);
};

const isWork = path => /^\/api\/(work\/v1\/|sections\/(?:plan|paid|studio(?:\/format-approvals)?|notifications)$|reception\/v1\/summary$|agentes\/v2\/notices(?:\/[^/]+\/read)?$)/.test(path)
  || path.startsWith("/pieces/") || path === "/demo/restart";
const isRegistry = path => /^\/api\/admin\/client-registry(?:\/[^/]+)?$/.test(path);

async function restoreClients(server, original, owner) {
  // Use the registry so versions and audit entries stay valid, even across a reset.
  const registry = new ClientRegistry(server.db);
  for (const client of (await registry.list()).clients) {
    const start = original.find(item => item.id === client.id);
    const state = start ? "active" : "archived", name = start?.name ?? client.name;
    if (state !== client.state || name !== client.name) await registry.update(owner, client.id, { version: client.version, state, name }, async () => true);
  }
}

/**
 * The reads of a page arrive together, and each one has to know who asks and what they see. They ask it once. Whoever
 * arrives when that is already being read waits for the next time: what has just been changed always counts.
 */
export function together(read) {
  const turns = new Map();
  return (key) => {
    const turn = turns.get(key) ?? { now: null, next: null };
    turns.set(key, turn);
    return turn.next ??= (async () => {
      await turn.now?.catch(() => {});
      [turn.now, turn.next] = [turn.next, null];
      try { return await read(key); } finally { if (!turn.next && turns.get(key) === turn) turns.delete(key); }
    })();
  };
}

/** Return true when this request was answered here. Everything else goes through the normal demo transport. */
export async function workRoutes({ company, server, base, transport, clients, ids, owner, fixtures, extra, projects, configure = page => page, mode = () => null, restart = () => {} }) {
  const demo = workDemo({ company, clients, ids, fixtures });
  const people = Object.values(ids);
  // A company without Plane keeps its to-dos in the portal, as an installation does: here only their beginning is invented.
  const local = company !== "agency";
  async function seed() {
    if (!local) return;
    await server.db.tx(async tx => {
      for (const table of ["work_later", "work_todo_requests", "work_todos"]) await tx.run("DELETE FROM " + table);
      for (const one of demo.todos()) {
        await tx.run(`INSERT INTO work_todos (id,title,note,due,client_id,created_by,assignee_id,assigned_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [one.id, one.title, one.note, one.due, one.client, one.creator, one.who, one.who && one.creator]);
      }
    });
  }
  await seed();
  // Both the picker and a later write use the same directory as the recipient's own page.
  async function recipientScope(id) {
    if ((await server.permisosStore.person(id))?.member_type !== "team") return null;
    const target = { id, projects: projects?.(id) };
    const scope = await myClients(server.permisosStore, target, Boolean(projects));
    return new Set(scope.clients.map(client => client.id));
  }
  const whose = together(async (cookie) => {
    const response = await fetch(base + "/auth/session", { headers: { cookie } });
    if (!response.ok) return { status: response.status };
    const session = await response.json();
    if (session.user.is_guest !== false) return { status: 403 };
    const page = configure(workPage(company, await server.pageFor(session)));
    return { session, page, visible: (await myClients(server.permisosStore, session.user, session.plane_connected)).clients };
  });
  return async (req, res, url) => {
    const strip = req.method === "GET" && await choicesFile(url.pathname);
    if (strip) return res.writeHead(200, { "content-type": strip.type, "cache-control": "no-cache" }).end(strip.body);
    const path = url.pathname, write = !["HEAD", "GET"].includes(req.method);
    const failure = transport.failure(req), simulate = write && failure && failure !== "ok";
    // The messages of a client are of the example; what is put off of them is not.
    const persistent = local && (/^\/api\/work\/v1\/(?:todos|todo-notices|people|later|done|outcome)(?:\/|$)/.test(path) || (path.startsWith("/api/work/v1/") && path.endsWith("/later")));
    if (persistent && !simulate) return false;
    const registry = write && isRegistry(path);
    if (!isWork(path) && !(registry && simulate) && !extra?.handles(path)) return false;
    const json = (status, body) => res.writeHead(status, { "content-type": "application/json", "cache-control": "private, no-store" }).end(JSON.stringify(body));
    const error = (status, code) => json(status, { error: { code } });
    let body;
    if (write) {
      let size = 0;
      const chunks = [];
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65536) return error(422, "invalid_request");
        chunks.push(chunk);
      }
      try { body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : {}; }
      catch { return error(422, "invalid_request"); }
    }
    // Read again after the body. A tab can outlive its account, a section or a client grant.
    const { status, session, page, visible } = await whose(transport.upstreamCookie(req.headers.cookie));
    if (status) return error(status, status === 401 ? "authentication_required" : "forbidden");
    if (registry && !session.user.can_manage_roles) return error(403, "forbidden");
    if (write && (!session.csrf_token || req.headers["x-csrf-token"] !== session.csrf_token
      || (req.headers.origin && req.headers.origin !== demoOrigin(req)))) return error(403, "forbidden");
    if (path === "/demo/restart") {
      if (req.method !== "POST") return error(405, "method_not_allowed");
      await restoreClients(server, clients, owner);
      demo.restart();
      await seed();
      extra?.restart?.();
      await restart();
      return json(200, {});
    }
    if (simulate) {
      if (failure === "perdido") { res.destroy(); return true; }
      if (failure === "409" && registry) return json(409, { error: { code: "version_conflict" }, version: (body?.version ?? 0) + 1 });
      if (failure === "403") return error(403, "forbidden");
      if (failure !== "409") return error(503, "unavailable");
      if (persistent) {
        // Somebody else changes the day of that to-do first, through the portal and with these same permissions.
        const row = /^\/api\/work\/v1\/todos\/([^/]+)\/(done|assign|edit|delete)$/.exec(path);
        if (!row) return error(409, "changed");
        const edit = async changes => {
          const answer = await fetch(base + "/api/work/v1/todos/" + row[1] + "/edit", { method: "POST", body: JSON.stringify(changes),
            headers: { cookie: transport.upstreamCookie(req.headers.cookie), origin: PUBLIC_ORIGIN, "x-csrf-token": session.csrf_token, "content-type": "application/json" } });
          return [answer.status, await answer.json()];
        };
        const now = () => edit({ revision: Number.MAX_SAFE_INTEGER, due: null }), first = await now(), { item } = first[1];
        if (first[0] !== 409 || item.revision !== body?.revision) return json(...first);
        const due = new Date(Date.parse(item.due ?? workDay(Date.now())) + 86400_000).toISOString().slice(0, 10), competing = await edit({ revision: item.revision, due });
        return json(...(competing[0] === 200 ? await now() : competing));
      }
    }
    if (registry) return error(422, "invalid_request");
    const { data } = page;
    const entries = new Set(data.catalogue.flatMap(group => group.items.flatMap(item => item.reads ?? [item.id])));
    if (extra?.handles(path)) return extra.answer({ path, url, req, res, body, json, error, visible, entries, page, user: session.user });
    const allowed = [...data.sources];
    if (data.blocks.some(block => block.id === "studio")) allowed.push("pieces");
    const context = { allowed, me: session.user.id, visible, projects: projects && new Set(session.user.projects?.map(project => project.id)), approve: data.can.includes("approve"), results: entries.has("results"),
      conflict: simulate && failure === "409" };
    if (path === "/api/work/v1/people" && !write) {
      context.team = new Map(await Promise.all(people.map(async id => [id, await recipientScope(id)])));
    }
    // Never move a task to someone who would have no way to see it, including after a grant was withdrawn.
    const recipient = path.endsWith("/assign") ? body?.person_id : path === "/api/work/v1/todos" || path.endsWith("/edit") ? body?.assignee_id : null;
    if (write && recipient != null) {
      if (!people.includes(recipient)) return error(422, "invalid_request");
      context.recipientClients = await recipientScope(recipient);
      if (!context.recipientClients) return error(403, "recipient_unavailable");
    }
    const state = mode(path);
    if (state === "403") return error(403, "forbidden");
    if (state === "503") return error(503, "unavailable");
    if (state === "401") return error(401, "authentication_required");
    const answer = demo.answer(req.method, url, body, context);
    if (!answer) return error(404, "not_found");
    if (path === "/api/sections/paid" && answer[0] === 200 && extra?.paid) {
      const report = extra.paid(visible, url.searchParams);
      answer[1] = { ...report, ready_to_publish: answer[1].ready_to_publish };
    }
    if (path.startsWith("/pieces/") && answer[0] === 200) {
      // The name comes only from the reviewed fixture, never from a path supplied by a browser.
      const bytes = await readFile(new URL("." + answer[1].src, import.meta.url));
      return res.writeHead(200, { "content-type": "image/webp", "cache-control": "private, no-store" }).end(bytes);
    }
    if (state === "vacio" && !write && answer[0] === 200) {
      for (const [key, value] of Object.entries(answer[1])) {
        if (Array.isArray(value)) answer[1][key] = [];
        else if (Array.isArray(value?.items)) value.items = [];
      }
      if (typeof answer[1].unread === "number") answer[1].unread = 0;
      if (answer[1].unread?.total) answer[1].unread = { total: 0, mentions: 0 };
      if (answer[1].pending_total) answer[1].pending_total = 0;
    }
    return json(...answer);
  };
}
