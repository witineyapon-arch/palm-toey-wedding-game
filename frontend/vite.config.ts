import { defineConfig } from "vite";
export default defineConfig({
  build: { target: "es2019", assetsInlineLimit: 0, rollupOptions: { input: { guest: "index.html", admin: "admin/index.html" } } },
});
