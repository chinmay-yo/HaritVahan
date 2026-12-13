// Build the workbench with esbuild (ADR-0006): hashed assets, CSS modules, copied public files.
import * as esbuild from "esbuild";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, "dist");
const watch = process.argv.includes("--watch");

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, "assets"), { recursive: true });
if (existsSync(join(here, "public"))) cpSync(join(here, "public"), dist, { recursive: true });

const options = {
  entryPoints: [join(here, "src/main.tsx")],
  bundle: true,
  minify: !watch,
  sourcemap: true,
  outdir: join(dist, "assets"),
  entryNames: "app-[hash]",
  assetNames: "[name]-[hash]",
  format: "esm",
  target: ["es2022", "chrome110", "firefox115", "safari16"],
  jsx: "automatic",
  metafile: true,
  legalComments: "linked",
  define: { "process.env.NODE_ENV": watch ? '"development"' : '"production"' },
  loader: { ".woff": "file" },
  logLevel: "info",
};

function writeHtml(meta) {
  const outs = Object.keys(meta.outputs);
  const js = outs.find((o) => o.endsWith(".js"));
  const css = outs.find((o) => o.endsWith(".css"));
  const rel = (p) => "./" + p.slice(p.indexOf("assets/"));
  const html = readFileSync(join(here, "index.html"), "utf8")
    .replace("%APP_JS%", rel(js))
    .replace("%APP_CSS%", css ? rel(css) : "");
  writeFileSync(join(dist, "index.html"), html);
  writeFileSync(join(dist, "build-info.json"), JSON.stringify({ built_at: new Date().toISOString(), js: rel(js), css: css && rel(css) }, null, 2));
}

if (watch) {
  const ctx = await esbuild.context({ ...options, plugins: [{ name: "html", setup(b) { b.onEnd((r) => r.metafile && writeHtml(r.metafile)); } }] });
  await ctx.watch();
} else {
  const result = await esbuild.build(options);
  writeHtml(result.metafile);
  const size = Object.values(result.metafile.outputs).reduce((a, o) => a + o.bytes, 0);
  console.log(`built ${(size / 1024).toFixed(0)} KiB into dist/`);
}
