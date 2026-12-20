// @ts-check
// Shared core: ZERO browser-extension APIs in here (no chrome.*, no browser.*).
// Platform shells inject adapters (translate engine, storage). DOM-only + fetch.
export { walkParagraphs, walkBlocks, hasForeign, dominantScript } from "./walker.js";
export { mountFloating } from "./floating.js";
export { renderBilingual, clearTranslations } from "./renderer.js";
export { translateTexts, parseStringArray, assertSane, engineLabel } from "./engines.js";
export { toast } from "./toast.js";
export { loadSettings, saveSettings, normalizeSettings, DEFAULTS } from "./settings.js";
export { resolveScopeRoot } from "./scope.js";
export { watchSelection, setSelectionEnabled } from "./selection.js";
export { watchInputs } from "./inputs.js";
export { openCompose } from "./compose.js";
export { createCache, cacheKey, dedupeTexts } from "./cache.js";
export { LANGS, langLabel, langShort } from "./langs.js";
export { t, setUiLang, detectUiLang, currentUiLang, UI_LANGS } from "./i18n.js";
export { isSingleWord, parseDictReply } from "./dict.js";
