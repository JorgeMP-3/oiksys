// The gateway handles a pass for the key page itself. Tareas sees neither the request nor its reply.
export async function planeMembership(issue, fetchImpl, target) {
  try {
    const token = await issue(target);
    const response = await fetchImpl("http://gateway-plane-tasks:8080/api/tareas/_key/membership", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "X-Oiksys-Identity": token },
    });
    if (response.status !== 200) { await response.body?.cancel(); return null; }
    const { member } = await response.json();
    return typeof member === "boolean" ? member : null;
  } catch { return null; }
}
