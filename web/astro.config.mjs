// @ts-check
import { defineConfig } from "astro/config";
import mdx from "@astrojs/mdx";
import tailwindcss from "@tailwindcss/vite";

// Static export, same shape as the worldfall reader.
export default defineConfig({
  site: "https://philipweiss.net",
  output: "static",
  integrations: [mdx()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [tailwindcss()],
    // The site's script-src 'self' policy also applies to small Astro entries.
    build: { assetsInlineLimit: (path) => path.endsWith(".js") ? false : undefined },
  },
});
