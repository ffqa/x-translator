// @ts-check
// Build: bundle shared core+shell into per-platform dist dirs (bun build, zero deps).
// Unpacked-loadable: Arc loads dist/chromium, Zen loads dist/firefox,
// Safari dir feeds safari-web-extension-converter.
// Usage: node scripts/build.mjs [chromium|firefox|safari]
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CORE = join(ROOT, "packages/core/src");
const SHARED = join(ROOT, "platforms/shared");
const PLATS = ["chromium", "firefox", "safari"];
const ICON_SRC = join(SHARED, "icons");
const COPY_FILES = ["popup.html", "popup.js", "options.html", "options.js", "inject.css"]; // flat; imports rewritten below
const BUNDLE_ENTRIES = ["content_main.js", "background.js"]; // ESM -> IIFE
async function buildOne(plat) {
  const src = join(ROOT, "platforms", plat);
  const dist = join(ROOT, "dist", plat);
  await rm(dist, { recursive: true, force: true });
  await mkdir(join(dist, "icons"), { recursive: true });
  // Only the modules the flat entries (popup/options) import ship raw;
  // everything else lives inside the content_main/background bundles. Shipping
  // all 20 core modules flat was 96KB/platform of unreferenced files.
  const FLAT_CORE = new Set(["ext.js", "settings.js", "engines.js", "i18n.js", "langs.js"]);
  for (const f of (await readdir(CORE)).filter((f) => f.endsWith(".js") && FLAT_CORE.has(f)))
    await cp(join(CORE, f), join(dist, f));
  for (const f of COPY_FILES) await cp(join(SHARED, f), join(dist, f));
  for (const e of BUNDLE_ENTRIES) {
    const from = e === "background.js" ? join(SHARED, e) : join(CORE, e);
    execFileSync("bun", ["build", from, "--outfile", join(dist, e), "--format", "iife", "--minify"], { stdio: "pipe" });
  }
  // Build stamp: version auto-bumps per commit (pre-commit hook); the build
  // id is still the "did I reload the new build?" answer.
  // Build id: git short hash when available, else content hash of all sources
  // (this dir may not be a git checkout — a stamp of "nogit" answers nothing).
  let buildId = "";
  try {
    buildId = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, stdio: "pipe" }).toString().trim();
    if (execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, stdio: "pipe" }).toString().trim()) buildId += "+dirty";
  } catch {
    const h = createHash("sha256");
    const files = [
      ...(await readdir(CORE)).filter((f) => f.endsWith(".js")).map((f) => join(CORE, f)),
      ...COPY_FILES.filter((f) => !f.endsWith(".css")).map((f) => join(SHARED, f)),
      join(src, "manifest.json"),
    ];
    for (const f of files.sort()) h.update(await readFile(f));
    buildId = "h" + h.digest("hex").slice(0, 8);
  }
  // Guard: every module a shipped flat entry imports must exist in dist, or
  // the popup/options page dies at load. Fails the build instead.
  for (const entry of ["popup.js", "options.js"]) {
    const code = await readFile(join(dist, entry), "utf8");
    for (const m of code.matchAll(/from "\.\/([a-z]+\.js)"/g)) {
      const dep = m[1];
      await stat(join(dist, dep)); // throws → build fails → visible
    }
  }
  const man0 = JSON.parse(await readFile(join(src, "manifest.json"), "utf8"));
  const stamp = { version: man0.version, build: buildId, builtAt: new Date().toISOString() };
  await writeFile(join(dist, "build.json"), JSON.stringify(stamp));
  await cp(join(src, "manifest.json"), join(dist, "manifest.json"));
  // popup/options (+their scripts) import ../../packages — rewrite to flat dist paths
  for (const h of ["popup.html", "options.html", "popup.js", "options.js"]) {
    const p = join(dist, h);
    await writeFile(p, (await readFile(p, "utf8")).replaceAll("../../packages/core/src/", "./"));
  }
  // extension CSP (script-src 'self') kills inline scripts: popup/options must
  // load logic from files. Fail the build instead of shipping dead buttons.
  for (const h of ["popup.html", "options.html"]) {
    const html = await readFile(join(dist, h), "utf8");
    if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) fail(`${t}: ${h} has inline script (CSP blocks it)`);
  }
  await cp(ICON_SRC, join(dist, "icons"), { recursive: true });
  return plat;
}
function fail(msg) {
  console.error("FAIL:", msg);
  process.exit(1);
}
const arg = process.argv[2];
const targets = !arg ? PLATS : [arg];
for (const t of targets) if (!PLATS.includes(t)) fail(`unknown platform: ${t}`);
for (const t of targets) {
  await buildOne(t);
  // per-platform invariants (the things that break cross-browser loads)
  const distDir = join(ROOT, "dist", t);
  const man = JSON.parse(await readFile(join(distDir, "manifest.json"), "utf8"));
  if (t === "firefox" && !man.background?.scripts) fail("firefox must use background.scripts");
  if (t !== "firefox" && !man.background?.service_worker) fail(`${t} must use background.service_worker`);
  if (t === "firefox" && !man.browser_specific_settings?.gecko?.id) fail("firefox needs gecko id");
  if (t === "safari" && man.commands?.["toggle-translate"]?.suggested_key) fail("safari ignores suggested_key");
  // every file the manifest references must exist (browser refuses to load otherwise)
  const refs = [
    man.action?.default_popup,
    man.background?.service_worker,
    ...(man.background?.scripts ?? []),
    ...(man.content_scripts ?? []).flatMap((cs) => [...(cs.js ?? []), ...(cs.css ?? [])]),
    ...Object.values(man.icons ?? {}),
    man.options_ui?.page,
  ].filter(Boolean);
  for (const rel of refs) {
    try {
      await stat(join(distDir, rel));
    } catch {
      fail(`${t}: manifest references missing file ${rel}`);
    }
  }
  console.log(`ok dist/${t} mv${man.manifest_version} (${refs.length} refs present)`);
}
console.log(targets.length > 1 ? "all platforms share identical core bundle" : "done");
