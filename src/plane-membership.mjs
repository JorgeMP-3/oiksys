// The gateway handles a pass for the key page itself. Tareas sees neither the request nor its reply. `member` is null when nobody knows, and `why` says it
// when it is not about the other person: `no_key`, the key of whoever looks, or `try_later`, their minute in Plane is for their own work (only with `recent`).
export async function planeMembership(issue, fetchImpl, target) {
  try {
    const token = await issue(target);
    const response = await fetchImpl("http://gateway-plane-tasks:8080/api/tareas/_key/membership", {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(10000), headers: { "X-Oiksys-Identity": token },
    });
    const { member, error } = await response.json();
    if (response.status === 200) return { member: typeof member === "boolean" ? member : null };
    return { member: null, ...(["no_key", "try_later"].includes(error?.code) ? { why: error.code } : {}) };
  } catch { return { member: null }; }
}
