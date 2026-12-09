// @ts-check
// Options page logic (external file: extension CSP forbids inline scripts).
import { ext, storageGet } from "../../packages/core/src/ext.js";
import { loadSettings, saveSettings } from "../../packages/core/src/settings.js";
import { freeTranslate, freeMyMemoryTranslate, parseStringArray, engineLabel } from "../../packages/core/src/engines.js";
import { LANGS } from "../../packages/core/src/langs.js";
import { t, applyI18n, setUiLang, currentUiLang, UI_LANGS } from "../../packages/core/src/i18n.js";
const $ = (/** @type {string} */ id) => document.getElementById(id);
const setStatus = (/** @type {string} */ text) => {
  $("status").textContent = text;
};
const setVer = (/** @type {string} */ text) => {
  document.getElementById("ver").textContent = text;
  const v2 = document.getElementById("ver2");
  if (v2) v2.textContent = text;
};
setVer("v" + (ext?.runtime?.getManifest?.().version ?? "?"));
fetch("./build.json")
  .then((r) => r.json())
  .then((b) => {
    // build stamp answers "did I reload the new build?" — version is semantic only
    const when = new Date(b.builtAt).toLocaleString();
    setVer(`v${b.version} · build ${b.build} · ${when}`);
  })
  .catch(() => {});
/**
 * Fill a <select>: value → label. `auto` gets a translated label because the
 * rest are native language names, which must never be translated.
 * @param {HTMLSelectElement} sel
 * @param {[string, string, string][]} items
 * @param {string} [autoKey] i18n key used for the leading "auto" entry
 */
function fillSelect(sel, items, autoKey) {
  const keep = sel.value;
  sel.textContent = "";
  for (const [code, label] of items) {
    const o = document.createElement("option");
    o.value = code;
    o.textContent = code === "auto" && autoKey ? t(autoKey) : label;
    sel.appendChild(o);
  }
  if (keep) sel.value = keep;
}
/** Re-label everything after a UI-language switch. @param {string} pref */
function applyLang(pref) {
  setUiLang(pref);
  applyI18n(document);
  fillSelect(/** @type {HTMLSelectElement} */ ($("uiLang")), UI_LANGS, "uiLangAuto");
  fillSelect(/** @type {HTMLSelectElement} */ ($("uiLangSide")), UI_LANGS, "uiLangAuto");
  fillSelect(/** @type {HTMLSelectElement} */ ($("target")), LANGS);
  syncLangSelects(pref);
  buildInputTargets();
  const link = $("agnesLink");
  if (link) link.href = currentUiLang().startsWith("zh") ? AGNES_PRICING.zh : AGNES_PRICING.en;
}
// Pricing docs: Chinese UI reads the zh-Hans page, every other language reads en.
const AGNES_PRICING = {
  zh: "https://www.agnes-ai.com/zh-Hans/docs/pricing",
  en: "https://www.agnes-ai.com/en/docs/pricing",
};
/** Build the input-target checkboxes from the shared language list (once). */
function buildInputTargets() {
  const box = $("inputTargets");
  if (!box || box.children.length) return;
  for (const [code, label] of LANGS) {
    const lab = document.createElement("label");
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.name = "inputTarget";
    cb.value = code;
    lab.appendChild(cb);
    const sp = document.createElement("span");
    sp.textContent = label;
    lab.appendChild(sp);
    box.appendChild(lab);
    cb.addEventListener("change", () => void onFieldChange(cb));
  }
}
/** @returns {string[]} */
function readInputTargets() {
  return [...document.querySelectorAll("#inputTargets input")]
    .filter((i) => /** @type {HTMLInputElement} */ (i).checked)
    .map((i) => /** @type {HTMLInputElement} */ (i).value);
}
/** @param {string[]} list */
function writeInputTargets(list) {
  for (const cb of document.querySelectorAll("#inputTargets input")) {
    /** @type {HTMLInputElement} */ (cb).checked = list.includes(
      /** @type {HTMLInputElement} */ (cb).value,
    );
  }
}
/** Keep the two language selects (sidebar + pane) on the same value. @param {string} v */
function syncLangSelects(v) {
  for (const id of ["uiLang", "uiLangSide"]) {
    const el = $(id);
    if (el) el.value = v;
  }
}
const CHAN_KEY = { google: "chanGoogle", mymemory: "chanMyMemory", byok: "chanByok1", byok2: "chanByok2" };
const chanRow = (/** @type {string} */ ch) => document.querySelector(`.chan[data-ch="${ch}"]`);
function setChan(/** @type {string} */ ch, /** @type {string} */ state, /** @type {string} */ text) {
  const row = chanRow(ch);
  if (!row) return;
  row.classList.remove("running", "ok", "fail");
  if (state) row.classList.add(state);
  const st = row.querySelector(".cstat");
  if (st) {
    st.textContent = text ?? "";
    st.className = "cstat" + (state === "ok" || state === "fail" ? " " + state : "");
  }
}
function refreshByok2(/** @type {any} */ cfg) {
  const row = chanRow("byok2");
  if (!row) return;
  const on = !!cfg?.byok?.secondaryEnabled;
  /** @type {HTMLButtonElement} */ (row).disabled = !on;
  if (!on) setChan("byok2", "", t("notEnabled"));
}
const s = await loadSettings().catch(() => null);
applyLang(s?.uiLang ?? "auto");
if (!s) {
  setStatus(t("unavailable"));
} else {
  $("target").value = s.target;
  syncLangSelects(s.uiLang);
  buildInputTargets();
  writeInputTargets(s.inputTargets);
  const scopeRadio = document.querySelector(`input[name=scope][value=${s.scope}]`);
  if (scopeRadio) scopeRadio.checked = true;
  const prioRadio = document.querySelector(`input[name=priority][value=${s.priority}]`);
  if (prioRadio) prioRadio.checked = true;
  $("timeoutMs").value = s.timeoutMs;
  $("baseUrl").value = s.byok.primary.baseUrl;
  $("model").value = s.byok.primary.model;
  $("apiKey").value = s.byok.primary.apiKey;
  $("secondaryEnabled").checked = !!s.byok.secondaryEnabled;
  $("baseUrl2").value = s.byok.secondary.baseUrl;
  $("model2").value = s.byok.secondary.model;
  $("apiKey2").value = s.byok.secondary.apiKey;
  refreshByok2(s);
}
async function collect() {
  return {
    uiLang: ($("uiLangSide")?.value || $("uiLang")?.value || "auto"),
    target: $("target").value,
    inputTargets: readInputTargets(),
    scope: document.querySelector("input[name=scope]:checked").value,
    priority: document.querySelector("input[name=priority]:checked").value,
    timeoutMs: Math.max(2000, +$("timeoutMs").value || 12000),
    byok: {
      primary: { baseUrl: $("baseUrl").value.trim(), model: $("model").value.trim(), apiKey: $("apiKey").value },
      secondary: { baseUrl: $("baseUrl2").value.trim(), model: $("model2").value.trim(), apiKey: $("apiKey2").value },
      secondaryEnabled: $("secondaryEnabled").checked,
    },
  };
}
/** Persist every control, then live-relabel when the UI language changed.
 * Checkboxes built at runtime (input targets) wire here individually, so they
 * save exactly like the static controls. @param {HTMLElement} el */
async function onFieldChange(el) {
  const cfg = await collect();
  await saveSettings(cfg);
  if (el.id === "uiLang" || el.id === "uiLangSide") {
    // A language switch relabels this very page; no reload required. Probe
    // rows keep measured results, only idle text is re-translated.
    applyLang(cfg.uiLang);
    document.querySelectorAll(".chan").forEach((row) => {
      if (!row.classList.contains("ok") && !row.classList.contains("fail"))
        setChan(/** @type {HTMLElement} */ (row).dataset.ch ?? "", "", t("notTested"));
    });
    refreshByok2(cfg);
  }
  setStatus(t("savedAt") + " " + new Date().toLocaleTimeString());
}
document.querySelectorAll("input,select").forEach((el) => el.addEventListener("change", () => void onFieldChange(el)));
/** @returns {Promise<{ ok: boolean, lines: string[], short: string }>} */
async function probeOne(/** @type {string} */ ch, /** @type {any} */ cfg, /** @type {string} */ text) {
  const t0 = performance.now();
  const ms = () => Math.round(performance.now() - t0) + "ms";
  try {
    if (ch === "google") {
      const [out] = await freeTranslate([text], cfg.target, cfg.timeoutMs);
      return { ok: true, lines: [`${t("chanGoogle")} OK (${ms()}) → ${out}`], short: `${t("okShort")} · ${ms()}` };
    }
    if (ch === "mymemory") {
      const [out] = await freeMyMemoryTranslate([text], cfg.target, "en", cfg.timeoutMs);
      return { ok: true, lines: [`${t("chanMyMemory")} OK (${ms()}) → ${out}`], short: `${t("okShort")} · ${ms()}` };
    }
    const bk = ch === "byok2" ? cfg.byok.secondary : cfg.byok.primary;
    const tag = t(CHAN_KEY[ch] ?? ch);
    if (ch === "byok2" && !cfg.byok.secondaryEnabled) return { ok: false, lines: [`${tag}: ${t("notEnabled")}`], short: t("notEnabled") };
    if (!bk.baseUrl) throw new Error(`${tag} baseUrl = ""`);
    const res = await fetch(bk.baseUrl.replace(/\/+$/, "") + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + (bk.apiKey || "test") },
      body: JSON.stringify({
        model: bk.model,
        temperature: 0,
        messages: [
          { role: "system", content: `Translate each input string into ${cfg.target}. Respond with ONLY a JSON array of translated strings.` },
          { role: "user", content: JSON.stringify([text]) },
        ],
      }),
    });
    const data = await res.json();
    const raw = data?.choices?.[0]?.message?.content ?? JSON.stringify(data).slice(0, 300);
    const parsed = parseStringArray(String(raw), 1)[0];
    if (!res.ok) throw new Error(`${tag} HTTP ${res.status}: ${String(raw).slice(0, 120)}`);
    return { ok: true, lines: [`${tag} OK (${ms()}) model=${bk.model}`, `  raw: ${String(raw).slice(0, 300)}`, `  parsed: ${parsed}`], short: `${t("okShort")} · ${ms()}` };
  } catch (e) {
    const tag = t(CHAN_KEY[ch] ?? ch);
    return { ok: false, lines: [`${tag} FAIL: ${e instanceof Error ? e.message : String(e)}`], short: t("failShort") };
  }
}
let probing = false;
document.querySelectorAll(".chan").forEach((row) => {
  row.addEventListener("click", async () => {
    if (probing || /** @type {HTMLButtonElement} */ (row).disabled) return;
    const ch = /** @type {HTMLElement} */ (row).dataset.ch ?? "";
    const cfg = await collect();
    await saveSettings(cfg);
    refreshByok2(cfg);
    setChan(ch, "running", t("running"));
    const r = await probeOne(ch, cfg, $("probe").value || "Hello world");
    setChan(ch, r.ok ? "ok" : "fail", r.short);
    $("out").textContent = r.lines.join("\n");
  });
});
$("runAll").onclick = async () => {
  if (probing) return;
  probing = true;
  try {
    const cfg = await collect();
    await saveSettings(cfg);
    refreshByok2(cfg);
    const chans = ["google", "mymemory", "byok", ...(cfg.byok.secondaryEnabled ? ["byok2"] : [])];
    /** @type {string[]} */
    const lines = [];
    const fill = $("progFill");
    for (let i = 0; i < chans.length; i++) {
      const ch = chans[i];
      setChan(ch, "running", t("running"));
      if (fill) fill.style.width = Math.round((i / chans.length) * 100) + "%";
      const r = await probeOne(ch, cfg, $("probe").value || "Hello world");
      setChan(ch, r.ok ? "ok" : "fail", r.short);
      lines.push(...r.lines);
      if (fill) fill.style.width = Math.round(((i + 1) / chans.length) * 100) + "%";
    }
    $("out").textContent = lines.join("\n");
  } finally {
    probing = false;
  }
};
document.querySelector("#secondaryEnabled")?.addEventListener("change", async () => {
  refreshByok2(await collect());
});
storageGet(["xlt.last"])
  .then((v) => {
    const l = v?.["xlt.last"];
    if (!l) return;
    $("last").textContent = l.error
      ? `${t("lastFailed")}${l.error} · ${new Date(l.at).toLocaleString()}`
      : `${engineLabel(l.engine)} · ${l.n} · ${l.ms}ms · ${new Date(l.at).toLocaleString()}`;
  })
  .catch(() => {});
// Left-nav tabs: one section visible at a time, no page scrolling.
// Deep-linkable via #/lang etc. so a refresh keeps the section.
const TAB_IDS = ["lang", "engine", "byok", "byok2", "probe", "status"];
function showTab(/** @type {string} */ id) {
  const name = TAB_IDS.includes(id) ? id : "lang";
  document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("on", /** @type {HTMLElement} */ (b).dataset.tab === name));
  document.querySelectorAll(".pane").forEach((p) => p.classList.toggle("on", p.id === `pane-${name}`));
  if (location.hash !== `#/${name}`) history.replaceState(null, "", `#/${name}`);
}
document.querySelectorAll(".tab-btn").forEach((b) => b.addEventListener("click", () => showTab(/** @type {HTMLElement} */ (b).dataset.tab ?? "")));
window.addEventListener("hashchange", () => showTab(location.hash.replace(/^#\/?/, "")));
showTab(location.hash.replace(/^#\/?/, ""));
