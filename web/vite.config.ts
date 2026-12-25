import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "apple-touch-icon-180x180.png"],
      workbox: {
        importScripts: ["push-sw.js"],
        // Replaces the plugin's default. "-latin-" also matches latin-ext (₹), not cyrillic or greek.
        globPatterns: ["**/*.{js,css,html}", "**/*-latin-*.woff2"],
      },
      manifest: {
        name: "Finance Tracker",
        short_name: "Finance",
        description: "Sort HDFC payments, add cash, see where money goes.",
        start_url: "/",
        display: "standalone",
        orientation: "portrait",
        background_color: "#1A1512",
        theme_color: "#1A1512",
        icons: [
          { src: "pwa-192x192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512x512.png", sizes: "512x512", type: "image/png" },
          { src: "maskable-icon-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
    }),
  ],
});
