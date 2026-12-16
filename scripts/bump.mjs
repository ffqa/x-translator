// @ts-check
// Version bump: minor.patch with patch cycling 0..99, rolling over to
// minor+1.0 at 100 (0.2.99 → 0.3.0). Run by the pre-commit hook so every
// commit ships a fresh version. Source of truth: the three manifests (kept
// identical); package.json is bumped too when present.
// Usage: node scripts/bump.mjs [--print]
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FILES = ["chromium", "firefox", "safari"].map((p) => join(ROOT, "platforms", p, "manifest.json"));
const RE = /"version"\s*:\s*"(\d+)\.(\d+)\.(\d+)"/;

const versions = new Set();
for (const f of FILES) {
  const m = readFileSync(f, "utf8").match(RE);
  if (!m) {
    console.error(`no version in ${f}`);
    process.exit(1);
  }
  versions.add(`${m[1]}.${m[2]}.${m[3]}`);
}
if (versions.size !== 1) {
  console.error(`manifests disagree on version: ${[...versions].join(", ")}`);
  process.exit(1);
}
const [maj, min, pat] = [...versions][0].split(".").map(Number);
let nextMin = min;
let nextPat = pat + 1;
if (nextPat > 99) {
  nextMin += 1;
  nextPat = 0;
}
const next = `${maj}.${nextMin}.${nextPat}`;
if (process.argv.includes("--print")) {
  console.log(next);
  process.exit(0);
}
for (const f of FILES) {
  writeFileSync(f, readFileSync(f, "utf8").replace(RE, `"version":"${next}"`));
}
const pkgFile = join(ROOT, "package.json");
try {
  const pkg = JSON.parse(readFileSync(pkgFile, "utf8"));
  if (pkg.version !== next) {
    pkg.version = next;
    writeFileSync(pkgFile, JSON.stringify(pkg, null, 2) + "\n");
  }
} catch {
  /* package.json optional */
}
console.log(next);
