import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// Dev-only: `npx vite --config vite.demo.config.ts` swaps the Supabase client for synthetic data.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [{ find: /^\.{1,2}\/(lib\/)?supabase$/, replacement: fileURLToPath(new URL("./demo/fake-supabase.ts", import.meta.url)) }],
  },
});
