// This service has no secret and sees only encrypted bytes. Neither side supplies a destination.
import { connect, createServer } from "node:net";
import { listen } from "./socket.mjs";

await listen(createServer(incoming => {
  const api = connect(443, "api.github.com");
  const close = () => { incoming.destroy(); api.destroy(); };
  for (const stream of [incoming, api]) stream.setTimeout(35_000, close).on("error", close).on("close", close);
  incoming.pipe(api).pipe(incoming);
}), "/api/git.sock");
