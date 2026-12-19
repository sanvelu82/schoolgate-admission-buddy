// Build for the seller console (seller-console/). Separate from the school portal.
//   dev:   node node_modules/vite/bin/vite.js --config vite.console.config.ts
//   build: node node_modules/vite/bin/vite.js build --config vite.console.config.ts
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

export default defineConfig({
  root: path.resolve(__dirname, "seller-console"),
  envDir: path.resolve(__dirname, "seller-console"),
  server: { host: "::", port: 8091, strictPort: true },
  plugins: [react()],
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  build: { outDir: path.resolve(__dirname, "dist-console"), emptyOutDir: true },
});
