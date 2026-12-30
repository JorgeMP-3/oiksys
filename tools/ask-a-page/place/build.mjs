// Builds the page of a folder, as `pnpm build` does, with two differences: it may ask the simulator, which a build for
// OikSys refuses out of its frame, and the packages are already put together (vendor.mjs).
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { vendored } from "./vendor.mjs";

process.env.NODE_ENV = "development";
const folder = path.resolve(process.argv[2]);
const vite = await import(pathToFileURL(createRequire(path.join(folder, "package.json")).resolve("vite")).href);
await vite.build({ root: folder, configFile: path.join(folder, "vite.config.ts"), mode: "development", logLevel: "warn", plugins: vendored(folder), build: { reportCompressedSize: false, chunkSizeWarningLimit: 5000 } });
