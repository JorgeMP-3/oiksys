// Told to end (`docker stop`), an application or its way out finishes what it has in hand and ends. Without this, Node ignores the
// order as the first process of a container, and every closing waits ten seconds for nobody. Nothing under way is cut: it stops
// listening, and the process ends by itself once nothing holds it, not even a call outside whose person has gone. Whatever goes
// on after ten seconds is stopped by Docker, as always.
import { subscribe } from "node:diagnostics_channel";

const listening = new Set();
let told = false;

subscribe("tracing:net.server.listen:asyncEnd", ({ server }) => { listening.add(server); if (told) server.close(); });
// A connection that is kept closes as its answer leaves: whoever goes on asking through it would hold the program.
subscribe("http.server.response.finish", ({ socket }) => { if (told) socket.destroy(); });
process.on("SIGTERM", () => {
  if (told) return;
  told = true;
  // It also closes the connections that nobody is using.
  for (const server of listening) server.close();
});
