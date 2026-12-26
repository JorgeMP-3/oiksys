// Read on stdin by a one-shot Node process in the private application network.
import { get } from "node:http";
import { setTimeout as wait } from "node:timers/promises";
const [url, timeout] = process.argv.slice(2);
const deadline = Date.now() + Math.max(15000, Number(timeout) + 5000);
while (Date.now() < deadline) {
  const healthy = await new Promise(resolve => {
    get(url, { signal: AbortSignal.timeout(Number(timeout)) }, response => {
      response.destroy();
      resolve(response.statusCode === 200);
    }).on("error", () => resolve(false));
  });
  if (healthy) process.exit(0);
  await wait(500);
}
process.exit(1);
