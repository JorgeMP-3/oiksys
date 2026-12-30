// The only network of an installed collector is a Unix socket. TLS ends here, inside the collector.
// In a lab the same socket goes straight to the stand-in on the operator's host.
import { request as http } from "node:http";
import { request as https } from "node:https";
import { Readable } from "node:stream";

export function gitApi(socketPath, lab) {
  return (address, { method, headers, signal, body }) => new Promise((resolve, reject) => {
    const url = new URL(address);
    if (url.origin !== (lab ? "http://localhost" : "https://api.github.com")) throw new Error("invalid_origin");
    const req = (lab ? http : https)(url, { method, socketPath, headers, signal, servername: url.hostname }, res => {
      // No redirect. Strip every response header except the one used for rate limiting.
      const remaining = res.headers["x-ratelimit-remaining"];
      resolve({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300,
        headers: new Headers(remaining ? { "x-ratelimit-remaining": remaining } : {}), body: Readable.toWeb(res) });
    });
    req.on("error", reject).end(body);
  });
}
