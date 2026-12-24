// The base /m/<name>/, @oiksys/ui, @oiksys/cliente and the simulator in `pnpm dev` come from the kit (oiksys/vite.mjs).
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { herramienta } from "./oiksys/vite.mjs";

export default defineConfig({ plugins: [tailwindcss(), herramienta()] });
