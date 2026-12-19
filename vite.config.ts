import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  base: "./",
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(here, "src") } },
  build: {
    // Старые браузеры: Chrome 109 / Firefox 115 ESR (последние для Windows 7)
    target: ["chrome87", "firefox78", "safari13"],
    cssTarget: "chrome87",
    outDir: "dist",
  },
});
