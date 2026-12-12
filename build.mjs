// Builds dist/: a static site (index.html + one bundled app.js) you can open locally or host anywhere.
import { build } from "esbuild";
import { cp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, "dist");
await rm(dist, { recursive: true, force: true });
await cp(path.join(root, "web"), dist, { recursive: true });
await build({
  entryPoints: [path.join(root, "src/app.js")],
  outfile: path.join(dist, "app.js"),
  bundle: true, format: "esm", target: "es2022", minify: true, logLevel: "info",
});
console.log("\nBuilt dist/. Serve it with: npx serve dist   (or open with any static server)");
