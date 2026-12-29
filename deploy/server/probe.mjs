// Read on stdin by a one-shot Node process in the private application network.
import { get } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
const [url, timeout, expected = "200"] = process.argv.slice(2);
const windowMs = Math.max(15000, Number(timeout) + 5000);
const deadline = Date.now() + windowMs;
let last;
while (Date.now() < deadline) {
  const remaining = Math.max(1, deadline - Date.now());
  last = await new Promise(resolve => {
    get(url, { signal: AbortSignal.timeout(Math.min(Number(timeout), remaining)) }, response => {
      response.destroy();
      resolve(response.statusCode);
    }).on("error", error => resolve(error.code === "ABORT_ERR" ? "request timed out" : "could not connect"));
  });
  if (last === Number(expected)) process.exit(0);
  await wait(Math.min(500, Math.max(0, deadline - Date.now())));
}
// Never report a response body or an application-supplied reason phrase.
console.error(`Health check after ${windowMs / 1000}s:`, typeof last === "number" ? "HTTP " + last : last);
process.exit(1);
