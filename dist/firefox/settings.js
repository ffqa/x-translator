// @ts-check
// User settings. Stored via extension storage; defaults are the contract.
// Free-first by default (saves money); flip priority to run your model first.
// BYOK defaults target a local OpenAI-compatible gateway for free, keyless testing.
import { storageGet, storageSet } from "./ext.js";
import { LANGS } from "./langs.js";
export const GATEWAY = {
  baseUrl: "http://127.0.0.1:3425/v1",
  apiKey: "test",
  model: "group/eco",
};
const VALID_LANGS = new Set(LANGS.map(([c]) => c));
/** Clean an input-target list: known codes only, order kept, never empty. */
export function normalizeInputTargets(v) {
  const list = Array.isArray(v) ? v : [];
  const clean = [...new Set(list.filter((c) => typeof c === "string" && VALID_LANGS.has(c)))];
  return clean.length ? clean : ["en"];
}
export const DEFAULTS = {
  target: "zh-CN", // default PAGE target (page lang → target)
  inputTargets: ["en"], // default INPUT targets (my text → each of these)
  scope: "content", // 'content' | 'full'
  priority: "free", // 'free' (省钱) | 'byok' (用我的模型)
  uiLang: "auto", // "auto" = follow browser Accept-Language
  timeoutMs: 12000,
  byok: {
    primary: { ...GATEWAY },
    secondary: { baseUrl: "", apiKey: "", model: "" },
    secondaryEnabled: false,
  },
  fab: {
    x: null,
    y: null,
    small: false,
    hidden: false,
    dark: false,
    selection: true,
  },
};
/** Migrate stored settings: old flat byok {baseUrl,…} → {primary}. @param {any} s */
export function normalizeSettings(s) {
  const out = {
    ...DEFAULTS,
    ...(s ?? {}),
    target: typeof s?.target === "string" && VALID_LANGS.has(s.target) ? s.target : DEFAULTS.target,
    inputTargets: normalizeInputTargets(s?.inputTargets),
    priority: s?.priority === "byok" ? "byok" : "free",
    fab: { ...DEFAULTS.fab, ...(s?.fab ?? {}) },
  };
  const old = s?.byok ?? {};
  if (old.baseUrl && !old.primary) {
    // pre-dual version stored the endpoint flat — it becomes primary
    out.byok = {
      primary: { baseUrl: old.baseUrl, apiKey: old.apiKey ?? "", model: old.model ?? "" },
      secondary: { ...DEFAULTS.byok.secondary },
      secondaryEnabled: false,
    };
  } else {
    out.byok = {
      primary: { ...DEFAULTS.byok.primary, ...(old.primary ?? {}) },
      secondary: { ...DEFAULTS.byok.secondary, ...(old.secondary ?? {}) },
      secondaryEnabled: !!old.secondaryEnabled,
    };
  }
  return out;
}
/** @returns {Promise<typeof DEFAULTS>} */
export async function loadSettings() {
  return normalizeSettings((await storageGet(DEFAULTS)) ?? {});
}
/** @param {Partial<typeof DEFAULTS>} patch */
export async function saveSettings(patch) {
  const cur = await loadSettings();
  const next = {
    ...cur,
    ...patch,
    byok: {
      primary: { ...cur.byok.primary, ...(patch.byok?.primary ?? {}) },
      secondary: { ...cur.byok.secondary, ...(patch.byok?.secondary ?? {}) },
      secondaryEnabled: patch.byok?.secondaryEnabled ?? cur.byok.secondaryEnabled,
    },
    fab: { ...cur.fab, ...(patch.fab ?? {}) },
  };
  await storageSet(next);
  return next;
}
/** Effective engine order from priority. @param {{ priority?: string, byok?: { secondaryEnabled?: boolean } }} s */
export function engineOrder(s) {
  const paid = ["byok", ...(s.byok?.secondaryEnabled ? ["byok2"] : [])];
  const free = ["google", "mymemory"];
  return s.priority === "byok" ? [...paid, ...free] : [...free, ...paid];
}
