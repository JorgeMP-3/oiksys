// A TLS submission server inside the test. It accepts one address and delivers only into memory. `after`, what it says once it has the letter, in the place of the 250.
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createServer } from "node:tls";
import { smtp } from "../deploy/server/mail-out/smtp.mjs";

export async function submission(mail) {
  const key = readFileSync(join(createRequire(import.meta.url).resolve("imapkit/package.json"), "../cert/server.key"));
  const state = { logins: 0, received: [], cut: false, after: null, beforeData: null, refuse: false, nobody: null };
  const server = createServer({ cert: mail.ca, key }, socket => {
    const say = line => socket.write(line + "\r\n");
    socket.on("error", () => {});
    say("220 invented");
    const run = async () => {
      let account, from, to, lines;
      for await (const line of createInterface({ input: socket, crlfDelay: Infinity })) {
        if (lines) {
          if (line !== ".") { lines.push(line); continue; }
          const [headers, text] = lines.join("\r\n").split("\r\n\r\n");
          state.received.push({ from, to, headers, text: Buffer.from(text, "base64").toString().replaceAll("\r\n", "\n") });
          if (Object.hasOwn(mail.keys, to)) {
            mail.box(to).addMessage("INBOX", { internaldate: new Date(), raw: lines.join("\r\n") + "\r\n" });
          }
          if (state.cut) return;
          say(state.after ?? "250 accepted");
          return;
        }
        if (line.startsWith("EHLO ")) say("250-invented\r\n250-AUTH PLAIN\r\n250 OK");
        else if (line.startsWith("AUTH PLAIN ")) {
          state.logins++;
          const [, user, password] = Buffer.from(line.slice(11), "base64").toString().split("\0");
          if (state.refuse || !password || mail.keys[user] !== password) { say("535 refused"); return; }
          account = user;
          say("235 ok");
        } else if (account && line === "MAIL FROM:<" + account + ">") { from = account; say("250 ok"); }
        else if (from && !to && /^RCPT TO:<[^<>]+>$/.test(line)) { to = line.slice(9, -1); if (to === state.nobody) { say("550 5.1.1 no such person"); return; } say("250 ok"); }
        else if (to && line === "DATA") { await state.beforeData?.(); lines = []; say("354 go"); }
        else { say("550 refused"); return; }
      }
    };
    run().catch(() => {}).finally(() => socket.end());
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  state.port = server.address().port;
  state.send = smtp({ host: "localhost", port: state.port, tls: { ca: mail.ca } });
  state.stop = () => new Promise(resolve => server.close(resolve));
  return state;
}
