// @ts-check
// Translation engines. No extension APIs — plain fetch, so background workers
// on all three platforms can run them (content scripts must NOT fetch directly:
// page CSP can block them; background uses our own CSP).
// Order: free first, BYOK fallback. Both throw on failure so the chain can continue.
// Every request carries a timeout: a hanging gateway / blocked googleapis must
// fail FAST (visible error) instead of hanging the page with no feedback.

/** Run `fn` over `items` with a small concurrency cap, preserving order.
 * Free engines are per-text endpoints: serial awaits make a 500-paragraph
 * page take minutes. 4 lanes keep each endpoint's rate sane while cutting
 * wall time ~4x; the first failure aborts the whole batch (engine chain
 * falls over to the next engine with one clear error). */
const LANES = 4;
async function pooled(items, fn) {
  const out = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(LANES, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * fetch with timeout. Abort maps to a readable error (not DOMException noise).
 * @param {string} url @param {RequestInit} [init] @param {number} [ms]
 */
async function doFetch(url, init, ms = 12000) {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: c.signal });
  } catch (e) {
    if (c.signal.aborted) throw new Error(`timeout after ${ms}ms: ${url.split("?")[0]}`);
    throw e;
  } finally {
    clearTimeout(t);
  }
}
/**
 * Cooldown registry: a 429/sorry/quota engine is skipped for a while instead
 * of being hammered on every paragraph. Background-owned (single chain runner);
 * the options probe calls engines directly and bypasses this on purpose.
 */
const coolUntil = new Map();
/** @param {string} name */
export function cooledDown(name) {
  return (coolUntil.get(name) ?? 0) > Date.now();
}
export function clearCooldowns() {
  coolUntil.clear();
}
/** @param {string} name @param {number} ms */
function cool(name, ms) {
  coolUntil.set(name, Date.now() + ms);
}
/** Rate-limit signals earn a cooldown; other errors retry next call. @param {string} msg */
function coolMsFor(msg) {
  if (/quota/i.test(msg)) return 3600000; // daily quota: don't waste calls for an hour
  if (/429|sorry|rate.limit|captcha/i.test(msg)) return 300000;
  return 0;
}
/**
 * Garbage guard: HTTP 200 + valid JSON shape is NOT a good translation.
 * gtx sometimes returns translation-memory artifacts (corpus ids, model
 * filenames) instead of text — seen in the wild on social-media bios:
 * "F6ffafab0da7e640be86ac09d0d5e539c,en_zh_2023q1.md".
 * Narrow rule: reject hashes and model/corpus filenames only. Proper nouns
 * left untranslated are LEGIT and must pass (no script heuristics here).
 */
const GARBAGE_RE = /[0-9a-f]{32}|[0-9a-f]{16,}|[\w-]+\.(md|bin|onnx|pt|gguf|safetensors)\b/i;
/** @param {string} text @param {string} who */
export function assertSane(text, who) {
  const t = (text ?? "").trim();
  if (!t) throw new Error(`${who} returned empty`);
  if (GARBAGE_RE.test(t)) throw new Error(`${who} returned non-translation metadata`);
  return t;
}
/** Split texts so no request exceeds maxLen source chars. @param {string[]} texts */
function chunkByLen(texts, maxLen = 3000) {
  const out = [];
  let cur = [];
  let len = 0;
  for (const t of texts) {
    if (cur.length && len + t.length > maxLen) {
      out.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(t);
    len += t.length;
  }
  if (cur.length) out.push(cur);
  return out;
}
/**
 * Free tier: same unofficial endpoint Chrome/Arc's built-in page translation
 * is backed by (translate.googleapis.com, client=gtx). No key, auto source lang.
 * One text per POST (multi-q responses misalign and attract TM artifacts);
 * every output passes the garbage guard so junk auto-falls-through to BYOK.
 * @param {string[]} texts @param {string} target @param {number} [ms]
 */
export async function freeTranslate(texts, target, ms = 12000) {
  if (!texts.length) return [];
  return pooled(texts, async (t) => {
    const p = new URLSearchParams({ client: "gtx", sl: "auto", tl: target, dt: "t", q: t });
    const res = await doFetch("https://translate.googleapis.com/translate_a/single", { method: "POST", body: p }, ms);
    if (!res.ok) throw new Error(`free translate http ${res.status}`);
    // fetch follows the 302 → we land on the sorry/captcha page with 200:
    // detect by final URL, not status (this is THE 429 signal on this endpoint)
    if (res.redirected && /sorry|consent|captcha/i.test(res.url || "")) {
      throw new Error("free translate rate-limited (sorry page)");
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error("free translate non-JSON (blocked/captcha page?)");
    }
    // Real gtx shape: data[0] = array of sentence tuples, each tuple's [0]
    // is the translated sentence: [["trans1","orig1",..],["trans2",..],..].
    // (Tuple items are already strings — mapping s => s[0] takes first
    // CHARACTERS and ships char soup. That bug produced garbage once.)
    const joined = data[0]
      .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
      .join("");
    return assertSane(joined, "free");
  });
}
/**
 * MyMemory (mymemory.translated.net): keyless GET, explicit langpair required
 * (no auto-detect — 'AUTO IS AN INVALID SOURCE LANGUAGE'). Engages only when
 * the caller supplies a source lang (page <html lang>). Quota responses
 * (MYMEMORY WARNING / non-200 status / quotaFinished) throw to the next engine.
 * @param {string[]} texts @param {string} target @param {string} src 2-letter source
 * @param {number} [ms]
 */
export async function freeMyMemoryTranslate(texts, target, src, ms = 12000) {
  if (!texts.length) return [];
  if (!/^[a-z]{2}$/i.test(src || "")) throw new Error("mymemory needs a 2-letter source lang");
  return pooled(texts, async (t) => {
    const p = new URLSearchParams({ q: t, langpair: `${src.toLowerCase()}|${target}` });
    const res = await doFetch("https://api.mymemory.translated.net/get?" + p, undefined, ms);
    if (!res.ok) throw new Error(`mymemory http ${res.status}`);
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error("mymemory non-JSON");
    }
    if (data?.responseStatus !== 200 || data?.quotaFinished) throw new Error(`mymemory quota/status: ${data?.responseStatus}`);
    return assertSane(String(data?.responseData?.translatedText ?? ""), "mymemory");
  });
}
/**
 * BYOK tier: any OpenAI-compatible chat endpoint.
 * Defaults target a local gateway (127.0.0.1:3425) so testing is free and keyless.
 * Parsed outputs pass the same garbage guard (a misrouted gateway can echo
 * model names instead of translations).
 * @param {string[]} texts @param {string} target
 * @param {{ baseUrl: string, apiKey: string, model: string }} cfg @param {number} [ms]
 */
export async function byokTranslate(texts, target, cfg, ms = 12000, strictJson = false) {
  if (!texts.length) return [];
  const base = (cfg.baseUrl || "").replace(/\/+$/, "");
  if (!base) throw new Error("byok baseUrl empty");
  const out = [];
  for (const chunk of chunkByLen(texts, 6000)) {
    const res = await doFetch(
      base + "/chat/completions",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + (cfg.apiKey || "test"),
        },
        body: JSON.stringify({
          model: cfg.model || "group/eco",
          temperature: 0,
          messages: [
            {
              role: "system",
              content: `Translate each input string into ${target}. Respond with ONLY a JSON array of translated strings, same order and length, no commentary.`,
            },
            { role: "user", content: JSON.stringify(chunk) },
          ],
        }),
      },
      ms,
    );
    if (!res.ok) throw new Error(`byok http ${res.status}`);
    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content ?? "";
    // Batches must align 1:1 with paragraphs — only a real JSON array can do
    // that. A chatty markdown reply line-split into "translations" is worse
    // than an error (it looks like the page turned into md). Single texts
    // (selection/input) may still use the lenient fallback.
    const parsed = strictJson ? parseStrictArray(content, chunk.length) : parseStringArray(content, chunk.length);
    out.push(...parsed.map((s) => assertSane(s, "byok")));
  }
  return out;
}
/** Strict parse for batches: real JSON array of exact length, nothing else. */
export function parseStrictArray(content, want) {
  const s = String(content).trim();
  const tries = [s, s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")];
  for (const t of tries) {
    try {
      const v = JSON.parse(t);
      if (Array.isArray(v) && v.length === want) return v.map(String);
    } catch {
      /* next */
    }
  }
  throw new Error(`byok returned non-JSON (wanted array of ${want}): ${s.slice(0, 120)}`);
}
/** Lenient parse: raw JSON, fenced JSON, or one-per-line. @returns {string[]} */
export function parseStringArray(content, want) {
  const s = String(content).trim();
  const tries = [s, s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")];
  for (const t of tries) {
    try {
      const v = JSON.parse(t);
      if (Array.isArray(v)) return v.map(String).concat(Array(want).fill("")).slice(0, want);
    } catch {
      /* next */
    }
  }
  return s
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean)
    .concat(Array(want).fill(""))
    .slice(0, want);
}
const ENGINE_LABELS = {
  google: "免费·Google",
  mymemory: "免费·MyMemory",
  byok: "BYOK主",
  byok2: "BYOK备",
};
/** User-facing channel name for an engine receipt. @param {string} id */
export function engineLabel(id) {
  return ENGINE_LABELS[id] ?? id;
}
/**
 * Try engines in priority order; first success wins with its name as receipt,
 * else throw combined error. Receipt tells the UI which engine actually ran.
 * Free pool: google (auto source) then mymemory (needs page source lang).
 * Paid pool: byok primary, then byok secondary when enabled.
 * @param {string[]} texts
 * @param {{ target: string, priority?: string, timeoutMs?: number, byok: { primary: object, secondary: object, secondaryEnabled: boolean } }} settings
 * @param {string} [src] 2-letter page source lang for mymemory
 * @returns {Promise<{ texts: string[], engine: string }>}
 */
export async function translateTexts(texts, settings, src) {
  const ms = settings.timeoutMs ?? 12000;
  const paid = ["byok", ...(settings.byok?.secondaryEnabled ? ["byok2"] : [])];
  const order = settings.priority === "byok" ? [...paid, "google", "mymemory"] : ["google", "mymemory", ...paid];
  const errs = [];
  const strict = texts.length > 1;
  for (const name of order) {
    try {
      if (cooledDown(name)) {
        errs.push(`${name}: cooling down`);
        continue;
      }
      if (name === "google") return { texts: await freeTranslate(texts, settings.target, ms), engine: "google" };
      if (name === "mymemory") {
        if (!/^[a-z]{2}$/i.test(src || "")) {
          errs.push("mymemory: skipped (no page source lang)");
          continue;
        }
        return { texts: await freeMyMemoryTranslate(texts, settings.target, src, ms), engine: "mymemory" };
      }
      if (name === "byok")
        return { texts: await byokTranslate(texts, settings.target, settings.byok.primary, ms, strict), engine: "byok" };
      if (name === "byok2")
        return { texts: await byokTranslate(texts, settings.target, settings.byok.secondary, ms, strict), engine: "byok2" };
      errs.push(`${name}: unknown engine`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const coolMs = coolMsFor(msg);
      if (coolMs) cool(name, coolMs);
      errs.push(`${name}: ${msg}`);
    }
  }
  throw new Error(errs.join("; ") || "no engines configured");
}
