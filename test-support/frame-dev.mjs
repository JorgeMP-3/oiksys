// The example company for the tests: with every guide video, the frame beside the v1 shell and nobody signed in.
// node test-support/frame-dev.mjs [port]
import { startExample } from "../deploy/example/server.mjs";

const { address } = await startExample({ port: Number(process.argv[2] ?? 4393) });
console.log(`${address}/next/`);
