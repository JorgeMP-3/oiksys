// The accounts gateway in IAM: it never follows redirects or gives the credential to another origin.
export class GatewayError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}

export class AccountsGateway {
  // What this gateway takes. Any other refuses the whole order: namesInviter, the name of who invites (oiksys.invitaciones.v1);
  // namesCompany, the name of the company when it changes (oiksys-company.v1).
  constructor({ token, origin, namesInviter = false, namesCompany = false, notices = false, fetchImpl = fetch }) {
    if (typeof token !== "string" || !/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("Token de puerta inválido");
    const url = new URL(origin);
    if (url.origin !== origin || url.username || url.password || !["http:", "https:"].includes(url.protocol))
      throw new Error("Origen de puerta inválido");
    this.token = token; this.origin = origin; this.namesInviter = namesInviter; this.namesCompany = namesCompany; this.fetch = fetchImpl;
    this.notices = notices;
  }
  async send(command, data) {
    if (!["invitar", "reenviar", "anular", "grupo-mfa", "logout", "recover", "suspend", "company"].includes(command)
      && !(this.notices && command === "notice")) throw new Error("Orden inválida");
    let response;
    try {
      response = await this.fetch(this.origin + "/" + command, { method: "POST", redirect: "error", signal: AbortSignal.timeout(command === "notice" ? 90_000 : 15000),
        headers: { authorization: "Bearer " + this.token, "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(data) });
    } catch { throw new GatewayError(503, "iam_unavailable"); }
    if (response.status >= 500 || [401, 403, 404, 429].includes(response.status)) throw new GatewayError(503, "iam_unavailable");
    if (!response.ok) throw new GatewayError(409, "iam_rejected");
    let result;
    try { result = await response.json(); } catch { throw new GatewayError(503, "iam_unavailable"); }
    if (!result || typeof result !== "object" || Array.isArray(result)) throw new GatewayError(503, "iam_unavailable");
    return result;
  }
}
