// A throwaway consumer. VAPID, subscriptions and the TLS certificate are ephemeral.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { createECDH, randomBytes, generateKeyPairSync, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer, Agent } from "node:https";
import { appendFile, readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
const load = createRequire("/web/package.json");
const mailer = load("nodemailer"), push = load("web-push"), ece = load("http_ece");
let stdin = "";
for await (const chunk of process.stdin) stdin += chunk;
const { service, events } = JSON.parse(stdin);
const base = "http://portal:8000";
const outbox = "/internal/eventos/v1/salida/oiksys";
async function request(path, method = "GET") {
  const headers = { Authorization: "Bearer " + (path.startsWith(outbox) ? events : service) };
  const res = await fetch(base + path, { method, headers });
  assert.equal(res.status, 200);
  return method === "GET" ? res.json() : res.text();
}
for (let n = 0; n < 60; n++) {
  if (await fetch(base).then(() => true, () => false)) break;
  await pause(250);
}
const { people, clients } = await request("/fixture");
const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const key = privateKey.export({ type: "pkcs8", format: "pem" });
const cert = execFileSync("bash", ["-ec",
  "openssl req -new -x509 -key <(cat) -days 1 -subj /CN=localhost -addext subjectAltName=IP:127.0.0.1"],
  { input: key });
const agent = new Agent({ ca: cert });
const vapidDetails = { subject: "mailto:sender@lab.invalid", ...push.generateVAPIDKeys() };
const devices = people.map(() => {
  const privateKey = createECDH("prime256v1");
  const p256dh = privateKey.generateKeys().toString("base64url");
  const authSecret = randomBytes(16);
  return { privateKey, authSecret, keys: { p256dh, auth: authSecret.toString("base64url") } };
});
const text = "Tienes una novedad. Abre el portal.";
const receipts = "/receipts/" + randomUUID() + ".jsonl";
const accepted = [], attempts = [];
let status = 201;
const receiver = createServer({ key, cert }, async (req, res) => {
  const i = Number(req.url.slice(1));
  assert.equal(req.method, "POST");
  assert.match(req.headers.authorization, /^vapid /i);
  assert.equal(req.headers["content-encoding"], "aes128gcm");
  assert.equal(req.headers.ttl, "60");
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const bytes = Buffer.concat(chunks);
  assert(!bytes.includes(text));
  attempts.push(i);
  if (status === 201) {
    // Decryption belongs to the synthetic device, outside the simulated delivery service.
    assert.equal(ece.decrypt(bytes, devices[i]).toString(), text);
    accepted.push(i);
  }
  res.writeHead(status).end();
});
receiver.listen(0, "127.0.0.1");
await once(receiver, "listening");
const smtpHost = process.env.SMTP_HOST || "mail";
const mailbox = "http://" + smtpHost + ":8025/api/v1/";
const before = await (await fetch(mailbox + "messages")).json();
const ledger = [];
async function record(event, index, channel, result, code) {
  const row = { id: event.id, person: people[index], channel, result, code, at: new Date().toISOString() };
  ledger.push(row);
  await appendFile(receipts, JSON.stringify(row) + "\n", { flush: true });
}
async function send(event, index, channel, offline = false) {
  const client = event.entidad.cliente;
  const query = new URLSearchParams({ persona: people[index], app: "clientes", accion: "leer", cliente: client });
  const permission = await request("/internal/permisos/v1/comprobar?" + query);
  if (permission.permitido !== true) return record(event, index, channel, "suppressed", "permission");
  if (channel === "smtp") {
    const smtp = mailer.createTransport({ host: smtpHost, port: offline ? 1 : 1025, secure: false, ignoreTLS: true });
    const address = "reader" + (index + 1) + "@lab.invalid";
    try {
      const result = await smtp.sendMail({ from: "sender@lab.invalid", to: address, subject: "Aviso", text });
      assert.deepEqual(result.accepted, [address]);
      assert.match(result.response, /^250/);
      await record(event, index, channel, "accepted", 250);
    } catch (error) {
      if (!offline || error.errno !== -111 && error.code !== "ESOCKET" && error.code !== "ECONNECTION") throw error;
      assert.match(error.message, /ECONNREFUSED/);
      await record(event, index, channel, "retry", "ECONNREFUSED");
    }
  } else {
    const endpoint = "https://127.0.0.1:" + receiver.address().port + "/" + index;
    try {
      const reply = await push.sendNotification({ endpoint, keys: devices[index].keys }, text,
        { agent, vapidDetails, TTL: 60, timeout: 5000 });
      assert.equal(reply.statusCode, 201);
      await record(event, index, channel, "accepted", reply.statusCode);
    } catch (error) {
      if (![410, 503].includes(error.statusCode)) throw error;
      await record(event, index, channel, error.statusCode === 410 ? "expired" : "retry", error.statusCode);
    }
  }
}

let { cursor } = await request(outbox);
async function rename() {
  await request("/rename", "POST");
  const page = await request(outbox + "?desde=" + cursor);
  cursor = page.cursor;
  assert.equal(page.eventos.length, 1);
  const [event] = page.eventos;
  assert.equal(event.tipo, "oiksys.cliente.cambiado");
  assert.equal(event.entidad.cliente, clients[0]);
  assert.deepEqual(event.datos.acciones, ["client_renamed"]);
  return event;
}
const one = await rename();
for (const i of [0, 1]) for (const channel of ["smtp", "webpush"]) await send(one, i, channel);
const two = await rename();
status = 503;
await send(two, 0, "smtp", true);
await send(two, 0, "webpush");
const three = await rename();
status = 410;
await send(three, 0, "webpush");
await request("/withdraw-client", "POST");
status = 201;
for (const channel of ["smtp", "webpush"]) await send(two, 0, channel);
assert.equal((await request(outbox + "?desde=" + cursor)).eventos.length, 0);
const messages = await (await fetch(mailbox + "messages")).json();
assert.equal(messages.total - before.total, 1);
const msg = await (await fetch(mailbox + "message/" + messages.messages[0].ID)).json();
assert.deepEqual(msg.To.map(row => row.Address), ["reader1@lab.invalid"]);
assert.equal(msg.Text.trim(), text);
assert.deepEqual(accepted, [0]);
assert.deepEqual(attempts, [0, 0, 0]);
const saved = (await readFile(receipts, "utf8")).trim().split("\n").map(line => JSON.parse(line));
assert.deepEqual(saved, ledger);
assert.deepEqual(saved.map(r => r.code), [250, 201, "permission", "permission", "ECONNREFUSED", 503, 410,
  "permission", "permission"]);
console.log("Mailbox and synthetic device verified. Reopened ledger:", saved.map(r => [r.channel, r.result, r.code]));
agent.destroy();
receiver.close();
