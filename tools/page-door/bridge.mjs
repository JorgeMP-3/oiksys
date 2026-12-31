// The only entry to the disconnected builder. No browser origins or forwarding of request headers.
import { request } from "node:http";
import { ADDRESS } from "./paths.mjs";

export function bridge(req, res) {
  if (req.method !== "POST") return res.writeHead(405, { Allow: "POST" }).end();
  if (req.headers.origin || req.headers.host !== new URL(ADDRESS).host) return res.writeHead(403).end();
  if (!/^application\/json(?:;|$)/i.test(req.headers["content-type"] ?? "")) return res.writeHead(415).end();
  const upstream = request({ socketPath: "/run/page-door/mcp", method: "POST" }, (reply) => {
    res.writeHead(reply.statusCode, { "content-type": "application/json", "cache-control": "no-store" });
    reply.pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(503).end(); });
  req.on("aborted", () => upstream.destroy());
  req.pipe(upstream);
}
