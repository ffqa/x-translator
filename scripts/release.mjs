// @ts-check
// One-shot release: guarantees the tag, the committed version and the
// attached store packages all agree.
//   node scripts/release.mjs ["release notes text"]
// Steps: verify clean tree → rebuild dist + zips → commit asset refresh with
// --no-verify (so the pre-commit version bump cannot drift away from the
// tag) → tag v<version> → push main+tag to BOTH remotes → gh release create.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const sh = (cmd, args, opts = {}) =>
  String(execFileSync(cmd, args, { cwd: ROOT, stdio: opts.quiet ? "pipe" : "inherit", ...opts }) ?? "");

const ver = JSON.parse(readFileSync(join(ROOT, "platforms/chromium/manifest.json"), "utf8")).version;
const tag = "v" + ver;
const files = ["release/xlt-chromium.zip", "release/xlt-firefox.xpi", "release/xlt-safari.zip"];

// 1. clean tree (a dirty tree means something else is mid-flight)
if (sh("git", ["status", "--porcelain"], { quiet: true }).trim()) {
  console.error("release: working tree is not clean — commit first");
  process.exit(1);
}
// 2. tag must not exist yet (local or github)
try {
  sh("git", ["rev-parse", "-q", "--verify", `refs/tags/${tag}`], { quiet: true });
  console.error(`release: tag ${tag} already exists`);
  process.exit(1);
} catch {
  /* does not exist: good */
}
if (sh("git", ["ls-remote", "github", `refs/tags/${tag}`], { quiet: true }).trim()) {
  console.error(`release: ${tag} already exists on github`);
  process.exit(1);
}

// 3. rebuild dist + packages, commit them WITHOUT the pre-commit version bump
sh("node", ["scripts/build.mjs"], { quiet: true });
for (const p of ["chromium", "firefox", "safari"]) sh("node", ["scripts/zip.mjs", p], { quiet: true });
sh("git", ["add", "dist", "release", "platforms"]);
if (sh("git", ["status", "--porcelain"], { quiet: true }).trim()) {
  sh("git", ["commit", "--no-verify", "-qm", `release: packages at ${tag}`]);
}
// sanity: committed manifest version still equals the tag
const headVer = JSON.parse(sh("git", ["show", "HEAD:platforms/chromium/manifest.json"], { quiet: true })).version;
if (headVer !== ver) {
  console.error(`release: HEAD version ${headVer} != tag version ${ver}`);
  process.exit(1);
}

// 4. tag + push both remotes
sh("git", ["tag", tag]);
for (const r of ["origin", "github"]) {
  sh("git", ["push", "-q", r, "main"]);
  sh("git", ["push", "-q", r, tag]);
}

// 5. GitHub release with the store packages attached
const notes = process.argv[2] || `v${ver} — packages rebuilt at this tag (version and tag aligned).`;
sh("gh", ["release", "create", tag, "--title", tag, "--notes", notes, ...files]);
console.log(`released ${tag}`);
