// @ts-check
// Selection translation: select text → panel BELOW the selection (never covering
// it) with language tabs on top. Default tab = page target (中文 unless changed).
// First open auto-translates; tab switches hit the background cache, not network.
import { createShadowHost, shadowStyle, inOwnUi } from "./shadow.js";
import { avoidBall } from "./floating.js";
import { ext, pageLang, requestDict, requestTranslate } from "./ext.js";
import { isSingleWord } from "./dict.js";
import { engineLabel } from "./engines.js";
import { loadSettings } from "./settings.js";
import { LANGS } from "./langs.js";
import { t } from "./i18n.js";
const HOST_ID = "xlt-sel-host";
// Compact one-row tabs: 简 / 繁 / EN / JP / KO / FR / DE. Two-step flow —
// selecting text only offers a 译 chip; translation starts when it's clicked,
// so plain copy/select never gets hijacked.
export const LANG_TABS = LANGS.map(([code, label, short]) => ({ code, label, short: short ?? label }));
const CSS = [
  ".chip{position:fixed;z-index:2147483647;height:26px;min-width:26px;padding:0 8px;border-radius:13px;",
  "background:#111;color:#fff;border:none;font-size:12px;font-weight:600;cursor:pointer;",
  "box-shadow:0 2px 8px rgba(0,0,0,.28);font-family:system-ui,sans-serif}",
  ".panel{position:fixed;z-index:2147483647;width:320px;max-height:80vh;overflow:auto;",
  "background:#111;color:#fff;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.35);",
  "font-family:system-ui,sans-serif;font-size:14px;line-height:1.5}",
  ".para{margin:0 0 10px}",
  ".para:last-child{margin-bottom:0}",
  ".tabs{display:flex;gap:3px;align-items:center;padding:8px 10px 0;flex-wrap:nowrap}",
  ".tab{background:transparent;color:#999;border:none;border-radius:6px;padding:3px 7px;",
  "font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}",
  ".tab.active{background:#0ea5e9;color:#fff}",
  ".x{margin-left:auto;background:transparent;color:#999;border:none;font-size:14px;cursor:pointer;padding:0 4px}",
  ".body{padding:8px 12px 4px;white-space:pre-wrap;word-break:break-word}",
  ".tag{display:inline-block;font-size:11px;color:#7dd3fc;background:#0c4a6e;",
  "border-radius:4px;padding:1px 6px;margin:0 12px 8px}",
  ".row{display:flex;gap:8px;padding:0 12px 10px}",
  ".row button{background:#333;color:#fff;border:none;border-radius:6px;",
  "padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit}",
  ".dh{font-size:16px;font-weight:700;margin-bottom:6px}",
  ".dph{font-size:12px;font-weight:400;color:#9ca3af;margin-left:8px}",
  ".dpos{font-size:11px;color:#7dd3fc;background:#0c4a6e;border-radius:4px;padding:1px 6px;margin-left:8px}",
  ".dsense{font-size:13.5px;line-height:1.6;padding-left:10px;position:relative}",
  ".dsense::before{content:'•';position:absolute;left:0;color:#0ea5e9}",
  ".dex{font-size:12.5px;color:#d1d5db;margin-top:6px;padding-left:10px;border-left:2px solid #333}",
  ".dex.dst{color:#9ca3af;border-left-color:#0ea5e9;margin-top:2px}",
].join("");
let shell = null;
let currentText = "";
let currentLang = "zh-CN";
let currentResult = "";
let selectionOn = true;
/** Global switch from the floating-ball menu / popup. */
export function setSelectionEnabled(v) {
  selectionOn = v !== false;
  if (!selectionOn) dismiss();
}
function dismiss() {
  shell?.unmount();
  shell = null;
  currentText = "";
  currentResult = "";
  // hostContainer is NOT cleared here: mount() re-dismisses on the
  // chip→panel transition and must keep mounting into the same popover.
}
// Popover layers (menus, dialogs, tooltips) close on ANY outside click — and
// a host under <html> IS an outside click. So inside a popover the chip and
// panel mount INTO the popover element: clicks on them stay inside the layer,
// the popover stays open, and the panel keeps its own readable card style
// (embedding raw text into the page flow collided with the rows below).
const POPOVER_SEL = [
  "[popover]",
  "[role='menu'],[role='dialog'],[role='listbox'],[role='tooltip'],[role='grid']",
  "[data-radix-popper-content-wrapper]",
  ".tippy-box,.MuiPopover-root",
].join(",");
/** @type {HTMLElement | null} popover the current chip/panel lives in */
let hostContainer = null;
/** Duck-typed (no instanceof): works across frames and in DOM-stub tests.
 * @param {Selection} sel @returns {HTMLElement | null} */
function popoverOf(sel) {
  const n = sel.anchorNode;
  const el = /** @type {any} */ (n && n.nodeType === 1 ? n : n?.parentElement);
  return el?.closest?.(POPOVER_SEL) ?? null;
}
/** Position within the popover when the chip/panel lives inside one.
 * @param {HTMLElement} node @param {DOMRect} selRect @param {number} w */
function placeInside(node, selRect, w) {
  const pr = hostContainer?.getBoundingClientRect?.();
  node.style.position = "absolute";
  if (!pr || (!pr.width && !pr.height)) {
    node.style.left = "8px";
    node.style.top = "8px";
    return;
  }
  const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  node.style.left = Math.round(cl(selRect.left - pr.left, 4, Math.max(4, pr.width - w - 4))) + "px";
  const top = Math.round(cl(selRect.bottom - pr.top + 8, 4, Math.max(4, pr.height - 60)));
  node.style.top = top + "px";
  // Prefer showing everything: scroll only when the popover box cannot fit.
  node.style.maxHeight = Math.max(120, pr.height - top - 8) + "px";
}
/** Panel width: 320 default; with a selection, take the selection's own
 * width so the card aligns with the selected block (never past the cap:
 * popover width, else viewport). @param {DOMRect} [rect] */
function panelWidth(rect) {
  const pr = hostContainer?.getBoundingClientRect?.();
  const cap = pr && pr.width ? pr.width - 8 : window.innerWidth - 16;
  const want = Math.max(320, rect?.width || 0);
  return Math.round(Math.max(180, Math.min(want, cap)));
}
/** @param {DOMRect} rect */
function place(node, rect) {
  const w = panelWidth(rect);
  node.style.width = w + "px";
  if (hostContainer) {
    placeInside(node, rect, w);
    return;
  }
  const pad = 8;
  let left = Math.min(rect.left, window.innerWidth - w - pad);
  node.style.left = Math.max(pad, left) + "px";
  let top = rect.bottom + 8;
  if (top + 200 > window.innerHeight) top = Math.max(pad, rect.top - 208);
  node.style.top = Math.max(pad, top) + "px";
  // Full text, no scrollbar — unless it would leave the viewport.
  node.style.maxHeight = Math.max(120, window.innerHeight - top - 12) + "px";
  avoidBall(node); // THE rule: a panel never sits over the ball
}

function setBusy() {
  const b = shell?.root.querySelector(".body");
  if (b) b.textContent = t("translating");
  const tag = shell?.root.querySelector(".tag");
  if (tag) tag.textContent = currentLang;
}
/** @param {string[]} texts @param {string} engine */
function setResult(texts, engine) {
  currentResult = texts.filter(Boolean).join("\n\n");
  const b = shell?.root.querySelector(".body");
  if (b) {
    if (!texts.length) {
      b.textContent = "(empty)";
    } else {
      // One card per selected paragraph: the original's paragraphing is kept.
      b.textContent = "";
      for (const t of texts) {
        const p = document.createElement("div");
        p.className = "para";
        p.textContent = t;
        b.appendChild(p);
      }
    }
  }
  const tag = shell?.root.querySelector(".tag");
  if (tag) tag.textContent = engineLabel(engine);
}
/** @param {string} lang */
function setLang(lang) {
  currentLang = lang;
  for (const t of shell?.root.querySelectorAll(".tab") ?? []) {
    if (t.dataset.code === lang) t.classList.add("active");
    else t.classList.remove("active");
  }
}
/** @param {string} engine */
function setEngineTag(engine) {
  const tag = shell?.root.querySelector(".tag");
  if (tag) tag.textContent = engineLabel(engine);
}
/** Render a dictionary entry into the panel body. @param {any} e */
function renderDict(e) {
  const b = shell?.root.querySelector(".body");
  if (!b) return false;
  b.textContent = "";
  const head = document.createElement("div");
  head.className = "dh";
  head.textContent = e.word || "";
  if (e.phonetic) {
    const ph = document.createElement("span");
    ph.className = "dph";
    ph.textContent = e.phonetic;
    head.appendChild(ph);
  }
  if (e.pos) {
    const pos = document.createElement("span");
    pos.className = "dpos";
    pos.textContent = e.pos;
    head.appendChild(pos);
  }
  b.appendChild(head);
  for (const sense of e.senses ?? []) {
    const li = document.createElement("div");
    li.className = "dsense";
    li.textContent = sense;
    b.appendChild(li);
  }
  for (const ex of e.examples ?? []) {
    if (ex.src) {
      const s1 = document.createElement("div");
      s1.className = "dex";
      s1.textContent = ex.src;
      b.appendChild(s1);
    }
    if (ex.dst) {
      const s2 = document.createElement("div");
      s2.className = "dex dst";
      s2.textContent = ex.dst;
      b.appendChild(s2);
    }
  }
  return true;
}
async function run() {
  if (!shell || !currentText) return;
  setBusy();
  // A single word deserves a dictionary entry (phonetic + senses + examples);
  // free engines can't produce that, so ask the model first, then fall back.
  if (isSingleWord(currentText)) {
    const entry = await requestDict(currentText, currentLang);
    if (!shell || !currentText) return;
    if (entry && renderDict(entry)) {
      setEngineTag("byok");
      return;
    }
  }
  // Split the selection into its own paragraphs and translate them as
  // separate strings: the reply keeps the original paragraphing instead of
  // a merged blob.
  const paras = currentText.split(/\n+/).map((s) => s.trim()).filter(Boolean);
  try {
    const { texts, engine } = await requestTranslate(paras, currentLang, pageLang());
    if (!shell || !currentText) return; // dismissed mid-flight
    setResult(texts, engine);
  } catch (e) {
    if (!shell) return;
    setResult([t("failed") + (e instanceof Error ? e.message : String(e))], "!");
  }
}

/** @param {string} lang */
function onTab(lang) {
  if (!shell || lang === currentLang) return;
  setLang(lang);
  void run();
}
function mount() {
  dismiss();
  const created = createShadowHost(HOST_ID, hostContainer);
  if (!created) return null;
  shell = created;
  shell.root.appendChild(shadowStyle(CSS));
  const panel = document.createElement("div");
  panel.className = "panel";
  const tabs = document.createElement("div");
  tabs.className = "tabs";
  for (const { code, short } of LANG_TABS) {
    const b = document.createElement("button");
    b.className = "tab";
    if (code === currentLang) b.classList.add("active");
    b.textContent = short;
    b.title = LANG_TABS.find((l) => l.code === code)?.label ?? code;
    b.dataset.code = code;
    b.addEventListener("click", () => onTab(code));
    tabs.appendChild(b);
  }
  const x = document.createElement("button");
  x.className = "x";
  x.textContent = "×";
  x.addEventListener("click", dismiss);
  tabs.appendChild(x);
  const body = document.createElement("div");
  body.className = "body";
  body.textContent = t("translating");
  const tag = document.createElement("div");
  tag.className = "tag";
  tag.textContent = currentLang;
  const row = document.createElement("div");
  row.className = "row";
  const copy = document.createElement("button");
  copy.textContent = t("copy");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(currentResult);
      copy.textContent = t("copied");
    } catch {
      copy.textContent = t("copyFailed");
    }
  });
  const close = document.createElement("button");
  close.textContent = t("close");
  close.addEventListener("click", dismiss);
  row.appendChild(copy);
  row.appendChild(close);
  panel.appendChild(tabs);
  panel.appendChild(body);
  panel.appendChild(tag);
  panel.appendChild(row);
  // Panel clicks must not reach the popover's own handlers (menu item
  // activation, outside-click close): our chrome is invisible to the layer.
  for (const type of ["mousedown", "mouseup", "click"]) {
    panel.addEventListener(type, (e) => e.stopPropagation());
  }
  shell.root.appendChild(panel);
  const sel = window.getSelection?.();
  const rect = sel && sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  if (rect) place(panel, rect);
  return panel;
}
/** Minimal 译 chip shown right after a selection. Clicking it opens the panel
 * and starts translating; doing nothing (just copying) never translates. */
function mountChip(rect) {
  dismiss();
  const created = createShadowHost(HOST_ID, hostContainer);
  if (!created) return null;
  shell = created;
  shell.root.appendChild(shadowStyle(CSS));
  const chip = document.createElement("button");
  chip.className = "chip";
  chip.textContent = t("translate");
  chip.title = t("translate");
  // Keep the click from reaching the popover's own handlers (menu item
  // activation, outside-click logic): our chrome must be invisible to it.
  for (const type of ["mousedown", "mouseup", "click"]) {
    chip.addEventListener(type, (e) => e.stopPropagation());
  }
  chip.addEventListener("click", () => {
    const text = currentText;
    const openPanel = mount(); // mount() dismisses the chip host and builds anew
    if (openPanel) {
      currentText = text;
      void run();
    }
  });
  shell.root.appendChild(chip);
  const r = rect ?? { left: 20, top: 20, right: 40, bottom: 40 };
  const CHIP_W = 44;
  if (hostContainer) {
    placeInside(chip, /** @type {DOMRect} */ (/** @type {unknown} */ (r)), CHIP_W, 30);
    return chip;
  }
  chip.style.left = Math.max(8, Math.min(r.right + 6, window.innerWidth - CHIP_W - 8)) + "px";
  chip.style.top = Math.max(8, Math.min(r.top - 6, window.innerHeight - 34)) + "px";
  return chip;
}
function check() {
  if (!selectionOn) {
    dismiss();
    return;
  }
  const sel = window.getSelection?.();
  const text = (sel?.toString() ?? "").trim();
  if (!sel || sel.isCollapsed || text.length < 2 || text.length > 2000) {
    dismiss();
    return;
  }
  if (text === currentText && shell) return;
  // Inside a popover the chip/panel must live IN the layer (a host under
  // <html> is an outside click and closes it). Two-step flow stays identical.
  hostContainer = popoverOf(sel);
  const rect = sel.rangeCount ? sel.getRangeAt(0).getBoundingClientRect() : null;
  if (mountChip(rect)) currentText = text;
}
export function watchSelection() {
  if (typeof document === "undefined" || window.top !== window.self) return;
  let t = 0;
  // Clicking ×/tabs/copy inside the panel ends with a mouseup while the page
  // selection is still there — without this flag the debounced check would
  // instantly reopen what the user just closed.
  let suppressNextCheck = false;
  const debounced = () => {
    clearTimeout(t);
    t = setTimeout(() => {
      if (suppressNextCheck) {
        suppressNextCheck = false;
        return;
      }
      check();
    }, 120);
  };
  loadSettings()
    .then((s) => {
      if (LANG_TABS.some((l) => l.code === s.target)) currentLang = s.target;
    })
    .catch(() => {});
  document.addEventListener("mouseup", debounced);
  document.addEventListener("keyup", debounced);
  document.addEventListener("mousedown", (e) => {
    // press inside ANY of our floating UI (fab, its panel, this panel, input
    // card): swallow the coming mouseup so the surviving page selection can't
    // reopen what the user just closed (drag-ball and settings clicks included)
    if (inOwnUi(e)) {
      suppressNextCheck = true;
      return;
    }
    if (shell) dismiss();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") dismiss();
  });
  document.addEventListener("scroll", () => dismiss(), { capture: true, passive: true });
}
