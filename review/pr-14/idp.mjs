import { createServer } from "node:http"; import { generateKeyPairSync, sign, createHash } from "node:crypto";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 }), jwk = { ...publicKey.export({ format: "jwk" }), kid: "k", use: "sig", alg: "RS256" };
const b = v => Buffer.from(JSON.stringify(v)).toString("base64url");
createServer(async (q, r) => { let t = ""; for await (const c of q) t += c; const send = v => r.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(v));
  if (q.url.endsWith("/jwks/")) return send({ keys: [jwk] });
  // code = base64url({sub,name,mfa,nonce})
  const c = JSON.parse(Buffer.from(new URLSearchParams(t).get("code"), "base64url")), n = Math.floor(Date.now() / 1000);
  const p = b({ alg: "RS256", kid: "k" }) + "." + b({ iss: process.env.ISS, aud: "oiksys-app", sub: c.sub, name: c.name, nonce: c.nonce, iat: n, exp: n + 300, amr: c.mfa ? ["pwd", "mfa"] : ["pwd"] });
  send({ token_type: "Bearer", id_token: p + "." + sign("RSA-SHA256", Buffer.from(p), privateKey).toString("base64url") }); }).listen(9000, "127.0.0.1");
