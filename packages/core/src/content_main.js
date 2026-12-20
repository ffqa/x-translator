// @ts-check
// Shared content script, identical bundle shipped to all three platforms.
// Entries: page FAB (full/content scope), selection bubble, input-box button,
// popup + shortcut messages. Network always goes through background (page CSP!).
// Display contract (bilingual, immersive-style): each translated paragraph is
// injected DIRECTLY BELOW its original (renderer.renderBilingual), never in a
// separate panel — paragraph-to-paragraph comparison is the whole point.
import { walkParagraphs, walkBlocks, hasForeign, dominantScript, renderBilingual, clearTranslations } from "./index.js";
import { mountFloating } from "./floating.js";
import { toast } from "./toast.js";
import { setUiLang, t } from "./i18n.js";
import { engineLabel } from "./engines.js";
import { watchSelection, setSelectionEnabled } from "./selection.js";
import { watchInputs } from "./inputs.js";
import { resolveScopeRoot } from "./scope.js";
import { ext, pageLang, requestTranslate, storageSet } from "./ext.js";
import { loadSettings } from "./settings.js";
let on = false;
let scope = "content";
let runGen = 0; // every enable() owns a generation; disable() retires it
/** @type {MutationObserver | null} */
let observer = null;
let watchTimer = 0;
/** Translate paragraphs that appear later: SPA routes, infinite scroll,
 * virtualized feeds (X, Reddit). Debounced; capped per pass; stops with the run. */
/** resolveScopeRoot re-scans the document; cache it per scope so the live
 * re-walk (every 600ms on a busy feed) does not re-run the largest-text scan. */
let rootCache = { scope: "", root: null };
function scopeRoot() {
  if (rootCache.scope !== scope) {
    try {
      rootCache = { scope, root: resolveScopeRoot(scope) };
    } catch {
      return null;
    }
  }
  return rootCache.root;
}
function watchNew(gen) {
  stopWatch();
  if (typeof MutationObserver !== "function") return;
  let root;
  try {
    root = resolveScopeRoot(scope);
  } catch {
    return;
  }
  const mo = new MutationObserver(() => {
    if (!on || gen !== runGen) {
      stopWatch();
      return;
    }
    clearTimeout(watchTimer);
    watchTimer = setTimeout(() => void translateNew(gen), 600);
    if (watchTimer && typeof watchTimer.unref === "function") watchTimer.unref();
  });
  mo.observe(root, { childList: true, subtree: true });
  observer = mo;
}
function stopWatch() {
  observer?.disconnect();
  observer = null;
  clearTimeout(watchTimer);
  watchTimer = 0;
}
/** @param {number} gen */
async function translateNew(gen) {
  if (!on || gen !== runGen) return;
  let els;
  try {
    els = walkParagraphs(scopeRoot() ?? document.body);
  } catch {
    return;
  }
  if (!els.length) return;
  els = els.slice(0, 40); // a feed that keeps injecting must not lock the tab
  for (let i = 0; i < els.length; i += 10) {
    if (!on || gen !== runGen) return;
    const batch = els.slice(i, i + 10);
    const texts = batch.map((b) => b.text);
    try {
      const { texts: out } = await requestTranslate(texts, undefined, pageLang());
      if (!on || gen !== runGen) return;
      batch.forEach((b, k) => renderBilingual(b.el, out[k] ?? ""));
    } catch {
      return; // background loads stay quiet: no toast spam
    }
  }
  if (els.length === 40) setTimeout(() => void translateNew(gen), 0);
}
/** @type {{ unmount: () => void, error: (msg: string) => void, refresh: () => void } | null} */
let fab = null;
/** Script family of a target language code (for the content-language check).
 * @param {string} code @returns {"zh"|"ja"|"ko"|"latin"} */
function targetScript(code) {
  const base = String(code || "").split("-")[0].toLowerCase();
  if (base === "zh") return "zh";
  if (base === "ja") return "ja";
  if (base === "ko") return "ko";
  return "latin"; // en / fr / de
}
async function enable() {
  const gen = ++runGen;
  on = true;
  // The document's lang attribute is a weak signal (x.com declares zh-CN
  // while most posts are English). Decide from what will actually be
  // translated: sample the blocks themselves, any script, unfiltered.
  let target = "zh-CN";
  try {
    target = (await loadSettings()).target || "zh-CN";
  } catch {
    /* defaults stand */
  }
  let blocks = [];
  try {
    blocks = walkBlocks(scopeRoot() ?? document.body);
  } catch {
    on = false;
    return;
  }
  if (!blocks.length) {
    on = false;
    fab?.error(t("noContent"));
    toast(t("noContent"), "err");
    return;
  }
  const sample = blocks.slice(0, 24).map((b) => b.text).join(" ").slice(0, 1200);
  if (dominantScript(sample) === targetScript(target)) {
    on = false;
    fab?.error(t("alreadyTarget"));
    toast(t("alreadyTarget"), "info", 2000);
    return;
  }
  const els = blocks.filter((b) => hasForeign(b.text));
  if (!els.length) {
    on = false;
    fab?.error(t("noContent"));
    toast(t("noContent"), "err");
    return;
  }
  toast(t("translating"), "info", 2000);
  let done = 0;
  let lastErr = "";
  let lastEngine = "?";
  const t0 = Date.now();
  for (let i = 0; i < els.length; i += 10) {
    if (!on || gen !== runGen) break;
    const batch = els.slice(i, i + 10);
    const texts = batch.map((b) => b.text);
    try {
      const { texts: out, engine } = await requestTranslate(texts, undefined, pageLang());
      // A toggle-off/on cycle in mid-flight retires this loop: the newer run
      // owns the DOM, so rendering here would stack twins under each paragraph.
      if (!on || gen !== runGen) break;
      batch.forEach((b, k) => renderBilingual(b.el, out[k] ?? ""));
      done += batch.length;
      lastEngine = engine; // receipt written ONCE after the loop
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
      break;
    }
  }
  if (gen !== runGen) return; // retired mid-flight: the newer run reports
  if (!done) {
    on = false; // nothing rendered: revert so next click retries instead of clearing
    clearTranslations();
    storageSet({ "xlt.last": { engine: "—", error: lastErr || "translate failed", at: Date.now(), n: 0 } }).catch(() => {});
    fab?.error(lastErr || "translate failed");
    toast(t("failed") + (lastErr || "translate failed"), "err");
  } else {
    // last-run receipt: options page shows which engine actually ran
    storageSet({ "xlt.last": { engine: lastEngine, ms: Date.now() - t0, at: Date.now(), n: done } }).catch(() => {});
    toast(t("doneN", done, engineLabel(lastEngine)), "ok");
    watchNew(gen); // keep translating what the feed loads next
  }
}
function disable() {
  stopWatch();
  runGen++; // invalidate in-flight batches even if the user re-enables instantly
  on = false;
  clearTranslations();
  toast(t("restored"), "info", 1500);
}
function toggle() {
  if (on) disable();
  else void enable();
}
function boot() {
  watchSelection();
  watchInputs();
  fab = mountFloating({ onToggle: toggle, isActive: () => on });
}
loadSettings()
  .then((s) => {
    setUiLang(s.uiLang);
    if (s.scope === "full" || s.scope === "content") scope = s.scope;
    setSelectionEnabled(s.fab?.selection !== false);
  })
  .catch(() => {});
// popup / options / floating menu write the same storage: stay in sync live.
ext?.storage?.onChanged?.addListener?.((changes, area) => {
  if (area !== "local" || typeof changes !== "object" || !changes) return;
  if (changes.scope && (changes.scope.newValue === "full" || changes.scope.newValue === "content")) {
    scope = changes.scope.newValue;
  }
  if (changes.uiLang && typeof changes.uiLang.newValue === "string") {
    // Switching the UI language in another tab/page relabels this one live.
    setUiLang(changes.uiLang.newValue);
    fab?.refresh();
  }
  if (changes.fab && typeof changes.fab.newValue === "object") {
    setSelectionEnabled(changes.fab.newValue?.selection !== false);
    fab?.refresh();
  }
});
if (typeof document !== "undefined" && document.body) {
  boot(); // body ready (document_end/idle): mount immediately
} else if (typeof document !== "undefined") {
  // document_start: body doesn't exist yet — mounting now would throw and kill
  // the whole bundle (then nothing works). Wait for it.
  document.addEventListener("DOMContentLoaded", boot, { once: true });
}
// @ts-ignore
// Register ONCE via ext (browser ?? chrome): Firefox and Safari expose BOTH
// globals, so double-registering made one popup/shortcut message fire twice.
ext?.runtime?.onMessage?.addListener?.(msgToggle);
/** @param {{ type?: string, scope?: string }} msg */
function msgToggle(msg) {
  if (msg?.type === "xlt:compose") {
    fab?.openComposeBeside?.(); // popup entry: anchored beside the ball
    return;
  }
  if (msg?.type !== "xlt:toggle") return;
  if (msg.scope === "full" || msg.scope === "content") scope = msg.scope;
  toggle();
}
