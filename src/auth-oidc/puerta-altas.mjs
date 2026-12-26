// The door for new people inside IAM: it never follows redirects or gives the credential to another origin.
export class PuertaError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export class PuertaAltas {
  constructor({ token, origin, fetchImpl = fetch }) {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("Token de puerta inválido");
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password || !["http:", "https:"].includes(url.protocol))
      throw new Error("Origen de puerta inválido");
    this.token = token; this.origin = origin; this.fetch = fetchImpl;
  }
  async orden(orden, data) {
    if (!["invitar", "reenviar", "anular", "grupo-mfa", "logout", "recover", "suspend"].includes(orden)) throw new Error("Orden inválida");
    let response;
    try {
      response = await this.fetch(this.origin + "/" + orden, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000),
        headers: { authorization: "Bearer " + this.token, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(data) });
    } catch { throw new PuertaError(503, "iam_unavailable"); }
    if (response.status >= 500 || [401, 403, 404, 429].includes(response.status)) throw new PuertaError(503, "iam_unavailable");
    if (!response.ok) throw new PuertaError(409, "iam_rejected");
    let result;
    try { result = await response.json(); } catch { throw new PuertaError(503, "iam_unavailable"); }
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new PuertaError(503, "iam_unavailable");
    return result;
  }
}
