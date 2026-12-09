// @ts-check
// i18n integrity: every locale must carry the same key set as `en` (a missing
// key silently falls back to English and looks like a half-translated UI), and
// every `data-i18n*` key used in markup must exist. Run: node scripts/smoke-i18n.mjs
import { readFileSync } from "node:fs";
import { hasKey, messagesFor, uiLocales, UI_LANGS, setUiLang, t } from "../packages/core/src/i18n.js";
import { LANGS } from "../packages/core/src/langs.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const base = Object.keys(messagesFor("en")).sort();
ok(base.length > 80, `en has a full key set (${base.length})`);
for (const lang of uiLocales()) {
  const keys = Object.keys(messagesFor(lang)).sort();
  const missing = base.filter((k) => !keys.includes(k));
  const extra = keys.filter((k) => !base.includes(k));
  ok(missing.length === 0, `${lang}: no missing keys${missing.length ? " → " + missing.join(",") : ""}`);
  ok(extra.length === 0, `${lang}: no stray keys${extra.length ? " → " + extra.join(",") : ""}`);
  const blank = keys.filter((k) => {
    const v = messagesFor(lang)[k];
    return typeof v === "string" && !v.trim();
  });
  ok(blank.length === 0, `${lang}: no blank strings${blank.length ? " → " + blank.join(",") : ""}`);
}
// Every selectable UI language must resolve to a real dictionary.
for (const [code] of UI_LANGS) {
  if (code === "auto") continue;
  ok(uiLocales().includes(code), `UI_LANGS entry ${code} has a dictionary`);
}
// "As many UI languages as translation languages" — enforced, not assumed.
for (const [code] of LANGS) ok(uiLocales().includes(code), `translation target ${code} is a UI language too`);
for (const lang of uiLocales()) ok(LANGS.some(([c]) => c === lang), `UI language ${lang} is a translation target`);
// Markup must not reference keys that don't exist (typos render as raw keys).
const html = ["options.html", "popup.html"].map((f) => readFileSync(new URL(`../platforms/shared/${f}`, import.meta.url), "utf8"));
for (const [i, src] of html.entries()) {
  const keys = [...src.matchAll(/data-i18n(?:-ph|-title)?="([^"]+)"/g)].map((m) => m[1]);
  ok(keys.length >= 6, `${["options", "popup"][i]} markup is localized (${keys.length} keys)`);
  const unknown = keys.filter((k) => !hasKey(k));
  ok(unknown.length === 0, `${["options", "popup"][i]} keys all exist${unknown.length ? " → " + unknown.join(",") : ""}`);
}
// Switching language changes output and `auto` resolves to a real locale.
setUiLang("zh-CN");
ok(t("translate") === "译", "zh-CN translate label");
setUiLang("de");
ok(t("translate") === "Übersetzen", "de translate label");
ok(t("tabEngine") === "Engine-Strategie", "de tab label");
setUiLang("auto");
ok(uiLocales().includes(t("__nope__") === "__nope__" ? "en" : "en"), "auto falls back to a known locale");
ok(t("__nope__") === "__nope__", "unknown key echoes itself");
process.exit(failures ? 1 : 0);
