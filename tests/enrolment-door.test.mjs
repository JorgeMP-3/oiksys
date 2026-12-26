import { test } from "node:test";
import assert from "node:assert/strict";
import { AccountsGateway, GatewayError } from "../src/auth-oidc/accounts-gateway.mjs";

test("the door sends the order only to the configured origin and fails closed", async () => {
  const token = "x".repeat(43), seen = [];
  let status = 200;
  const door = new AccountsGateway({ token, origin: "http://127.0.0.1:9123", fetchImpl: async (url, request) => {
    seen.push({ url, request });
    return new Response(JSON.stringify({ ok: true }), { status });
  } });
  assert.deepEqual(await door.send("invitar", { solicitud: "abc" }), { ok: true });
  assert.equal(seen[0].url, "http://127.0.0.1:9123/invitar");
  assert.equal(seen[0].request.redirect, "error");
  assert.equal(seen[0].request.headers.authorization, "Bearer " + token);
  for (const [code, expected] of [[400, "iam_rejected"], [401, "iam_unavailable"], [403, "iam_unavailable"], [404, "iam_unavailable"], [500, "iam_unavailable"], [429, "iam_unavailable"]]) {
    status = code;
    await assert.rejects(door.send("reenviar", {}), error => error instanceof GatewayError && error.code === expected);
  }
  await assert.rejects(door.send("../salir", {}));
});
