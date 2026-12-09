// @ts-check
// Single source of truth for target languages. Used by: selection tabs,
// input-box select, floating-ball submenu, popup, options page.
// `short` = compact tab label (简 / 繁 / EN / JP …) so 7 tabs fit one row.
// `label` = full native name for selects and menus.
// (popup/options markup is static HTML — keep it in sync manually.)
export const LANGS = [
  ["zh-CN", "简体中文", "简"],
  ["zh-TW", "繁體中文", "繁"],
  ["en", "English", "EN"],
  ["ja", "日本語", "JP"],
  ["ko", "한국어", "KO"],
  ["fr", "Français", "FR"],
  ["de", "Deutsch", "DE"],
];
/** @param {string} code */
export function langLabel(code) {
  return LANGS.find(([c]) => c === code)?.[1] ?? code;
}
/** Compact tab label. @param {string} code */
export function langShort(code) {
  const row = LANGS.find(([c]) => c === code);
  return row ? row[2] : code;
}
