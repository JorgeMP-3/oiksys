import { test } from "node:test";
import assert from "node:assert/strict";
import { PuertaAltas, PuertaError } from "../src/auth-oidc/puerta-altas.mjs";

test("la puerta envía la orden solo al origen configurado y falla cerrado", async () => {
  const token = "x".repeat(43), seen = [];
  let status = 200;
  const puerta = new PuertaAltas({ token, origin: "http://127.0.0.1:9123", fetchImpl: async (url, request) => {
    seen.push({ url, request });
    return new Response(JSON.stringify({ ok: true }), { status });
  } });
  assert.deepEqual(await puerta.orden("invitar", { solicitud: "abc" }), { ok: true });
  assert.equal(seen[0].url, "http://127.0.0.1:9123/invitar");
  assert.equal(seen[0].request.redirect, "error");
  assert.equal(seen[0].request.headers.authorization, "Bearer " + token);
  for (const [code, expected] of [[400, "iam_rejected"], [401, "iam_unavailable"], [403, "iam_unavailable"], [404, "iam_unavailable"], [500, "iam_unavailable"], [429, "iam_unavailable"]]) {
    status = code;
    await assert.rejects(puerta.orden("reenviar", {}), error => error instanceof PuertaError && error.code === expected);
  }
  await assert.rejects(puerta.orden("../salir", {}));
});
