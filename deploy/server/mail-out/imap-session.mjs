// How one signs in to a mailbox by IMAP. It is apart from what is read there (imap.mjs): this file has the key, and that one never does.
import { ImapFlow } from "imapflow";
import { Failure } from "./failure.mjs";

// What a server answers to whoever signs in when it is busy, or broken, and not because of the key (RFC 5530).
const BUSY = new Set(["UNAVAILABLE", "LIMIT", "INUSE", "SERVERBUG", "CONTACTADMIN"]);

/** The accepted address of a mail server. `imap:` has no encryption: the installer only takes it in a rehearsal. */
export function serverOf(address) {
  const { protocol, hostname, port } = new URL(address), secure = protocol === "imaps:";
  if (!secure && protocol !== "imap:") throw Error("not a mail server");
  return { host: hostname, port: Number(port) || (secure ? 993 : 143), secure };
}

/**
 * Opens a session and gives it to `work`, which only sees somebody who is already inside. It always ends closed, and a refusal is not tried again.
 * `may`: whether the key may still leave. It is asked before each line until it is inside, because the key goes in one of them, and a server can take long to ask for it.
 * @param {{ address: string, tls?: object, account: string, key: string, time: number, signal?: AbortSignal, may?: () => boolean }} o
 */
export async function session({ address, tls = {}, account, key, time, signal, may = () => true }, work) {
  const client = new ImapFlow({
    ...serverOf(address), auth: { user: account, pass: key }, doSTARTTLS: false, tls: { minVersion: "TLSv1.2", ...tls, rejectUnauthorized: true },
    // Nothing of a mailbox, of a key or of an error of the server is written anywhere.
    logger: false, emitLogs: false, disableAutoIdle: true, disableCompression: true,
    clientInfo: { name: "OikSys", version: false, os: false, "os-version": false, vendor: false, "support-url": false },
    connectionTimeout: time, greetingTimeout: time, socketTimeout: time,
    // A server that is broken, or is not what it says, does not fill the memory.
    maxLineLength: 2 * 1024 * 1024, maxLiteralSize: 1024 * 1024, maxResponseSize: 4 * 1024 * 1024, maxResponseTokens: 100_000,
  });
  client.on("error", () => {});
  let stop, inside = false;
  const write = client.write.bind(client);
  client.write = (line) => (inside || may() ? write(line) : stop());
  const end = new Promise((_, no) => { stop = () => { no(new Failure("unreachable")); client.close(); }; });
  end.catch(() => {});
  const late = setTimeout(stop, time);
  signal?.addEventListener("abort", stop, { once: true });
  try {
    if (signal?.aborted) stop();
    return await Promise.race([end, (async () => { await client.connect(); inside = true; return work(client); })()]);
  } catch (error) {
    if (error instanceof Failure) throw error;
    if (!error.authenticationFailed) throw new Failure("unreachable");
    throw BUSY.has(error.serverResponseCode) ? new Failure("try_later") : new Failure("reconnect", { ended: error.serverResponseCode === "AUTHENTICATIONFAILED" });
  } finally {
    clearTimeout(late);
    signal?.removeEventListener("abort", stop);
    // Whoever waits for the letters does not wait for the goodbye.
    if (client.usable) client.logout().catch(() => client.close()); else client.close();
  }
}
