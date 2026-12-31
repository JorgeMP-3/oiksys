// Submission to the accepted mail server, TLS from the first byte. One account, one recipient and one plain letter.
// The caller checks the live approval and writes the durable receipt after 354, before any message data leaves.
import { connect } from "node:tls";
import { Failure } from "./failure.mjs";

const unavailable = () => { throw new Failure("unreachable"); };
const encoded = text => Buffer.from(text).toString("base64");
/** What somebody wrote, a subject or a name, as a header takes it. */
function headerOf(text) {
  // Fold between UTF-8 encoded words. Nobody supplies the bytes of a header: a line break inside is one more letter of the word.
  const words = [];
  let word = "";
  for (const letter of text) {
    if (Buffer.byteLength(word + letter) > 42) { words.push(word); word = ""; }
    word += letter;
  }
  return [...words, word].map(value => `=?UTF-8?B?${encoded(value)}?=`).join("\r\n ");
}

/** The letter as it travels, whoever takes it. */
export function messageOf({ from, name, to, subject, text, thread, messageId }) {
  // A new letter, that answers none, has no thread. Base64 has no dots. Even a line containing only a dot in the text cannot end DATA.
  return ["From: " + (name ? headerOf(name) + "\r\n " : "") + "<" + from + ">", "To: <" + to + ">", "Date: " + new Date().toUTCString(),
    "Message-ID: " + messageId, ...(thread ? ["In-Reply-To: " + thread.id, "References: " + [...thread.references, thread.id].join("\r\n ")] : []),
    "Subject: " + headerOf(subject), "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64",
    "", ...encoded(text.replaceAll("\n", "\r\n")).match(/.{1,76}/g), ""].join("\r\n");
}

// Every command has exactly one bounded answer, possibly over several lines.
async function response(reader) {
  let answer = "", code;
  while (answer.length <= 16384) {
    const { value, done } = await reader.next();
    if (done || value.length + answer.length > 16384) unavailable();
    answer += value.toString("latin1");
    if (!answer.endsWith("\r\n")) continue;
    const lines = answer.slice(0, -2).split("\r\n");
    code = lines[0].slice(0, 3);
    if (!/^[2-5]\d\d$/.test(code) || !lines.every((line, n) => line.startsWith(code) && (line[3] === "-" || n === lines.length - 1 && (!line[3] || line[3] === " ")))) unavailable();
    if (lines.at(-1)[3] !== "-") return { code: Number(code), lines };
  }
  unavailable();
}

/** Without a message, test the key by signing in. There are no retries, redirects or unencrypted sessions. `may`: whether the key may still leave, asked right before it does. */
export function smtp({ host, port = 465, tls = {} }) {
  return async ({ account, key, time, signal, message, beforeData, may = () => true }) => {
    const timeout = AbortSignal.timeout(time), stop = signal ? AbortSignal.any([timeout, signal]) : timeout;
    const socket = connect({ host, port, servername: host, ...tls, minVersion: "TLSv1.2", rejectUnauthorized: true, signal: stop });
    const reader = socket[Symbol.asyncIterator]();
    const say = async (command, expected) => {
      if (stop.aborted || socket.destroyed) unavailable();
      if (command) socket.write(command + "\r\n");
      const { code, lines } = await response(reader);
      if (expected === 235 && code === 535) throw new Failure("reconnect");
      // Nobody has that address, or the server does not take it: nothing of the letter has left yet, and trying again is of no use.
      if (command?.startsWith("RCPT") && code >= 550 && code <= 553) throw Object.assign(Error("address refused"), { code: "address_refused" });
      if (code !== expected) unavailable();
      return lines;
    };
    try {
      await say(null, 220);
      const features = await say("EHLO [127.0.0.1]", 250);
      if (!features.some(line => /^250[ -]AUTH .*?\bPLAIN\b/i.test(line))) throw new Failure("not_allowed");
      if (!may()) unavailable();
      await say("AUTH PLAIN " + encoded("\0" + account + "\0" + key), 235);
      if (!message) return;
      const data = messageOf(message) + ".\r\n";
      await say("MAIL FROM:<" + account + ">", 250);
      await say("RCPT TO:<" + message.to + ">", 250);
      await say("DATA", 354);
      await beforeData();
      if (stop.aborted || socket.destroyed) unavailable();
      socket.write(data);
      await say(null, 250);
    } finally { socket.destroy(); }
  };
}
