import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import serviceWorker from "./pwa/plugin.js";

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  // Social previews need absolute URLs. Without SITE_URL the links stay relative
  // here and functions/_middleware.js fills in the domain on Cloudflare Pages.
  const siteUrl = (loadEnv(mode, ".", "").SITE_URL ?? "").replace(/\/+$/, "");
  return {
    plugins: [
      react(),
      serviceWorker(),
      {
        name: "site-url",
        transformIndexHtml: { order: "pre", handler: (html) => html.split("__SITE_URL__").join(siteUrl) },
      },
    ],
  };
});
