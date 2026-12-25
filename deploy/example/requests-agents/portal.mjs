// The server of deploy/example/requests/, inside the portal and with its permissions, in the same shape as the stand-in.
// It needs the packages of the repository. It is not changed here: what people do goes by the route of their screen.
import { startRequests } from "../requests/start.mjs";

/** Marta approves and Lucía closes with a session of their own, as from the screen. */
export async function startPortal() {
  const demo = await startRequests({ port: 0 }), base = demo.address, sessions = {};
  async function enter(who) {
    const login = await fetch(`${base}/__entrar?quien=${who}`, { redirect: "manual" }), cookie = login.headers.getSetCookie()[0].split(";")[0];
    const { csrf_token } = await (await fetch(`${base}/auth/session`, { headers: { cookie } })).json();
    return { cookie, origin: base, "x-csrf-token": csrf_token, "content-type": "application/json" };
  }
  async function ask(who, path, body) {
    const headers = await (sessions[who] ??= enter(who)), answer = await fetch(`${base}/api/requests/v1/${path}`, { redirect: "error", headers, ...(body && { method: "POST", body: JSON.stringify(body) }) });
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.json();
  }
  return { address: base, agents: demo.agents, threads: async () => (await ask("paid", "board")).items, person: ({ as = "paid", ...body }) => ask(as, "person", body), close: () => demo.close() };
}
