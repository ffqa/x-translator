// @ts-check
// Icon set integrity: every size exists, is a real RGBA PNG of the right
// dimensions, has transparent corners and a non-empty tile, and the manifests
// list exactly the set that ships. Run: node scripts/icons.mjs first if you
// change the mark; this test guards the artifacts.
import { readFileSync, readdirSync } from "node:fs";
import { inflateSync } from "node:zlib";
const dir = new URL("../platforms/shared/icons/", import.meta.url);
const SIZES = [16, 32, 48, 64, 128, 256]; // 64 is generated for other surfaces
const MANIFEST_SIZES = [16, 32, 48, 128, 256]; // the sizes browsers actually ask for
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
/** @param {Buffer} b */
function decodePng(b) {
  let p = 8;
  let width = 0;
  let height = 0;
  let colorType = 0;
  /** @type {Buffer[]} */
  const chunks = [];
  while (p < b.length) {
    const len = b.readUInt32BE(p);
    const type = b.toString("latin1", p + 4, p + 8);
    if (type === "IHDR") {
      width = b.readUInt32BE(p + 8);
      height = b.readUInt32BE(p + 12);
      colorType = b[p + 8 + 9];
    } else if (type === "IDAT") chunks.push(b.subarray(p + 8, p + 8 + len));
    p += 12 + len;
  }
  return { width, height, colorType, raw: inflateSync(Buffer.concat(chunks)) };
}
const onDisk = readdirSync(dir).filter((f) => f.endsWith(".png"));
ok(SIZES.every((s) => onDisk.includes(`${s}.png`)), `all sizes generated (${onDisk.join(",")})`);
ok(!onDisk.includes("128-old.png"), "no stale icon files");
for (const size of SIZES) {
  const info = decodePng(readFileSync(new URL(`${size}.png`, dir)));
  ok(info.width === size && info.height === size, `${size}: dimensions ${info.width}×${info.height}`);
  ok(info.colorType === 6, `${size}: RGBA`);
  const at = (/** @type {number} */ x, /** @type {number} */ y) => {
    const o = y * (size * 4 + 1) + 1 + x * 4;
    return [...info.raw.subarray(o, o + 4)];
  };
  ok(at(0, 0)[3] === 0, `${size}: corner transparent (rounded tile)`);
  ok(at(Math.floor(size / 2), Math.floor(size / 2))[3] === 255, `${size}: tile filled at centre`);
}
// Manifests must advertise the shipped set (a missing entry = blurry toolbar icon).
for (const plat of ["chromium", "firefox", "safari"]) {
  const man = JSON.parse(readFileSync(new URL(`../platforms/${plat}/manifest.json`, import.meta.url), "utf8"));
  const listed = Object.keys(man.icons ?? {}).map(Number).sort((a, b) => a - b);
  ok(listed.join(",") === MANIFEST_SIZES.join(","), `${plat}: manifest lists ${listed.join(",")}`);
  ok(Object.values(man.icons ?? {}).every((v) => String(v).startsWith("icons/")), `${plat}: icon paths under icons/`);
}
// Pages carry the favicon so tab strips match the toolbar.
for (const page of ["options", "popup"]) {
  const html = readFileSync(new URL(`../platforms/shared/${page}.html`, import.meta.url), "utf8");
  ok(/rel="icon"/.test(html), `${page}: favicon declared`);
}
process.exit(failures ? 1 : 0);
