// @ts-check
// Single source of truth for the floating ball: geometry, colours and paint.
// `floating.js` builds the shadow-DOM CSS from here, and
// `scripts/fab-preview.mjs` draws the SAME spec as SVG — so what you preview is
// what ships, and a tweak is one number in one place.
/** @typedef {{ size: number, discR: number, icon: number, stroke: number }} BallShape */
export const BALL = {
  /** @type {BallShape} */
  normal: { size: 36, discR: 14, icon: 15, stroke: 2.9 },
  /** @type {BallShape} */
  small: { size: 30, discR: 11, icon: 11, stroke: 2.9 },
  /** plate keeps this many px off the border when docked (0 = flat side on it) */
  gap: 0,
  /** rest opacity; hover/active/error go to 1 */
  opacity: 0.72,
  color: {
    disc: "#0ea5e9",
    plate: "#f3f4f6", // very light grey: white padding is invisible on white pages
    active: "#0369a1",
    err: "#dc2626",
    darkDisc: "#0b1220",
    darkPlate: "#1b2029",
    darkInk: "#38bdf8",
  },
};
/** The mark, in a 24-unit box: two arrows (language exchange). */
export const FAB_PATHS = [
  "M5.6 8.6h9.8",
  "M18.2 8.6l-3-3M18.2 8.6l-3 3",
  "M18.4 15.4H8.6",
  "M5.8 15.4l3-3M5.8 15.4l3 3",
];
/** Cropped to the mark's own bounds so the icon fills its box. */
export const FAB_VIEWBOX = "4.2 4.2 15.6 15.6";
/** Markup for the ball's mark. @param {string} [stroke] */
export function fabIconSvg(stroke = "currentColor") {
  return `<svg viewBox="${FAB_VIEWBOX}" fill="none" stroke="${stroke}" stroke-width="${BALL.normal.stroke}" stroke-linecap="round" stroke-linejoin="round">${FAB_PATHS.map(
    (d) => `<path d="${d}"/>`,
  ).join("")}</svg>`;
}
/** CSS rules for the ball, as an array of shadow-DOM declarations. */
export function ballCss() {
  const n = BALL.normal;
  const s = BALL.small;
  const { disc, plate, active, err, darkDisc, darkPlate } = BALL.color;
  return [
    // ONE element, one shape. The plate is the button; the icon disc is painted
    // into it as a radial gradient (no nested layer that can drift out of
    // alignment). Docking only swaps which side is flat and which way the shadow
    // falls, so the left edge is the exact mirror of the right.
    `.fab{position:fixed;z-index:2147483647;width:${n.size}px;height:${n.size}px;border-radius:50%;`,
    `--r:${n.discR}px;--c:${disc};--p:${plate};`,
    "border:none;cursor:pointer;padding:0;color:#fff;",
    "background:radial-gradient(circle at 50% 50%,var(--c) 0 calc(var(--r) - 1px),var(--p) var(--r));",
    "box-shadow:0 1px 5px rgba(0,0,0,.18);",
    "display:flex;align-items:center;justify-content:center;",
    "font-family:system-ui,sans-serif;touch-action:none;user-select:none;",
    `opacity:${BALL.opacity};transition:opacity .18s}`,
    // semi-transparent at rest so it never shouts from a page corner
    ".fab:hover,.fab.active,.fab.err{opacity:1}",
    `.fab svg{width:${n.icon}px;height:${n.icon}px;display:block}`,
    `.fab.small{width:${s.size}px;height:${s.size}px;--r:${s.discR}px}`,
    `.fab.small svg{width:${s.icon}px;height:${s.icon}px}`,
    // Docked: flat side ON the border, shadow cast inward only — a shadow on the
    // border side would draw a seam and break the connection.
    ".fab.dock-r{border-radius:50% 0 0 50%;box-shadow:-3px 0 8px -2px rgba(0,0,0,.25)}",
    ".fab.dock-l{border-radius:0 50% 50% 0;box-shadow:3px 0 8px -2px rgba(0,0,0,.25)}",
    `.fab.dark{--c:${darkDisc};--p:${darkPlate};color:#38bdf8}`,
    `.fab.active{--c:${active}}`,
    `.fab.err{--c:${err}}`,
    ".fab.drag{opacity:.9}",
  ];
}
/** Docked corner radii, derived from the dock side (never hand-written). */
export function dockRadius(side) {
  return side === "right" ? "50% 0 0 50%" : "0 50% 50% 0";
}
