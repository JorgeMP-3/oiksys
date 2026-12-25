// The door for new people inside IAM: it never follows redirects or gives the credential to another origin.
export class IamGateError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export class IamGate {
  constructor({ token, origin, fetchImpl = fetch }) {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("Invalid token of the IAM gate");
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password || !["http:", "https:"].includes(url.protocol))
      throw new Error("Invalid origin of the IAM gate");
    this.token = token; this.origin = origin; this.fetch = fetchImpl;
  }
  async send(order, data) {
    if (!["invitar", "reenviar", "anular", "grupo-mfa", "logout", "recover"].includes(order)) throw new Error("Invalid order");
    let response;
    try {
      response = await this.fetch(this.origin + "/" + order, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { authorization: "Bearer " + this.token, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(data) });
    } catch { throw new IamGateError(503, "iam_unavailable"); }
    if (response.status >= 500 || [401, 403, 404, 429].includes(response.status)) throw new IamGateError(503, "iam_unavailable");
    if (!response.ok) throw new IamGateError(409, "iam_rejected");
    let result;
    try { result = await response.json(); } catch { throw new IamGateError(503, "iam_unavailable"); }
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new IamGateError(503, "iam_unavailable");
    return result;
  }
}
