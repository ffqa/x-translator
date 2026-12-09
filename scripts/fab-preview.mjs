// @ts-check
// Renders every state of the floating ball from the SAME spec that ships
// (packages/core/src/ball.js) into one SVG sheet, so a tweak can be eyeballed
// before it goes out. No browser needed: SVG is readable/viewable directly and
// converts to PNG anywhere with any renderer.
// Run: node scripts/fab-preview.mjs [out.svg]
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BALL, FAB_PATHS, FAB_VIEWBOX } from "../packages/core/src/ball.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2] ?? join(ROOT, "dist", "fab-preview.svg");
const C = BALL.color;

/** One ball. Docked shapes get a flat side; the disc stays a full circle.
 * The plate's drop shadow is drawn too — without it a pale plate on a white
 * page looks like it has no padding at all, which is the bug this sheet found. */
function ball({ size, discR, icon, plate, disc, ink, dock = "", opacity = 1, x = 0, y = 0 }) {
  const r = size / 2;
  const shape =
    dock === "right"
      ? `M${x + size},${y} H${x + r} A${r},${r} 0 0 0 ${x + r},${y + size} H${x + size} Z`
      : dock === "left"
        ? `M${x},${y} H${x + r} A${r},${r} 0 0 1 ${x + r},${y + size} H${x} Z`
        : "";
  // docked balls cast their shadow inward only (a shadow on the border side
  // draws a seam and breaks the "attached" look)
  const shadow = dock === "right" ? "url(#shLeft)" : dock === "left" ? "url(#shRight)" : "url(#sh)";
  const body = shape
    ? `<path d="${shape}" fill="${plate}" filter="${shadow}"/>`
    : `<circle cx="${x + r}" cy="${y + r}" r="${r}" fill="${plate}" filter="${shadow}"/>`;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const marks = FAB_PATHS.map((d) => `<path d="${d}"/>`).join("");
  return (
    `<g opacity="${opacity}">` +
    body +
    `<circle cx="${cx}" cy="${cy}" r="${discR}" fill="${disc}"/>` +
    `<svg x="${cx - icon / 2}" y="${cy - icon / 2}" width="${icon}" height="${icon}" viewBox="${FAB_VIEWBOX}" ` +
    `fill="none" stroke="${ink}" stroke-width="${BALL.normal.stroke}" stroke-linecap="round" stroke-linejoin="round">${marks}</svg>` +
    `</g>`
  );
}

const N = BALL.normal;
const S = BALL.small;
const cell = 132;
const COLS = 4;
const padTop = 46;
const rowH = 116;
/** @type {string[]} */
const cells = [];
/** @type {string[]} */
const labels = [];
/** @type {string[]} */
const rules = []; // page-border lines that make docking read as "attached"
const add = (/** @type {string} */ label, /** @type {string} */ svg, /** @type {string} */ [side] = "") => {
  const i = cells.length;
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const x = 18 + col * cell;
  const y = padTop + row * rowH;
  cells.push(`<g transform="translate(${x},${y})">${svg}</g>`);
  labels.push(
    `<text x="${x + N.size / 2}" y="${y + N.size + 26}" text-anchor="middle" font-size="11" fill="#6b7280">${label}</text>`,
  );
  if (side === "right") {
    const edge = x + (cell - N.size) / 2 + N.size;
    rules.push(`<line x1="${edge}" y1="${y - 14}" x2="${edge}" y2="${y + N.size + 14}" stroke="#94a3b8" stroke-width="1.5"/>`);
  }
  if (side === "left") {
    const edge = x + (cell - N.size) / 2;
    rules.push(`<line x1="${edge}" y1="${y - 14}" x2="${edge}" y2="${y + N.size + 14}" stroke="#94a3b8" stroke-width="1.5"/>`);
  }
};
const mid = cell / 2 - N.size / 2;
const m = (/** @type {string} */ s) => `<g transform="translate(${mid},0)">${s}</g>`;

add("idle", m(ball({ ...N, plate: C.plate, disc: C.disc, ink: "#fff", opacity: BALL.opacity })));
add("hover / active-full", m(ball({ ...N, plate: C.plate, disc: C.disc, ink: "#fff" })));
add("active", m(ball({ ...N, plate: C.plate, disc: C.active, ink: "#fff" })));
add("error", m(ball({ ...N, plate: C.plate, disc: C.err, ink: "#fff" })));
add("compact", m(ball({ ...S, plate: C.plate, disc: C.disc, ink: "#fff" })));
add("dock right", ball({ ...N, plate: C.plate, disc: C.disc, ink: "#fff", dock: "right" }), "right");
add("dock left", ball({ ...N, plate: C.plate, disc: C.disc, ink: "#fff", dock: "left" }), "left");

// Dark-page swatch sits behind its own cell so the dark state is judged on the
// background it is actually used on.
const darkIndex = cells.length;
add("dark page", m(ball({ ...N, plate: C.darkPlate, disc: C.darkDisc, ink: C.darkInk })));
const darkX = 18 + (darkIndex % COLS) * cell + mid;
const darkY = padTop + Math.floor(darkIndex / COLS) * rowH;
const width = 18 * 2 + COLS * cell;
const height = padTop + Math.ceil(cells.length / COLS) * rowH;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + 10}" viewBox="0 0 ${width} ${height + 10}">
  <defs>
    <filter id="sh" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="0" dy="1" stdDeviation="2" flood-opacity="0.2"/>
    </filter>
    <filter id="shLeft" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="-3" dy="0" stdDeviation="2" flood-opacity="0.25"/>
    </filter>
    <filter id="shRight" x="-40%" y="-40%" width="180%" height="180%">
      <feDropShadow dx="3" dy="0" stdDeviation="2" flood-opacity="0.25"/>
    </filter>
  </defs>
  <rect width="${width}" height="${height + 10}" fill="#fff"/>
  <rect x="${darkX - mid - 6}" y="${darkY - 20}" width="${cell + 12}" height="${N.size + 58}" rx="10" fill="#16181d"/>
  <text x="18" y="24" font-size="12" fill="#374151" font-family="system-ui">XLT ball — generated from packages/core/src/ball.js (size ${N.size}, disc ${N.discR * 2}, icon ${N.icon}, gap ${BALL.gap}, opacity ${BALL.opacity})</text>
  ${rules.join("\n  ")}
  ${cells.join("\n  ")}
  ${labels.join("\n  ")}
</svg>
`;
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, svg);
console.log("wrote", OUT);
