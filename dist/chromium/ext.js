// @ts-check
// Runtime shim: chrome.* on Chromium/Safari, browser.* on Zen/Firefox.
// Core never imports this? It does — but only via platform bundles, never raw DOM code.
// @ts-ignore
const g = globalThis;
export const ext = g.browser ?? g.chrome;
export const isFirefox = typeof g.browser !== "undefined";
/** storage.local promise wrapper (callback form on Chromium, promise on Firefox) */
export function storageGet(keys) {
  if (!ext?.storage?.local) return Promise.resolve(keys && typeof keys === "object" ? { ...keys } : {});
  if (isFirefox) return ext.storage.local.get(keys);
  return new Promise((resolve) => ext.storage.local.get(keys, resolve));
}
export function storageSet(obj) {
  if (!ext?.storage?.local) return Promise.resolve();
  if (isFirefox) return ext.storage.local.set(obj);
  return new Promise((resolve) => ext.storage.local.set(obj, resolve));
}
/**
 * Ask the background worker to translate (network must live there:
 * page CSP can block fetch from content scripts; background uses our own CSP).
 * Chrome MV3 and Firefox both support the promise form of sendMessage.
 * @param {string[]} texts @param {string} [target] per-request override (else settings default)
 * @param {string} [src] 2-letter page source lang (enables mymemory)
 * @returns {Promise<{ texts: string[], engine: string }>}
 */
export async function requestTranslate(texts, target, src) {
  if (!ext?.runtime?.sendMessage) throw new Error("extension runtime unavailable");
  const res = await ext.runtime.sendMessage({ type: "xlt:translate", texts: texts.slice(0, 50), target, src });
  if (!res || !res.ok) throw new Error((res && res.error) || "translate failed");
  return { texts: res.texts, engine: res.engine || "?" };
}
/**
 * Structured dictionary entry for a single word (phonetic + senses + examples).
 * Returns null when unavailable so callers can fall back to a plain translation.
 * @param {string} word @param {string} [target]
 * @returns {Promise<{ word: string, phonetic: string, pos: string, senses: string[], examples: {src: string, dst: string}[] } | null>}
 */
export async function requestDict(word, target) {
  if (!ext?.runtime?.sendMessage) return null;
  try {
    const res = await ext.runtime.sendMessage({ type: "xlt:dict", text: word, target });
    return res && res.ok && res.dict ? res.dict : null;
  } catch {
    return null;
  }
}
/**
 * The page is already in the target language: translating it would burn
 * requests to get the same text back. Region-aware: a bare "zh" page skipped
 * for zh-CN, but zh-CN → zh-TW is a real conversion and still runs.
 * @param {string} pageFull document.documentElement.lang, e.g. "en-US"
 * @param {string} target settings target, e.g. "zh-CN"
 */
export function isSameTarget(pageFull, target) {
  const norm = String(pageFull || "").toLowerCase().replace(/_/g, "-");
  const t = String(target || "").toLowerCase();
  if (!norm || !t) return false;
  if (norm === t) return true;
  const [pl, pr] = norm.split("-");
  const [tl, tr] = t.split("-");
  if (pl !== tl) return false;
  // only a region-vs-region mismatch is a real conversion (zh-CN → zh-TW)
  return !pr || !tr || pr === tr;
}
/** Page source lang for engines that can't auto-detect (mymemory). */
export function pageLang() {
  if (typeof document === "undefined") return "";
  const m = /^([a-z]{2})/i.exec(document.documentElement?.lang || "");
  return m ? m[1].toLowerCase() : "";
}
