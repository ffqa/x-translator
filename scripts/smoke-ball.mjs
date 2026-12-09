// @ts-check
// Ball spec integrity: the shipping CSS must be generated from ball.js, and the
// preview must read the same object — otherwise "what you preview is what
// ships" quietly stops being true and someone tweaks a number in two places.
// Run: node scripts/smoke-ball.mjs
import { readFileSync } from "node:fs";
import { BALL, ballCss, dockRadius, FAB_PATHS, FAB_VIEWBOX } from "../packages/core/src/ball.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const css = ballCss().join("");
const floating = readFileSync(new URL("../packages/core/src/floating.js", import.meta.url), "utf8");
ok(floating.includes("...ballCss()"), "floating builds its CSS from ballCss()");
ok(!/\.fab\{position:fixed;z-index:2147483647;width:/.test(floating), "no hand-written .fab rule left in floating");
ok(!/50% 0 0 50%/.test(floating), "dock radii are not duplicated outside ball.js");
// every spec number has to show up in the generated CSS
for (const [label, s] of /** @type {[string, typeof BALL.normal][]} */ ([
  ["normal", BALL.normal],
  ["small", BALL.small],
])) {
  ok(css.includes(`${s.size}px`), `${label}: plate size ${s.size} in CSS`);
  ok(css.includes(`--r:${s.discR}px`), `${label}: disc radius ${s.discR} in CSS`);
  ok(css.includes(`${s.icon}px`), `${label}: icon size ${s.icon} in CSS`);
}
ok(css.includes(`opacity:${BALL.opacity}`), "rest opacity comes from the spec");
for (const key of /** @type {const} */ (["disc", "plate", "active", "err", "darkDisc", "darkPlate"])) {
  ok(css.includes(BALL.color[key]), `colour ${key} is painted from the spec`);
}
// plate = disc + 2 × padding, and docking must not change the disc size
ok(BALL.normal.size > BALL.normal.discR * 2, "plate leaves padding around the disc");
// A pure-white plate is invisible on white pages, so the padding reads as none
// (the preview sheet caught exactly this). The plate must be slightly tinted.
ok(!/^#f{3,6}$/i.test(BALL.color.plate), "plate is tinted, not pure white, so the padding shows");
ok(BALL.color.plate !== BALL.color.darkPlate, "dark pages use their own plate colour");
ok(BALL.normal.icon < BALL.normal.discR * 2, "mark sits inside the disc");
ok(BALL.small.size < BALL.normal.size && BALL.small.discR < BALL.normal.discR, "compact is smaller in both layers");
// mirrors, not two hand-tuned corners
ok(dockRadius("right") === "50% 0 0 50%" && dockRadius("left") === "0 50% 50% 0", "dock radii mirror each other");
ok(css.includes(dockRadius("right")) && css.includes(dockRadius("left")), "generated CSS uses both dock radii");
// the mark itself
ok(FAB_PATHS.length === 4, "mark is the two-arrow glyph");
ok(/^[\d. ]+$/.test(FAB_VIEWBOX), "mark viewBox is the cropped bounds");
// preview must render from this module, not a copy
const preview = readFileSync(new URL("./fab-preview.mjs", import.meta.url), "utf8");
ok(preview.includes('from "../packages/core/src/ball.js"'), "preview imports the shipping spec");
ok(preview.includes("BALL.normal") && preview.includes("BALL.small"), "preview draws both sizes");
process.exit(failures ? 1 : 0);
