// @ts-check
// Generates the extension icon set from one vector definition, so every size is
// crisp and the set is reproducible (no hand-edited binaries, no font/OS
// dependency at build time).
// Mark: rounded-square tile in the in-app sky accent + a white double arrow
// (language exchange). Arrows stay legible at 16px, unlike a CJK glyph, and are
// language-neutral — the UI itself ships in 7 languages.
// Run: node scripts/icons.mjs
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, "platforms", "shared", "icons");
const TOP = [14, 165, 233]; // #0ea5e9
const BOT = [2, 132, 199]; // #0284c7 — a gradient keeps the tile from going flat
const WHITE = [255, 255, 255];

/** @param {number} px @param {number} py @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r */
function inRoundRect(px, py, x, y, w, h, r) {
  if (px < x || py < y || px > x + w || py > y + h) return false;
  const cx = Math.min(Math.max(px, x + r), x + w - r);
  const cy = Math.min(Math.max(py, y + r), y + h - r);
  return (px - cx) ** 2 + (py - cy) ** 2 <= r * r;
}
/** Capsule = every point within `hw` of the segment (round caps, round joins —
 * exactly how a stroked line with lineCap/lineJoin round renders).
 * @param {number} px @param {number} py @param {number[]} seg [x1,y1,x2,y2,halfWidth] */
function inCapsule(px, py, [x1, y1, x2, y2, hw]) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  let t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = x1 + t * dx;
  const qy = y1 + t * dy;
  return (px - qx) ** 2 + (py - qy) ** 2 <= hw * hw;
}
// Glyph geometry in the 128×128 definition space.
const STROKE = 6.2; // half width
/** @type {number[][]} */
const ARROWS = [
  // top arrow → (shaft, then two head arms meeting at the tip)
  [30, 46, 84, 46, STROKE],
  [97, 46, 82, 31, STROKE],
  [97, 46, 82, 61, STROKE],
  // bottom arrow ←
  [98, 82, 44, 82, STROKE],
  [31, 82, 46, 67, STROKE],
  [31, 82, 46, 97, STROKE],
];
/**
 * Render one size with 4×4 supersampling, then box-downsample for exact
 * anti-aliasing of flat shapes.
 * @param {number} size
 */
function render(size) {
  const SS = 4;
  const N = size * SS;
  const U = N / 128;
  const buf = new Float64Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    const g = y / N;
    const bg = [0, 1, 2].map((i) => TOP[i] + (BOT[i] - TOP[i]) * g);
    for (let x = 0; x < N; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      if (!inRoundRect(px, py, 0, 0, N, N, 26 * U)) continue; // transparent corner
      const o = (y * N + x) * 4;
      let on = false;
      for (const a of ARROWS) {
        if (inCapsule(px, py, [a[0] * U, a[1] * U, a[2] * U, a[3] * U, a[4] * U])) {
          on = true;
          break;
        }
      }
      const c = on ? WHITE : bg;
      buf[o] = c[0];
      buf[o + 1] = c[1];
      buf[o + 2] = c[2];
      buf[o + 3] = 255;
    }
  }
  const out = new Float64Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let a = 0;
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const o = ((y * SS + sy) * N + (x * SS + sx)) * 4;
          a += buf[o + 3];
          r += buf[o];
          g += buf[o + 1];
          b += buf[o + 2];
        }
      }
      const n = SS * SS;
      const o = (y * size + x) * 4;
      if (a === 0) continue;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = a / n;
    }
  }
  return out;
}
const TABLE = new Int32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  TABLE[n] = c;
}
/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** Minimal RGBA PNG writer. @param {Float64Array} px @param {number} size */
function png(px, size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    raw[row] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4;
      const r = row + 1 + x * 4;
      raw[r] = Math.round(px[o]);
      raw[r + 1] = Math.round(px[o + 1]);
      raw[r + 2] = Math.round(px[o + 2]);
      raw[r + 3] = Math.round(px[o + 3]);
    }
  }
  /** @param {string} type @param {Buffer} data */
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
mkdirSync(OUT, { recursive: true });
for (const size of [16, 32, 48, 64, 128, 256]) {
  writeFileSync(join(OUT, `${size}.png`), png(render(size), size));
}
console.log("icons:", [16, 32, 48, 64, 128, 256].join(", "), "→", OUT);
