// Told to end (`docker stop`), an application or its way out finishes what it has in hand and ends. Without this, Node ignores the
// order as the first process of a container, and every closing waits ten seconds for nobody. Nothing under way is cut: it stops
// listening, and the process ends by itself once nothing holds it, not even a call outside whose person has gone, and once whoever
// asked has the whole answer. Whatever goes on after ten seconds is stopped by Docker, as always.
import { subscribe } from "node:diagnostics_channel";
import { readFileSync } from "node:fs";
import { Server as WebServer } from "node:http";
import { Server } from "node:net";

const listening = new Set(), ports = new Set(), open = new Set(), answering = new Set();
let told = false;

// Not the `close` of a web server: that one also cuts an answer that is written and has not left yet.
const stop = (server) => Server.prototype.close.call(server);
subscribe("tracing:net.server.listen:asyncEnd", ({ server }) => {
  listening.add(server); ports.add(server.address()?.port);
  if (told) stop(server);
});
subscribe("net.server.socket", ({ socket }) => {
  if (!(socket.server instanceof WebServer)) return;
  open.add(socket);
  socket.once("close", () => { open.delete(socket); answering.delete(socket); });
});
subscribe("http.server.request.start", ({ socket }) => { answering.add(socket); });
// A connection that is kept closes as its answer leaves: whoever goes on asking through it would hold the program.
subscribe("http.server.response.finish", ({ socket }) => { answering.delete(socket); if (told) socket.destroy(); });
process.on("SIGTERM", () => {
  if (told) return;
  told = true;
  for (const server of listening) stop(server);
  for (const socket of open) if (!answering.has(socket)) socket.destroy();
});

/** Whether the system still has something of an answer that the other side has not taken. A closed connection goes on sending it, but
 * the network of a container goes away with its process. */
function leaving() {
  return ["tcp", "tcp6"].some((table) => {
    let rows;
    try { rows = readFileSync("/proc/self/net/" + table, "utf8").split("\n").slice(1); } catch { return false; }
    return rows.some((row) => {
      const [, local, , , queues] = row.trim().split(/\s+/);
      return queues && !queues.startsWith("00000000:") && ports.has(parseInt(local.split(":")[1], 16));
    });
  });
}
// It is asked again each time that nothing else is left.
process.on("beforeExit", () => { if (told && leaving()) setTimeout(() => {}, 50); });
