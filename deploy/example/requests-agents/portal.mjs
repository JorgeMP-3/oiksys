// The server of deploy/example/requests/, inside the portal and with its permissions, in the same shape as the stand-in.
// It needs the packages of the repository. What people do goes by the routes of their screen.
import { startRequests } from "../requests/start.mjs";
import { ANSWERS, AREAS, COMPANY } from "./texts.mjs";

/** Whoever is responsible for each area has a session of their own, as from the screen. */
export async function startPortal({ desk, ...options } = {}) {
  const demo = await startRequests({ company: COMPANY, port: 0, desk, ...options }), base = demo.address, sessions = {};
  async function enter(who) {
    const login = await fetch(`${base}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = login.headers.getSetCookie()[0].split(";")[0];
    const { csrf_token } = await (await fetch(`${base}/auth/session`, { headers: { cookie } })).json();
    return { cookie, origin: base, "x-csrf-token": csrf_token, "content-type": "application/json" };
  }
  /** As a person, by their key in the file of the company. */
  async function request(who, path, body) {
    const headers = await (sessions[who] ??= enter(who)), answer = await fetch(`${base}/api/requests/v1/${path}`, { redirect: "error", headers, ...(body && { method: "POST", body: JSON.stringify(body) }) });
    return { status: answer.status, data: await answer.json() };
  }
  async function ask(area, path, body) {
    const { status, data } = await request(AREAS[area].lead, path, body);
    if (status !== 200) throw new Error(`${path}: ${status} ${data.error?.code}`);
    return data;
  }
  return { address: base, agents: demo.agents, request, threads: async () => (await ask(ANSWERS, "board")).items, person: ({ as = ANSWERS, ...body }) => ask(as, "person", body), close: () => demo.close() };
}
