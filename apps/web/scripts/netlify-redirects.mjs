// Writes dist/_redirects so Netlify proxies /api/* to the API origin given in HV_API_ORIGIN (build-time setting).
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "..", "dist");
const origin = (process.env.HV_API_ORIGIN || "").replace(/\/+$/, "");
if (!origin) {
  console.warn("HV_API_ORIGIN is not set: the workbench will load, but API calls will fail until it is configured.");
}
const lines = [
  origin ? `/api/*  ${origin}/api/:splat  200!` : "# HV_API_ORIGIN not set at build time",
  "/*  /index.html  200",
];
writeFileSync(join(dist, "_redirects"), lines.join("\n") + "\n");
console.log(`wrote _redirects${origin ? ` proxying /api/* to ${origin}` : ""}`);
