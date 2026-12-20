// @ts-check
// Compose panel (the writing overlay): type or paste; after a short pause the
// paragraphs translate in place. Incremental — only paragraphs that are new or
// changed since the last pass hit the engine; repeats hit the background
// cache. Copy takes the whole translation. No textarea events are touched on
// the page: this panel is entirely our own UI.
import { createShadowHost, shadowStyle } from "./shadow.js";
import { ext, pageLang, requestTranslate } from "./ext.js";
import { loadSettings } from "./settings.js";
import { t } from "./i18n.js";
import { LANGS } from "./langs.js";

const HOST_ID = "xlt-compose-host";
const CSS = [
  ".cmp{position:fixed;z-index:2147483647;right:24px;top:72px;width:440px;max-width:calc(100vw - 32px);",
  "max-height:calc(100vh - 104px);display:flex;flex-direction:column;",
  "background:#111;color:#fff;border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.35);",
  "font-family:system-ui,sans-serif;font-size:14px;line-height:1.5}",
  ".head{display:flex;align-items:center;justify-content:space-between;padding:10px 12px 6px;cursor:move;user-select:none}",
  ".head span{font-size:13px;font-weight:600}",
  ".x{background:transparent;color:#999;border:none;font-size:14px;cursor:pointer;padding:0 4px}",
  ".cmp textarea{box-sizing:border-box;width:calc(100% - 24px);margin:0 12px;min-height:120px;",
  "resize:vertical;background:#1b2029;color:#fff;border:1px solid #333;border-radius:8px;",
  "padding:8px 10px;font:inherit;line-height:1.5}",
  ".cmp textarea:focus{outline:none;border-color:#0ea5e9}",
  ".tabs{display:flex;gap:3px;padding:0 12px 6px;flex-wrap:nowrap}",
  ".tab{background:transparent;color:#999;border:none;border-radius:6px;padding:3px 7px;",
  "font-size:12px;cursor:pointer;font-family:inherit;white-space:nowrap}",
  ".tab.active{background:#0ea5e9;color:#fff}",
  ".out{flex:1;overflow:auto;padding:10px 12px 4px;white-space:pre-wrap;word-break:break-word}",
  ".para{margin:0 0 10px}",
  ".para:last-child{margin-bottom:2px}",
  ".para.dim{color:#9ca3af}",
  ".status{padding:0 12px 4px;font-size:11px;color:#7dd3fc;min-height:16px}",
  ".row{display:flex;gap:8px;padding:0 12px 10px}",
  ".row button{background:#333;color:#fff;border:none;border-radius:6px;",
  "padding:4px 10px;font-size:12px;cursor:pointer;font-family:inherit}",
  ".row button.keep{background:#0c4a6e}",
].join("");

let shell = null;
let ta = null;
let out = null;
let status = null;
let timer = 0;
let pass = 0;
let draft = ""; // survives close/reopen (accidental × must not eat the text)
/** para → translation for the current pass's target (cleared on target change) */
const done = new Map();
let doneTarget = "";
/** Panel-local target: null = follow the global setting; a tab click pins it
 * for this draft (the global switch no longer overrides it). */
let composeLang = null;
/** @type {((changes: any, area: string) => void) | null} */
let onChange = null;

/** Open (or focus) the compose panel. The floating-ball rail button calls this. */
/** @param {{left?: number, top?: number}} [anchor] viewport point where the
 * panel's near edge should sit — floating.js passes the BALL column so the
 * panel flies out to the page side and never covers the ball or its rail. */
export function openCompose(anchor) {
  if (shell) {
    ta?.focus();
    return;
  }
  mount(anchor);
}
export function closeCompose() {
  teardown();
}

function teardown() {
  clearTimeout(timer);
  timer = 0;
  pass++;
  shell?.unmount();
  shell = null;
  ta = null;
  out = null;
  status = null;
  if (onChange) ext?.storage?.onChanged?.removeListener?.(onChange);
  onChange = null;
  done.clear(); // background cache still absorbs repeats on the next pass
  doneTarget = "";
  composeLang = null;
}

/** @param {{left?: number, top?: number}} [anchor] */
function mount(anchor) {
  const created = createShadowHost(HOST_ID);
  if (!created) return;
  shell = created;
  shell.root.appendChild(shadowStyle(CSS));
  const panel = document.createElement("div");
  panel.className = "cmp";
  // Our own chrome must be invisible to the page: never let these events leak.
  for (const type of ["mousedown", "mouseup", "click", "keydown"]) {
    panel.addEventListener(type, (e) => e.stopPropagation());
  }
  const head = document.createElement("div");
  head.className = "head";
  const title = document.createElement("span");
  title.textContent = t("compose");
  const x = document.createElement("button");
  x.className = "x";
  x.textContent = "×";
  x.addEventListener("click", teardown);
  head.appendChild(title);
  head.appendChild(x);
  // Drag by the header: no persistence — the next open re-anchors beside the
  // ball column, which is the position that can never cover anything.
  let dragOff = null;
  head.addEventListener("pointerdown", (e) => {
    if (e.target === x || !Number.isFinite(e.clientX)) return;
    const r = panel.getBoundingClientRect?.() ?? { left: 0, top: 0 };
    dragOff = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    try {
      panel.setPointerCapture?.(e.pointerId);
    } catch {
      /* test stub */
    }
  });
  head.addEventListener("pointermove", (e) => {
    if (!dragOff || !Number.isFinite(e.clientX)) return;
    panel.style.left = Math.round(Math.max(4, Math.min(window.innerWidth - 60, e.clientX - dragOff.dx))) + "px";
    panel.style.top = Math.round(Math.max(4, Math.min(window.innerHeight - 60, e.clientY - dragOff.dy))) + "px";
    panel.style.right = "";
  });
  head.addEventListener("pointerup", () => {
    dragOff = null;
  });
  head.addEventListener("pointercancel", () => {
    dragOff = null;
  });
  ta = document.createElement("textarea");
  ta.placeholder = t("composePlaceholder");
  ta.value = draft;
  ta.addEventListener("input", () => {
    draft = ta.value || "";
    schedule();
  });
  // Language tabs — same seven as the selection panel. A click pins the
  // draft's language (global switches stop overriding); close resets the pin.
  const tabs = document.createElement("div");
  tabs.className = "tabs";
  for (const [code, label, short] of LANGS) {
    const b = document.createElement("button");
    b.className = "tab";
    b.textContent = short ?? label;
    b.title = label;
    b.dataset.code = code;
    b.addEventListener("click", () => {
      if (composeLang === code) return;
      composeLang = code;
      done.clear();
      doneTarget = "";
      for (const t of shell?.root.querySelectorAll(".tab") ?? []) {
        if (t.dataset.code === code) t.classList.add("active");
        else t.classList.remove("active");
      }
      if (paras().length) void translate();
    });
    tabs.appendChild(b);
  }
  // Global target switched while the panel is open → retranslate the draft.
  onChange = (changes, area) => {
    if (area !== "local" || !changes?.target || !shell) return;
    const next = changes.target.newValue;
    if (typeof next !== "string" || next === doneTarget) return;
    if (composeLang) return; // the draft's language is pinned by a tab click
    done.clear();
    doneTarget = "";
    if (paras().length) void translate();
  };
  ext?.storage?.onChanged?.addListener?.(onChange);
  out = document.createElement("div");
  out.className = "out";
  status = document.createElement("div");
  status.className = "status";
  const row = document.createElement("div");
  row.className = "row";
  const copy = document.createElement("button");
  copy.className = "keep";
  copy.textContent = t("copyResult");
  copy.addEventListener("click", async () => {
    const all = [...done.values()].filter(Boolean).join("\n\n");
    if (!all) return;
    try {
      await navigator.clipboard.writeText(all);
      copy.textContent = t("copied");
    } catch {
      copy.textContent = t("copyFailed");
    }
  });
  row.appendChild(copy);
  panel.appendChild(head);
  panel.appendChild(tabs);
  panel.appendChild(ta);
  panel.appendChild(out);
  panel.appendChild(status);
  panel.appendChild(row);
  shell.root.appendChild(panel);
  if (anchor && typeof anchor.left === "number") {
    // Fly out beside the ball column (same contract as the 232px panels):
    // anchor.left is the panel's LEFT edge already computed by floating.js.
    const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    panel.style.left = Math.round(cl(anchor.left, 8, Math.max(8, window.innerWidth - 448))) + "px";
    panel.style.top = Math.round(cl(anchor.top ?? 72, 8, Math.max(8, window.innerHeight - 320))) + "px";
    panel.style.right = "";
  }
  ta.focus();
  // Mark the effective default tab once settings are in (composeLang pin, else global)
  loadSettings()
    .then((s) => {
      const eff = composeLang || s.target || "zh-CN";
      for (const t of shell?.root.querySelectorAll(".tab") ?? []) {
        if (t.dataset.code === eff) t.classList.add("active");
        else t.classList.remove("active");
      }
    })
    .catch(() => {});
  if (draft.trim()) schedule(); // restore the last draft's translation
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => void translate(), 800);
  if (timer && typeof timer.unref === "function") timer.unref();
}

function paras() {
  return (ta?.value || "").split(/\n+/).map((s) => s.trim()).filter(Boolean);
}

async function translate() {
  if (!shell || !ta) return;
  const list = paras();
  const global_ = await loadSettings().then((s) => s.target || "zh-CN").catch(() => "zh-CN");
  const target = composeLang || global_;
  if (target !== doneTarget) {
    done.clear();
    doneTarget = target;
  }
  for (const k of [...done.keys()]) {
    if (!list.includes(k)) done.delete(k); // dropped from the draft
  }
  // done.has only: an engine returning an empty string is a COMPLETED pass,
  // not a failure — the old !done.get() check re-sent it every 800ms forever.
  const pending = list.filter((p) => !done.has(p));
  const gen = ++pass;
  if (pending.length) {
    if (status) status.textContent = t("translating");
    try {
      const { texts, engine } = await requestTranslate(pending, target, pageLang());
      if (gen !== pass || !shell) return; // newer pass or closed
      pending.forEach((p, i) => done.set(p, texts[i] ?? ""));
      if (status) status.textContent = t("doneN", list.length, engine);
    } catch (e) {
      if (gen !== pass || !shell) return;
      if (status) status.textContent = t("failed") + (e instanceof Error ? e.message : String(e));
    }
  }
  render(list);
}

/** @param {string[]} list */
function render(list) {
  if (!out) return;
  out.textContent = "";
  if (!list.length) return;
  for (const p of list) {
    const div = document.createElement("div");
    div.className = "para" + (done.has(p) ? "" : " dim");
    div.textContent = done.get(p) ?? "…";
    out.appendChild(div);
  }
}
