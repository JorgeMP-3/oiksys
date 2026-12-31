// The first note and the people who may see the client. The contact and notes themselves
// belong to the same editors and saved halves as on the ordinary page.
import { AGENTS, agentsView } from "./agents-model.js";
import { clean } from "./typed.js";

const SCHEMA = "oiksys.client-sharing.v1";
const at = (client) => `/api/bff/v1/clients/${encodeURIComponent(client)}/sharing`;

export function firstTitle(text) {
  const line = clean(text).split(/[\n\r\u2028\u2029]/u)[0].replaceAll("\t", " ").trimEnd();
  return line.length <= 60 ? line : line.slice(0, 61).replace(/\S+$/u, "").trimEnd();
}

const validPreview = row => typeof row.in_plane_project === "boolean" && Array.isArray(row.opens) && row.opens.every(app =>
  typeof app?.id === "string" && typeof app.label === "string" && Array.isArray(app.actions) && app.actions.length > 0 &&
  app.actions.every(action => typeof action?.id === "string" && (action.label === null || typeof action.label === "string")));

export function sharingOf(body, client) {
  if (body?.schema_version !== SCHEMA || body.client?.id !== client.id || body.client.name !== client.name ||
      !Number.isSafeInteger(body.version) || !Array.isArray(body.people) || !body.people.every(one =>
        typeof one?.id === "string" && typeof one.display_name === "string" && (one.role === null || typeof one.role === "string") &&
        [one.editable, one.sees, one.all, one.inherited].every(value => typeof value === "boolean") && (!one.all || one.sees && !one.editable) && validPreview(one))) return null;
  return { version: body.version, made: body.created_by_me_at, people: [...body.people].sort((a, b) => Number(b.all) - Number(a.all) || a.display_name.localeCompare(b.display_name, "es") || a.id.localeCompare(b.id)) };
}

/** A read, a pending write and its undo belong to the page whose name was in front at the time. */
export function createFirst({ read, send, session, manages, draw, now = Date.now }) {
  let front = null;
  async function readers(state) {
    const turn = state.turn;
    const body = await read(at(state.client.id)).catch(() => null);
    if (state !== front || turn !== state.turn) return;
    state.sharing = sharingOf(body, state.client);
    draw();
  }
  async function request(state) {
    const turn = ++state.turn;
    if (manages && !state.busy) readers(state);
    const own = await session().catch(() => null);
    if (state !== front || turn !== state.turn) return;
    const answer = own?.capabilities?.agents === true
      ? await read(AGENTS).then(body => ({ status: 200, body }), error => ({ status: error?.status })) : null;
    if (state !== front || turn !== state.turn) return;
    const agents = agentsView(answer);
    state.agent = agents.kind === "ready" ? { connects: agents.may, has: agents.may && agents.connected.some(one => one.areas.mcp === "write" && one.areas.context === "write") } : {};
    draw();
  }
  function seen(client) {
    if (!client) { front = null; return; }
    if (client.id === front?.client.id && client.name === front.client.name) return front;
    const state = front = { client, agent: null, sharing: null, busy: null, notice: null, readyAt: 0, turn: 0 };
    request(state);
    return state;
  }
  async function change(state, person, inherit = false) {
    const sharing = state?.sharing;
    if (state !== front || !sharing?.people.includes(person) || !person.editable || person.all || state.busy || state.readyAt > now()) return;
    const { client } = state, give = !person.sees;
    state.busy = person.id;
    state.notice = null;
    draw();
    const response = await send(at(client.id), { version: sharing.version, user_id: person.id, display_name: person.display_name,
      client_name: client.name, role: person.role, give, inherit }, "PUT").catch(() => null);
    if (front !== state) return;
    if (response?.status === 200 && response.body?.schema_version === SCHEMA && Number.isSafeInteger(response.body.version)) {
      const after = { ...person, sees: give, inherited: inherit };
      state.sharing = { ...sharing, version: response.body.version, people: sharing.people.map(row => row === person ? after : row) };
      state.notice = { person, give, undo: () => change(state, after, person.inherited) };
    } else {
      state.sharing = null;
      state.notice = { issue: response?.status === 409 ? "changed" : "unknown" };
      await readers(state);
    }
    state.busy = null;
    state.readyAt = now() + 500;
    const { notice } = state;
    setTimeout(() => { if (state === front && state.notice === notice) { state.notice = null; draw(); } }, 6_000)?.unref?.();
    draw();
  }
  function refresh() {
    if (!front || front.busy) return;
    front.sharing = null;
    front.notice = null;
    request(front);
    draw();
  }
  return { seen, change, refresh, current: () => front };
}
