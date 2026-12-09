// @ts-check
// Input-box injection: focus a LONG-FORM field (textarea or rich-text editor)
// → small 译 button anchored to it → result card with one section per
// configured input target, each with its own 替换/追加/复制. Never wipes the
// original. Page translation uses settings.target; input uses inputTargets.
// Single-line <input> is deliberately skipped: translating a search box etc.
// is noise; big text is where translation is actually needed.
import { createShadowHost, shadowStyle } from "./shadow.js";
import { pageLang, requestTranslate } from "./ext.js";
import { engineLabel } from "./engines.js";
import { loadSettings } from "./settings.js";
import { langLabel, langShort } from "./langs.js";
import { t } from "./i18n.js";
const HOST_ID = "xlt-input-host";
const CSS = [
  ".go{position:fixed;z-index:2147483647;height:26px;padding:0 10px;border-radius:13px;",
  "background:#111;color:#fff;border:none;font-size:12px;font-weight:600;cursor:pointer;",
  "box-shadow:0 2px 8px rgba(0,0,0,.28);font-family:system-ui,sans-serif}",
  ".card{position:fixed;z-index:2147483647;width:320px;max-height:300px;overflow:auto;",
  "background:#111;color:#fff;border-radius:10px;box-shadow:0 6px 20px rgba(0,0,0,.35);",
  "font-family:system-ui,sans-serif;font-size:14px;line-height:1.5}",
  ".head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 2px}",
  ".head span{font-size:13px;font-weight:600}",
  ".x{background:transparent;color:#999;border:none;font-size:14px;cursor:pointer;padding:0 4px}",
  ".sec{border-top:1px solid #222;padding:8px 0 2px}",
  ".sec:first-of-type{border-top:none}",
  ".shead{display:flex;align-items:center;gap:8px;padding:0 12px 2px}",
  ".sname{font-size:12px;font-weight:600;color:#7dd3fc}",
  ".stag{font-size:11px;color:#7dd3fc;background:#0c4a6e;border-radius:4px;padding:1px 6px}",
  ".body{padding:6px 12px 4px;white-space:pre-wrap;word-break:break-word}",
  ".row{display:flex;gap:8px;padding:0 12px 10px;flex-wrap:wrap}",
  ".row button{background:#333;color:#fff;border:none;border-radius:6px;",
  "padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit}",
  ".row button.keep{background:#0c4a6e}",
].join("");
let shell = null;
let field = null;
let dismissTimer = 0;
let cardOpen = false; // result card showing: focusout must not kill it
function dismiss() {
  clearTimeout(dismissTimer);
  dismissTimer = 0;
  cardOpen = false;
  shell?.unmount();
  shell = null;
  field = null;
  candidate = null;
}
/** Structural eligibility: a writable long-form area (textarea or block editor)
 * that does not own a native dropdown. Height is checked separately: fields
 * start short and grow while you type, so a short field is a *candidate* that
 * earns the chip once it grows past the gate. @param {Element} el */
function isWritable(el) {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable && el.getAttribute("contenteditable") === "false") return false;
  const anyEl = /** @type {any} */ (el);
  if (anyEl.disabled || el.getAttribute("readonly") != null) return false;
  const ac = el.getAttribute("autocomplete");
  if (ac && ac !== "off") return false; // the browser owns this field's dropdown
  if (!(el instanceof HTMLTextAreaElement) && !el.isContentEditable) return false;
  return true;
}
/** Only real long-form writing areas get the 译 chip. Everything that owns a
 * native dropdown (single-line inputs, autocomplete fields, role=textbox
 * widgets) is excluded: anchoring a button there fought the browser's own
 * autocomplete and stole focus. Height thresholds keep one-line composers and
 * search boxes out too. @param {Element} el */
function isTextField(el) {
  if (!isWritable(el)) return false;
  const r = el.getBoundingClientRect();
  if (el instanceof HTMLTextAreaElement) return r.height >= 54;
  if (el.isContentEditable) return r.height >= 44;
  return false;
}
let candidate = null; // focused writable field, still too short for the chip
/** @param {Element} el */
function getText(el) {
  if (el instanceof HTMLTextAreaElement) return el.value;
  return (el.textContent ?? "").trim();
}
/** @param {Element} el @param {string} text */
function setText(el, text) {
  if (el instanceof HTMLTextAreaElement) {
    try {
      el.focus();
      el.setSelectionRange(0, el.value.length);
      if (document.execCommand("insertText", false, text)) {
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.setSelectionRange(text.length, text.length);
        return;
      }
    } catch {
      /* execCommand unavailable (or test stub): fall through to the setter hack */
    }
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(el, text);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    try {
      el.setSelectionRange(text.length, text.length);
    } catch {
      /* cosmetic only */
    }
  } else if (el instanceof HTMLElement) {
    el.focus();
    if (!document.execCommand("selectAll", false) || !document.execCommand("insertText", false, text)) {
      el.textContent = text;
    }
  }
}
/** @param {Element} el @param {string} text append below the original, keep it */
function appendText(el, text) {
  if (el instanceof HTMLTextAreaElement) {
    setText(el, (getText(el).trimEnd() + "\n" + text).trimStart());
  } else if (el instanceof HTMLElement) {
    el.focus();
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      sel?.removeAllRanges();
      sel?.addRange(range);
      if (document.execCommand("insertText", false, "\n" + text)) return;
    } catch {
      /* fall through */
    }
    el.textContent = (getText(el).trimEnd() + "\n" + text).trimStart();
  }
}
/** Put the chip OUTSIDE the field box so it never covers what the user types:
 * right of the field when there is room, else left, else just above, else
 * just below. @param {HTMLElement} go @param {Element} el */
function placeChip(go, el) {
  const H = 26;
  const W = go.offsetWidth || 44; // "译" is wider than a square: measure it
  const GAP = 6;
  const r = el.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  let left;
  let top = clamp(r.top + r.height / 2 - H / 2, 4, vh - H - 4);
  if (r.right + GAP + W <= vw - 4) left = r.right + GAP;
  else if (r.left - GAP - W >= 4) left = r.left - GAP - W;
  else {
    // full-width field: sit in the toolbar row above it, right-aligned
    left = clamp(r.right - W, 4, vw - W - 4);
    top = r.top - H - GAP >= 4 ? r.top - H - GAP : r.bottom + GAP;
  }
  go.style.left = Math.round(left) + "px";
  go.style.top = Math.round(top) + "px";
}
/** @param {Element} el */
function anchor(el) {
  dismiss();
  field = el;
  const created = createShadowHost(HOST_ID);
  if (!created) return;
  shell = created;
  shell.root.appendChild(shadowStyle(CSS));
  const go = document.createElement("button");
  go.className = "go";
  go.textContent = t("translate");
  go.addEventListener("click", () => void onGo());
  shell.root.appendChild(go); // append first: offsetWidth drives real placement
  placeChip(go, el);
}
async function onGo() {
  if (!shell || !field) return;
  // the click that got us here blurred the field → a focusout dismiss is
  // already ticking; the card (built below) is never under the mouse,
  // so the :hover check would always kill it. Cancel and take over.
  clearTimeout(dismissTimer);
  dismissTimer = 0;
  const src = getText(field).trim();
  if (!src) return;
  const el = field;
  // rebuild card
  shell.root.querySelector(".card")?.remove();
  shell.root.querySelector(".go")?.remove();
  cardOpen = true;
  // One section per configured input target: what I typed → each of X/Y/Z.
  // Loaded fresh per open so a settings change applies without refocus.
  let targets = ["en"];
  try {
    const s = await loadSettings();
    if (Array.isArray(s.inputTargets) && s.inputTargets.length) targets = [...s.inputTargets];
  } catch {
    /* defaults stand */
  }
  if (!shell || !field) return;
  const card = document.createElement("div");
  card.className = "card";
  const head = document.createElement("div");
  head.className = "head";
  const title = document.createElement("span");
  title.textContent = t("inputTargets");
  head.appendChild(title);
  const x = document.createElement("button");
  x.className = "x";
  x.textContent = "×";
  x.addEventListener("click", dismiss);
  head.appendChild(x);
  card.appendChild(head);
  /** @type {{ code: string, body: HTMLElement, tag: HTMLElement, result: string }[]} */
  const sections = [];
  for (const code of targets) {
    const sec = document.createElement("div");
    sec.className = "sec";
    const shead = document.createElement("div");
    shead.className = "shead";
    const name = document.createElement("span");
    name.className = "sname";
    name.textContent = `${langShort(code)} · ${langLabel(code)}`;
    shead.appendChild(name);
    const tag = document.createElement("span");
    tag.className = "stag";
    tag.textContent = t("translating");
    shead.appendChild(tag);
    sec.appendChild(shead);
    const p = document.createElement("div");
    p.className = "body";
    p.textContent = "…";
    sec.appendChild(p);
    const row = document.createElement("div");
    row.className = "row";
    const sec0 = { code, body: p, tag, result: "" };
    const replace = document.createElement("button");
    replace.textContent = t("replace");
    replace.addEventListener("click", () => {
      if (sec0.result) setText(el, sec0.result);
      dismiss();
    });
    const append = document.createElement("button");
    append.textContent = t("append");
    append.className = "keep";
    append.addEventListener("click", () => {
      if (sec0.result) appendText(el, sec0.result);
      dismiss();
    });
    const copy = document.createElement("button");
    copy.textContent = t("copy");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(sec0.result);
        dismiss(); // copied: nothing left to do here
      } catch {
        copy.textContent = t("copyFailed");
      }
    });
    row.appendChild(replace);
    row.appendChild(append);
    row.appendChild(copy);
    sec.appendChild(row);
    card.appendChild(sec);
    sections.push(sec0);
  }
  shell.root.appendChild(card);
  placeCard(card, el);
  await Promise.all(
    sections.map(async (sec0) => {
      try {
        const { texts, engine } = await requestTranslate([src], sec0.code, pageLang());
        if (!shell || !field) return;
        sec0.result = texts[0] ?? "";
        sec0.body.textContent = sec0.result || t("empty");
        sec0.tag.textContent = engineLabel(engine);
      } catch (e) {
        if (!shell || !field) return;
        sec0.body.textContent = t("failed") + (e instanceof Error ? e.message : String(e));
        sec0.tag.textContent = "!";
      }
    }),
  );
}
/** Keep the whole card on-screen AND pinned to the field: below it when
 * there's room, otherwise above it. Called on open and on scroll/zoom while
 * open (a scroll that merely reveals the focused field must move the card,
 * not kill it — that was the other half of the 一闪而过 bug).
 * @param {HTMLElement} card @param {Element} el */
function placeCard(card, el) {
  const r = el.getBoundingClientRect();
  const CARD_W = 320;
  const cardH = card.getBoundingClientRect?.().height || 180;
  const left = Math.max(8, Math.min(r.left, window.innerWidth - CARD_W - 8));
  const below = r.bottom + 8;
  const top = below + cardH <= window.innerHeight - 8 ? below : Math.max(8, r.top - cardH - 8);
  card.style.left = left + "px";
  card.style.top = top + "px";
}

export function watchInputs() {
  if (typeof document === "undefined" || window.top !== window.self) return;
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape" && shell) dismiss();
    },
    true,
  );
  document.addEventListener("focusin", (e) => {
    const t = /** @type {Element | null} */ (e.target);
    if (!t || !(t instanceof HTMLElement)) {
      candidate = null;
      return;
    }
    if (isTextField(t)) {
      candidate = null;
      if (t !== field) anchor(t);
    } else {
      // writable but too short (auto-grow composer): remember it; the input
      // handler below anchors it once typing pushes it past the gate
      candidate = isWritable(t) ? t : null;
    }
  });
  // Blur alone must not kill the widget: clicking 译 blurs the field instantly,
  // and the card lands outside the pointer, so a :hover test always dismisses
  // it ("div一闪而过"). Only auto-dismiss when no card is open.
  document.addEventListener("focusout", () => {
    if (cardOpen) return; // card has explicit 写入/复制/关闭
    clearTimeout(dismissTimer);
    dismissTimer = setTimeout(() => {
      dismissTimer = 0;
      if (cardOpen) return;
      if (!shell?.host.matches?.(":hover")) dismiss();
    }, 150);
    if (dismissTimer && typeof dismissTimer.unref === "function") dismissTimer.unref();
  });
  // Auto-growing composers (textarea that expands while you type) move the
  // field's edges; the chip and card follow it instead of drifting inside.
  document.addEventListener(
    "input",
    (e) => {
      const t = /** @type {Element | null} */ (e.target);
      if (!shell && t && t === candidate && isTextField(t)) {
        anchor(t); // grew tall enough while typing
        return;
      }
      if (!shell || !field || e.target !== field) return;
      const go = shell.root.querySelector(".go");
      if (go) placeChip(go, field);
      const card = shell.root.querySelector(".card");
      if (card) placeCard(card, field);
    },
    true,
  );
  // While the card is open, page scrolls (keyboard popups, reveal-on-focus)
  // only move the card with its field — they must not kill it mid-read.
  document.addEventListener(
    "scroll",
    () => {
      if (cardOpen && shell && field) {
        const card = shell.root.querySelector(".card");
        if (card) placeCard(card, field);
        return;
      }
      dismiss();
    },
    { capture: true, passive: true },
  );
}
