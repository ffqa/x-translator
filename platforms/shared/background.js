// @ts-check
// Shared background logic. Chromium/Safari load it as a service worker,
// Firefox loads the same file as a background script (see manifests).
// Network lives HERE (extension CSP), content scripts relay via xlt:translate.
// Cache lives here too: per-text, shared across tabs, so toggle-off/on and
// language-tab switches never re-hit the network in one session.
import { ext } from "../../packages/core/src/ext.js";
import { translateTexts } from "../../packages/core/src/engines.js";
import { loadSettings } from "../../packages/core/src/settings.js";
import { createCache, cacheKey, dedupeTexts } from "../../packages/core/src/cache.js";
import { dictSystemPrompt, parseDictReply } from "../../packages/core/src/dict.js";
const cache = createCache(500);
ext?.action?.onClicked?.addListener?.(async (tab) => {
  if (tab?.id != null) {
    try {
      await ext.tabs.sendMessage(tab.id, { type: "xlt:toggle" });
    } catch {
      /* content script not on this page (chrome://, pdf viewer, …) */
    }
  }
});
ext?.commands?.onCommand?.addListener?.(async (cmd) => {
  if (cmd !== "toggle-translate" && cmd !== "open-compose") return;
  const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
  if (tab?.id != null) {
    try {
      await ext.tabs.sendMessage(tab.id, cmd === "open-compose" ? { type: "xlt:compose" } : { type: "xlt:toggle" });
    } catch {
      /* same as above */
    }
  }
});
ext?.runtime?.onMessage?.addListener?.(
  /** @param {{ type?: string, texts?: unknown, target?: unknown, src?: unknown }} msg @param {unknown} _sender @param {(r: { ok: boolean, texts?: string[], engine?: string, cached?: boolean, error?: string }) => void} sendResponse @returns {boolean | undefined} */
  (msg, _sender, sendResponse) => {
    if (msg?.type === "xlt:open-options") {
      try {
        const p = ext?.runtime?.openOptionsPage?.();
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* ignore: popup entry remains */
      }
      sendResponse({ ok: true, texts: [], engine: "" });
      return undefined;
    }
    if (msg?.type === "xlt:dict" && typeof msg.text === "string") {
      // Single-word dictionary entry from the user's own model (free engines
      // cannot produce phonetics/senses). ok:false → caller falls back to a
      // plain translation, so a missing BYOK endpoint degrades gracefully.
      void (async () => {
        try {
          const s = await loadSettings();
          const target = typeof msg.target === "string" && msg.target ? msg.target : s.target;
          const key = "dict::" + target + "::" + msg.text;
          const hit = cache.get(key);
          if (hit) {
            sendResponse({ ok: true, dict: JSON.parse(hit.texts[0]), engine: hit.engine });
            return;
          }
          const bk = s.byok.primary;
          if (!bk?.baseUrl) throw new Error("no BYOK endpoint for dictionary");
          const res = await fetch(bk.baseUrl.replace(/\/+$/, "") + "/chat/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: "Bearer " + (bk.apiKey || "test") },
            body: JSON.stringify({
              model: bk.model,
              temperature: 0,
              messages: [
                { role: "system", content: dictSystemPrompt(msg.text, target) },
                { role: "user", content: msg.text },
              ],
            }),
          });
          if (!res.ok) throw new Error("dict http " + res.status);
          const data = await res.json();
          const entry = parseDictReply(data?.choices?.[0]?.message?.content ?? "", msg.text);
          if (!entry) throw new Error("dict reply not parseable");
          cache.set(key, { texts: [JSON.stringify(entry)], engine: "byok" });
          sendResponse({ ok: true, dict: entry, engine: "byok" });
        } catch (e) {
          sendResponse({ ok: false, error: String((e instanceof Error && e.message) || e) });
        }
      })();
      return true;
    }
    if (msg?.type !== "xlt:translate" || !Array.isArray(msg.texts)) return undefined;
    void (async () => {
      try {
        const s = await loadSettings();
        // per-request target (language tabs / input card) or global default
        const target = typeof msg.target === "string" && msg.target ? msg.target : s.target;
        const src = typeof msg.src === "string" ? msg.src : "";
        const raw = msg.texts.filter((t) => typeof t === "string").slice(0, 50);
        // in-run dedupe: repeated nav/footer paragraphs translate once
        const { uniq, map } = dedupeTexts(raw);
        const uniqOut = new Array(uniq.length).fill("");
        const misses = [];
        const missIdx = [];
        let engine = "?";
        let allCached = true;
        uniq.forEach((t, i) => {
          const hit = cache.get(cacheKey(t, target, s.priority));
          if (hit) {
            uniqOut[i] = hit.texts[0] ?? "";
            engine = hit.engine;
          } else {
            allCached = false;
            misses.push(t);
            missIdx.push(i);
          }
        });
        if (misses.length) {
          // strict batching preserved: misses form their own aligned batch
          const r = await translateTexts(misses, { ...s, target }, src);
          engine = r.engine;
          missIdx.forEach((orig, k) => {
            uniqOut[orig] = r.texts[k] ?? "";
            if (uniqOut[orig]) cache.set(cacheKey(misses[k], target, s.priority), { texts: [uniqOut[orig]], engine });
          });
        }
        sendResponse({ ok: true, texts: map.map((u) => uniqOut[u] ?? ""), engine, cached: allCached });
      } catch (e) {
        sendResponse({ ok: false, error: String((e instanceof Error && e.message) || e) });
      }
    })();
    return true; // async response (required on Firefox, harmless on Chromium)
  },
);
