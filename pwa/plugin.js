// Writes dist/sw.js once the build is complete, listing every file it has to serve.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

// Server settings, social previews and pages the game itself never loads.
const SKIP = new Set(["/sw.js", "/_headers", "/_routes.json", "/og-image.jpg", "/privacy.html", "/vite.svg"]);

// Written into the page itself: store packaging tools such as PWABuilder look
// for the registration in the HTML, not in the script bundles.
const REGISTER = `
if ("serviceWorker" in navigator) {
  addEventListener("load", function () {
    navigator.serviceWorker.register("/sw.js").then(function () {
      // Only the installed app downloads the whole game ahead of time.
      if (!matchMedia("(display-mode: standalone), (display-mode: fullscreen)").matches) return;
      navigator.serviceWorker.ready.then(function (registration) {
        registration.active.postMessage("download-all");
      });
    }).catch(function () {
      // The game still runs online without it.
    });
  });
}`;

export default function serviceWorker() {
  let outDir = "dist";
  return {
    name: "service-worker",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    transformIndexHtml() {
      return [{ tag: "script", children: REGISTER, injectTo: "body" }];
    },
    closeBundle() {
      const files = {};
      const walk = (folder, prefix) => {
        for (const name of readdirSync(folder).sort()) {
          const full = join(folder, name);
          const path = `${prefix}/${name}`;
          if (statSync(full).isDirectory()) walk(full, path);
          else if (!SKIP.has(path)) files[path] = createHash("sha256").update(readFileSync(full)).digest("hex").slice(0, 12);
        }
      };
      walk(outDir, "");
      const worker = readFileSync(new URL("./sw.js", import.meta.url), "utf8");
      writeFileSync(join(outDir, "sw.js"), `const FILES = ${JSON.stringify(files)};\n${worker}`);
    },
  };
}
