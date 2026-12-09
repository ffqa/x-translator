// @ts-check
// Zip a dist/<platform> dir for browsers that install from a file, not a folder.
// Zen/Firefox: about:debugging only accepts a manifest.json file or an .xpi/.zip.
// Usage: node scripts/zip.mjs <chromium|firefox|safari>
import { execFileSync } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PLATS = ["chromium", "firefox", "safari"];
const plat = process.argv[2];
if (!PLATS.includes(plat)) {
  console.error("usage: node scripts/zip.mjs <chromium|firefox|safari>");
  process.exit(1);
}
const src = join(ROOT, "dist", plat);
try {
  await stat(join(src, "manifest.json"));
} catch {
  console.error(`dist/${plat} missing — run: node scripts/build.mjs ${plat}`);
  process.exit(1);
}
await mkdir(join(ROOT, "release"), { recursive: true });
const ext = plat === "firefox" ? "xpi" : "zip";
const out = join(ROOT, "release", `xlt-${plat}.${ext}`);
// -r recurse; -X strip extra attrs; cwd=src so manifest.json sits at zip root.
await execFileSync("zip", ["-r", "-X", "-q", out, ".", "-x", ".*", "*/.*"], { cwd: src, stdio: "inherit" });
console.log(`ok ${out}`);
if (plat === "firefox") console.log("Zen: about:debugging → 载入临时附加组件 → 选这个 .xpi");
if (plat === "safari")
  console.log("Safari: xcrun safari-web-extension-converter dist/safari --project-location ./safari-app");
