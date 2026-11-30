import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

// Logo carries its own dark ground, so no padding and no white fill behind iOS icons.
const bg = { background: "#1A1512" };
export default defineConfig({
  preset: {
    ...minimal2023Preset,
    apple: { sizes: [180], padding: 0, resizeOptions: bg },
    maskable: { sizes: [512], padding: 0, resizeOptions: bg },
  },
  images: ["public/logo.svg"],
});
