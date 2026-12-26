import { defineConfig, mergeConfig } from "vitest/config";
import vite from "./vite.config";

// The tests run in Node against the OikSys simulator (oiksys/testing.mjs), without a browser.
export default mergeConfig(vite, defineConfig({ test: { environment: "node", include: ["src/**/*.spec.{ts,tsx}"] } }));
