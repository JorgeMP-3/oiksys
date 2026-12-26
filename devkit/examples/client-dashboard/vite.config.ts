// The base /m/<name>/, @oiksys/ui, @oiksys/client and the simulator in `pnpm dev` come from the kit (oiksys/vite.mjs).
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { tool } from "./oiksys/vite.mjs";

export default defineConfig({ plugins: [tailwindcss(), tool()] });
