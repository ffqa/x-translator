// @ts-check
// Shared core: ZERO browser-extension APIs in here (no chrome.*, no browser.*).
// Platform shells inject adapters (translate engine, storage). DOM-only + fetch.
export { walkParagraphs, walkBlocks, hasForeign, dominantScript } from "./walker.js";
export { mountFloating, avoidBall } from "./floating.js";
export { renderBilingual, clearTranslations } from "./renderer.js";
export { translateTexts, freeTranslate, freeMyMemoryTranslate, byokTranslate, parseStringArray, parseStrictArray, assertSane, engineLabel, cooledDown, clearCooldowns } from "./engines.js";
export { toast } from "./toast.js";
export { loadSettings, saveSettings, normalizeSettings, DEFAULTS, GATEWAY } from "./settings.js";
export { resolveScopeRoot, detectContentRoot } from "./scope.js";
export { watchSelection, setSelectionEnabled, LANG_TABS } from "./selection.js";
export { watchInputs } from "./inputs.js";
export { openCompose, closeCompose } from "./compose.js";
export { createCache, cacheKey, dedupeTexts } from "./cache.js";
export { LANGS, langLabel, langShort } from "./langs.js";
export { t, setUiLang, detectUiLang, currentUiLang, UI_LANGS } from "./i18n.js";
export { isSingleWord, parseDictReply } from "./dict.js";
