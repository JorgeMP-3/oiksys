// The server of deploy/example/requests/, inside the portal and with its permissions, in the same shape as the stand-in.
// It needs the packages of the repository. It is not changed here: what people do goes by the route of their screen.
import { startRequests } from "../requests/start.mjs";

/** The server with the permissions of OikSys. Marta approves with a session of her own, as from the screen. */
export async function startPortal() {
  const demo = await startRequests({ port: 0 }), base = demo.address;
  const login = await fetch(`${base}/__entrar?quien=paid`, { redirect: "manual" }), cookie = login.headers.getSetCookie()[0].split(";")[0];
  const session = await (await fetch(`${base}/auth/session`, { headers: { cookie } })).json();
  const ask = async (path, body) => {
    const answer = await fetch(`${base}/api/requests/v1/${path}`, { redirect: "error", headers: { cookie, origin: base, "x-csrf-token": session.csrf_token, "content-type": "application/json" }, ...(body && { method: "POST", body: JSON.stringify(body) }) });
    if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
    return answer.json();
  };
  return { address: base, agents: demo.agents, threads: async () => (await ask("board")).items, person: body => ask("person", body), close: () => demo.close() };
}
