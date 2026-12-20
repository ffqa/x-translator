// @ts-check
// Smoke tests: engine chain (free pool → dual BYOK), settings defaults+migration,
// scope root detection, cache dedupe, cooldowns, channel labels.
// Run: node scripts/smoke-engines.mjs
import { freeTranslate, freeMyMemoryTranslate, byokTranslate, translateTexts, parseStringArray, engineLabel, clearCooldowns, cooledDown } from "../packages/core/src/engines.js";
import { normalizeSettings } from "../packages/core/src/settings.js";
import { dedupeTexts } from "../packages/core/src/cache.js";
import { loadSettings, DEFAULTS } from "../packages/core/src/settings.js";
import { detectContentRoot, resolveScopeRoot } from "../packages/core/src/scope.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
// ---- storage stub (Chromium callback form) ----
const store = {};
// @ts-ignore
globalThis.chrome = {
  storage: {
    local: {
      get: (keys, cb) => cb({ ...keys, ...store }),
      set: (obj, cb) => {
        Object.assign(store, obj);
        cb?.();
      },
    },
  },
  runtime: {},
};
// ---- fetch stub: free endpoint + local gateway ----
const calls = [];
// @ts-ignore
globalThis.fetch = async (url, init) => {
  const u = String(url);
  calls.push({ url: u, init });
  if (u.includes("translate.googleapis.com")) {
    if (globalThis.__GOOGLE_SORRY) return { ok: true, redirected: true, url: "https://www.google.com/sorry/index?continue=x", json: async () => { throw new Error("no json"); } };
    if (calls.filter((c) => c.url.includes("googleapis")).length === 1 && globalThis.__FREE_FAIL_FIRST) {
      return { ok: false, status: 429, json: async () => ({}) };
    }
    const qs = new URLSearchParams(String(init?.body ?? "")).getAll("q");
    // Real gtx tuple shape: data[0] = [["trans","orig",..],..] (single-q).
    if (globalThis.__FREE_GARBAGE) return { ok: true, json: async () => [[["全", "Full", null, null, 3], ["F6ffafab0da7e640be86ac09d0d5e539c,en_zh_2023q1.md", null, null, null, 3]]] };
    return { ok: true, json: async () => [qs.map((q) => [`译:${q}`, q, null, null, 3])] };
  }
  if (u.includes("api.mymemory.translated.net")) {
    if (globalThis.__MM_QUOTA) return { ok: true, json: async () => ({ responseData: { translatedText: "" }, responseStatus: 429 }) };
    const q = new URL(u).searchParams;
    return { ok: true, json: async () => ({ responseData: { translatedText: `MM:${q.get("q")}` }, responseStatus: 200, quotaFinished: false }) };
  }
  if (u.includes("127.0.0.1:3425")) {
    const body = JSON.parse(init.body);
    if (globalThis.__BYOK_PRIMARY_FAIL && body.model === "group/eco") {
      return { ok: false, status: 500, json: async () => ({}) };
    }
    if (globalThis.__BYOK_REQUIRE_MODEL && body.model !== globalThis.__BYOK_REQUIRE_MODEL) {
      return { ok: false, status: 404, json: async () => ({}) };
    }
    ok(!globalThis.__BYOK_REQUIRE_MODEL || body.model === globalThis.__BYOK_REQUIRE_MODEL, "byok model passes through");
    ok(String(init.headers.Authorization).includes("Bearer"), "byok bearer header");
    if (globalThis.__BYOK_MARKDOWN) return { ok: true, json: async () => ({ choices: [{ message: { content: "# 翻译\n\n- line one\n- line two" } }] }) };
    const arr = JSON.parse(body.messages[1].content);
    return { ok: true, json: async () => ({ choices: [{ message: { content: JSON.stringify(arr.map((t) => `AI:${t}`)) } }] }) };
  }
  throw new Error("unexpected fetch " + u);
};
// ---- settings defaults ----
const s = await loadSettings();
ok(s.target === "zh-CN", "default target zh-CN");
ok(s.scope === "content", "default scope content");
ok(s.priority === "free", "default priority free-first (saves money)");
ok(s.byok.primary.baseUrl === "http://127.0.0.1:3425/v1", "default primary baseUrl local gateway");
ok(s.byok.primary.model === "group/eco", "default primary model");
ok(typeof s.byok.primary.apiKey === "string", "default primary key present (any value ok)");
ok(s.byok.secondaryEnabled === false, "secondary off by default");
// ---- channel labels shown to the user ----
ok(engineLabel("google") === "免费·Google", "google channel label");
ok(engineLabel("mymemory") === "免费·MyMemory", "mymemory channel label");
ok(engineLabel("byok") === "BYOK主" && engineLabel("byok2") === "BYOK备", "byok channel labels");
ok(engineLabel("???") === "???", "unknown engine passes through");
// ---- free engine parses google shape ----
const f = await freeTranslate(["hello world"], "zh-CN");
ok(f[0] === "译:hello world", "free engine parses gtx shape");
// pool: order preserved under concurrency (a lane bug would shuffle outputs)
const many = await freeTranslate(["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9"], "zh-CN");
ok(many.every((x, i) => x === `译:t${i + 1}`), "pooled outputs keep input order");
// ---- chain: google 429 → mymemory skipped (no src) → byok ----
globalThis.__FREE_FAIL_FIRST = true;
calls.length = 0;
const out = await translateTexts(["hi"], s);
ok(out.texts[0] === "AI:hi", "fallback to byok on google throttle");
ok(out.engine === "byok", "receipt names the engine that ran");
ok(calls.some((c) => c.url.includes("googleapis")), "google tried first");
ok(!calls.some((c) => c.url.includes("mymemory")), "mymemory skipped without source lang");
ok(calls.some((c) => c.url.includes("127.0.0.1:3425/v1/chat/completions")), "byok chat/completions after");
clearCooldowns(); // the 429 above cooled google down; reset for later tests
// ---- chain: google 429 + page source → mymemory ----
calls.length = 0;
const mm = await translateTexts(["hi"], s, "en");
ok(mm.engine === "mymemory" && mm.texts[0] === "MM:hi", "mymemory serves with source lang");
// ---- chain: mymemory quota → falls through to byok ----
globalThis.__MM_QUOTA = true;
calls.length = 0; // re-arm the first-call google 429
const mmq = await translateTexts(["hi"], s, "en");
ok(mmq.engine === "byok", "mymemory quota falls through");
globalThis.__MM_QUOTA = false;
globalThis.__FREE_FAIL_FIRST = false;
clearCooldowns(); // quota + 429 cooled mymemory and google
// ---- chain: google sorry redirect → rate-limited → cooled, skipped next call ----
globalThis.__GOOGLE_SORRY = true;
calls.length = 0;
const sorry1 = await translateTexts(["hi"], s);
ok(sorry1.engine === "byok", "sorry redirect falls through to byok");
ok(cooledDown("google"), "sorry page puts google on cooldown");
const googleCalls = calls.filter((c) => c.url.includes("googleapis")).length;
await translateTexts(["hi"], s);
ok(calls.filter((c) => c.url.includes("googleapis")).length === googleCalls, "cooled google not re-hit");
globalThis.__GOOGLE_SORRY = false;
clearCooldowns();
// ---- chain: google success receipt ----
const okGoogle = await translateTexts(["yo"], s);
ok(okGoogle.engine === "google" && okGoogle.texts[0] === "译:yo", "google success receipt");
// ---- chain: google returns TM garbage → rejected → byok fallback ----
globalThis.__FREE_GARBAGE = true;
const g = await translateTexts(["Full time CEO"], s);
ok(g.engine === "byok" && g.texts[0] === "AI:Full time CEO", "TM garbage falls through to byok");
globalThis.__FREE_GARBAGE = false;
// ---- priority byok: primary gateway tried before free pool ----
calls.length = 0;
await translateTexts(["yo"], { ...s, priority: "byok" });
ok(calls[0].url.includes("127.0.0.1"), "byok-first order honored");
// ---- strict: batch markdown reply rejected, single text still lenient ----
globalThis.__BYOK_MARKDOWN = true;
try {
  await byokTranslate(["a", "b"], "zh-CN", s.byok.primary, 5000, true);
  ok(false, "batch markdown throws");
} catch (e) {
  ok(/non-JSON/.test(String(e.message)), "batch markdown rejected, not injected");
}
const lax = await byokTranslate(["solo"], "zh-CN", s.byok.primary, 5000, false);
ok(lax.length === 1, "single text keeps lenient fallback");
// batch markdown in chain → byok throws → falls to google (stubbed OK)
const m = await translateTexts(["a", "b"], { ...s, priority: "byok" });
ok(m.engine === "google", "batch markdown falls through to google");
globalThis.__BYOK_MARKDOWN = false;
// ---- dual byok: primary 500 → secondary serves ----
globalThis.__BYOK_PRIMARY_FAIL = true;
const s2 = { ...s, priority: "byok", byok: { ...s.byok, secondary: { baseUrl: "http://127.0.0.1:3425/v1", apiKey: "k2", model: "backup-model" }, secondaryEnabled: true } };
calls.length = 0;
const sec = await translateTexts(["yo"], s2);
ok(sec.engine === "byok2", "secondary serves when primary fails");
ok(calls.some((c) => String(c.init.body).includes('"model":"backup-model"')), "secondary model actually called");
globalThis.__BYOK_PRIMARY_FAIL = false;
// ---- dual byok: secondary disabled → primary error surfaces in chain ----
globalThis.__BYOK_PRIMARY_FAIL = true;
globalThis.__FREE_FAIL_FIRST = true;
globalThis.__MM_QUOTA = true;
calls.length = 0;
try {
  await translateTexts(["yo"], { ...s, priority: "byok" }, "en");
  ok(false, "primary-only failure with google+mymemory down throws");
} catch (e) {
  ok(/byok.*google.*mymemory|mymemory.*byok/.test(String(e.message)), "error aggregates attempted engines");
}
globalThis.__BYOK_PRIMARY_FAIL = false;
globalThis.__FREE_FAIL_FIRST = false;
globalThis.__MM_QUOTA = false;
// ---- migration: old flat byok becomes primary ----
const old = normalizeSettings({ byok: { baseUrl: "http://old/v1", apiKey: "k", model: "m" } });
ok(old.byok.primary.baseUrl === "http://old/v1", "old flat config migrates to primary");
ok(old.byok.secondaryEnabled === false, "secondary off after migration");
const fresh = normalizeSettings({});
ok(fresh.byok.primary.model === "group/eco", "fresh defaults keep gateway primary");
// ---- dedupe: repeated paragraphs translate once ----
const dd = dedupeTexts(["a", "b", "a", "c", "b"]);
ok(JSON.stringify(dd.uniq) === '["a","b","c"]', "dedupe keeps first-occurrence order");
ok(JSON.stringify(dd.map) === "[0,1,0,2,1]", "dedupe maps repeats to first index");
// ---- timeout: hanging gateway fails fast, not silent forever ----
globalThis.fetch = (_url, init) =>
  new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
  });
try {
  await freeTranslate(["x"], "zh-CN", 50);
  ok(false, "hang throws");
} catch (e) {
  ok(/timeout after 50ms/.test(String(e.message)), "hang fails fast with timeout");
}
// ---- lenient parse ----
ok(parseStringArray('["a","b"]', 2).join() === "a,b", "parse raw json");
ok(parseStringArray("```json\n[\"a\"]\n```", 1)[0] === "a", "parse fenced json");
ok(parseStringArray("line1\nline2", 2).join() === "line1,line2", "parse one-per-line");
// ---- scope detection ----
function fakeEl(text, tag = "DIV") {
  return { __tag: tag, textContent: text };
}
const mainEl = fakeEl("x".repeat(500), "MAIN");
// @ts-ignore
globalThis.window = {};
// @ts-ignore
globalThis.document = {
  body: fakeEl("body", "BODY"),
  querySelector: (sel) => (String(sel).includes("main") ? mainEl : null),
  querySelectorAll: () => [],
};
ok(detectContentRoot() === mainEl, "semantic main wins");
ok(resolveScopeRoot("full") === globalThis.document.body, "full scope = body");
// @ts-ignore
globalThis.document.querySelector = () => null;
const big = fakeEl("y".repeat(3000));
const small = fakeEl("z".repeat(50));
// @ts-ignore
globalThis.document.querySelectorAll = () => [small, big];
ok(detectContentRoot() === big, "largest text block fallback");
process.exit(failures ? 1 : 0);
