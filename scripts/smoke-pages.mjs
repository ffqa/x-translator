// @ts-check
// Extension pages: markup and script must agree. Catches the classic breakage
// after a markup rewrite — a script addressing an id that no longer exists
// (silently nulls out a control), or localized markup left with hardcoded text.
// Run: node scripts/smoke-pages.mjs
import { readFileSync } from "node:fs";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const read = (/** @type {string} */ f) => readFileSync(new URL(`../platforms/shared/${f}`, import.meta.url), "utf8");
for (const page of ["options", "popup"]) {
  const html = read(`${page}.html`);
  const js = read(`${page}.js`);
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1]));
  const refs = new Set([...js.matchAll(/\$\("([^"]+)"\)|getElementById\("([^"]+)"\)/g)].map((m) => m[1] ?? m[2]));
  const dangling = [...refs].filter((id) => !ids.has(id));
  ok(dangling.length === 0, `${page}: every script id exists${dangling.length ? " → " + dangling.join(",") : ""}`);
  // Any CJK left in markup would stay Chinese for every other UI language;
  // language names now come from LANGS/UI_LANGS at runtime.
  const cjk = html.replace(/<style>[\s\S]*?<\/style>/g, "").match(/[\u4e00-\u9fff]/g) ?? [];
  ok(cjk.length === 0, `${page}: no hardcoded CJK text (${cjk.length})`);
  ok(!/data-i18n=""/.test(html), `${page}: no empty i18n keys`);
}
// One accent for the whole product: the icon's sky blue, never the old rose.
const optionsHtml = read("options.html");
ok(/--accent: #0ea5e9/.test(optionsHtml), "options page uses the brand accent");
ok(!/#f43f5e|#b03a4d/.test(optionsHtml), "options page has no leftover rose tint");
// The popup must offer exactly the shared target-language set.
const popupJs = read("popup.js");
ok(/LANGS/.test(popupJs), "popup builds target options from LANGS");
const optionsJs = read("options.js");
ok(/UI_LANGS/.test(optionsJs) && /LANGS/.test(optionsJs), "options builds both selects from shared lists");
ok(/applyLang\(/.test(optionsJs), "options relabels on language change");
process.exit(failures ? 1 : 0);
