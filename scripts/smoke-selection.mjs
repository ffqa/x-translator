// @ts-check
// Smoke test: selection panel (tabs, default lang, per-tab translate, dismiss).
// Run: node scripts/smoke-selection.mjs
function cls() {
  const s = new Set();
  return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) };
}
function makeEl(tag = "div") {
  const children = [];
  const e = {
    tagName: tag,
    nodeType: 1,
    children,
    attrs: {},
    style: {},
    listeners: {},
    dataset: {},
    id: "",
    className: "",
    textContent: "",
    classList: cls(),
    shadowRoot: null,
    parent: null,
    appendChild(c) {
      children.push(c);
      c.parent = e;
      return c;
    },
    setAttribute(k, v) {
      e.attrs[k] = String(v);
    },
    getAttribute(k) {
      return e.attrs[k] ?? null;
    },
    removeAttribute(k) {
      delete e.attrs[k];
    },
    get nextElementSibling() {
      if (!e.parent) return null;
      const sibs = e.parent.children;
      return sibs[sibs.indexOf(e) + 1] ?? null;
    },
    insertAdjacentElement(_pos, node) {
      const idx = e.parent.children.indexOf(e);
      node.parent = e.parent;
      e.parent.children.splice(idx + 1, 0, node);
      return node;
    },
    closest(sel) {
      for (const part of sel.split(",").map((s) => s.trim())) {
        let n = e;
        while (n) {
          if (part.startsWith("[") && part.endsWith("]")) {
            const kv = part.slice(1, -1).split("=");
            const key = kv[0];
            const want = kv[1]?.replace(/'/g, "");
            if (n.attrs?.[key] !== undefined && (want === undefined || n.attrs[key] === want)) return n;
          } else if (part.startsWith(".")) {
            if ((n.className || "").split(" ").includes(part.slice(1))) return n;
          } else if (n.tagName === part.toUpperCase()) return n;
          n = n.parent;
        }
      }
      return null;
    },
    contains(n) {
      while (n) {
        if (n === e) return true;
        n = n.parent;
      }
      return false;
    },
    setAttribute() {},
    addEventListener(t, f) {
      (e.listeners[t] ??= []).push(f);
    },
    attachShadow() {
      const r = makeEl("#shadow");
      e.shadowRoot = r;
      return r;
    },
    querySelector(sel) {
      return e.querySelectorAll(sel)[0] ?? null;
    },
    querySelectorAll(sel) {
      const want = sel.startsWith(".") ? sel.slice(1) : null;
      const found = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (want && (c.className || "").split(" ").includes(want)) found.push(c);
          walk(c);
        }
      };
      if (e.shadowRoot) walk(e.shadowRoot);
      walk(e);
      return found;
    },
    remove() {
      if (e.parent) e.parent.children.splice(e.parent.children.indexOf(e), 1);
    },
    matches() {
      return false;
    },
    fire(t, ev) {
      for (const f of e.listeners[t] ?? []) f({ stopPropagation() {}, ...(ev ?? {}) });
    },
  };
  let text = "";
  Object.defineProperty(e, "textContent", {
    get: () => text + children.map((c) => c.textContent).join(""),
    set: (v) => {
      text = String(v);
      if (v === "") children.length = 0;
    },
  });
  return e;
}
const body = makeEl("body");
const docListeners = {};
let selText = "";
let selAnchor = null;
const sent = [];
// @ts-ignore
globalThis.window = {
  innerWidth: 1024,
  innerHeight: 768,
  getSelection: () => ({
    toString: () => selText,
    isCollapsed: selText.length === 0,
    rangeCount: 1,
    anchorNode: selAnchor,
    getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 100, top: 100, right: 600, bottom: 120, width: 500 }) }),
  }),
};
globalThis.window.self = globalThis.window;
globalThis.window.top = globalThis.window; // top frame, not iframe
// @ts-ignore
globalThis.document = {
  createElement: (t) => makeEl(t),
  getElementById: (id) => {
    const walk = (n) => {
      if (n.id === id) return n;
      for (const c of n.children) {
        const hit = walk(c);
        if (hit) return hit;
      }
      return null;
    };
    return walk(body);
  },
  addEventListener: (t, f) => ((docListeners[t] ??= []).push(f)),
  body,
};
// @ts-ignore
globalThis.chrome = {
  storage: { local: { get: (keys, cb) => cb({}), set: (o, cb) => cb?.() } },
  runtime: {
    sendMessage: async (msg) => {
      sent.push(msg);
      return { ok: true, texts: msg.texts.map((x) => `T:${msg.target}:${x}`), engine: "free" };
    },
  },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const fireDoc = (t, ev) => docListeners[t]?.forEach((f) => f(ev ?? {}));
const { watchSelection, LANG_TABS } = await import("../packages/core/src/selection.js");
ok(LANG_TABS.length === 7 && LANG_TABS[0].code === "zh-CN", "all seven tabs, Chinese first");
watchSelection();
await sleep(10);
// select text → ONLY a 译 chip appears. Nothing translates, nothing covers text.
selText = "hello world";
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 1, "chip mounted after selection");
const chip = body.children[0].querySelector(".chip");
ok(!!chip, "two-step: selection shows a 译 chip, not the panel");
ok(sent.length === 0, "selecting text alone does NOT translate (copy stays free)");
// clicking the chip opens the panel and translates
chip.fire("click");
await sleep(120);
const tabs = body.children[0].querySelectorAll(".tab");
ok(tabs.length === 7, "all seven compact tabs");
ok(tabs[0].classList.contains("active"), "default tab is Chinese");
ok(tabs.map((x) => x.textContent).join(",") === "简,繁,EN,JP,KO,FR,DE", "tabs use compact labels");
await sleep(80);
const panelBody = body.children[0].querySelector(".body");
ok(sent.length === 1 && sent[0].target === "zh-CN", "chip opens panel with page default target");
ok(panelBody.textContent === "T:zh-CN:hello world", "result shown in panel body");
ok(body.children[0].querySelector(".panel").style.width === "500px", `panel takes the selection's width (${body.children[0].querySelector(".panel").style.width})`);
// switch to JP → per-request target, same text
const jp = tabs.find((x) => x.dataset.code === "ja");
jp.fire("click");
await sleep(80);
ok(sent.length === 2 && sent[1].target === "ja", "JP tab requests Japanese");
ok(jp.classList.contains("active") && !tabs[0].classList.contains("active"), "active tab follows");
// click outside dismisses
fireDoc("mousedown", { composedPath: () => [] });
ok(body.children.length === 0, "outside click dismisses panel");
// short/empty selection shows nothing
selText = "x";
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 0, "too-short selection ignored");
// regression: × must stay closed while the selection persists
// (the × click's own mouseup used to retrigger check() and reopen it)
selText = "keep me";
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 1, "chip re-mounts for new selection");
const chipHost = body.children[0];
fireDoc("mousedown", { composedPath: () => [chipHost] });
chipHost.querySelector(".chip").fire("click"); // chip → panel (new host)
await sleep(120);
const panelHost = body.children[0];
ok(panelHost !== chipHost, "chip is replaced by the result panel");
fireDoc("mousedown", { composedPath: () => [panelHost] });
panelHost.querySelector(".x").fire("click");
ok(body.children.length === 0, "× closes panel");
fireDoc("mouseup"); // selection still there
await sleep(250);
ok(body.children.length === 0, "stays closed despite selection");
// regression: pressing our OTHER floating UI (fab/input card) must not reopen it either —
// the surviving page selection used to retrigger check() on the drag/settings mouseup
const { markUiHost } = await import("../packages/core/src/shadow.js");
selText = "still here";
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 1, "chip opens again");
const otherUi = { id: "xlt-fab-host" };
markUiHost(otherUi); // simulate the fab's marked host
fireDoc("mousedown", { composedPath: () => [otherUi] }); // e.g. fab drag starts
ok(body.children.length === 1, "fab press does not dismiss the chip");
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 1, "fab mouseup does not duplicate the chip");
// multi-paragraph selection: paragraphs are sent and rendered separately
selText = "First paragraph line one.\n\nSecond paragraph follows here.";
selAnchor = null; // not inside a popover
fireDoc("mouseup");
await sleep(250);
body.children[0].querySelector(".chip").fire("click");
await sleep(150);
const multiBody = body.children[0].querySelector(".body");
ok(multiBody.querySelectorAll(".para").length === 2, "two selected paragraphs → two cards");
ok(sent.at(-1).texts.length === 2, "paragraphs sent as separate strings");
ok(multiBody.textContent.includes(":First") && multiBody.textContent.includes(":Second"), "each paragraph translated separately");
fireDoc("mousedown", { composedPath: () => [] });
ok(body.children.length === 0, "multi test cleaned up");
// popover layer: a host under <html> is an outside click and would close the
// layer, so the chip AND panel mount INSIDE the popover element; the two-step
// flow (select → chip → translate) stays identical
const popover = makeEl("DIV");
popover.attrs = { role: "menu" };
popover.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400, width: 400, height: 300 });
const item = makeEl("LI");
const itemText = makeEl("DIV", "Delete this tweet forever and block");
item.appendChild(itemText);
popover.appendChild(item);
body.appendChild(popover);
const sentBefore = sent.length;
selText = "Delete this tweet forever and block";
selAnchor = itemText;
fireDoc("mouseup");
await sleep(250);
ok(sent.length === sentBefore, "selecting inside a popover does NOT auto-translate");
ok(body.children.length === 1, "popover chip host is not mounted under <html>");
const popHost = popover.children.find((c) => c.id === "xlt-sel-host");
ok(!!popHost && !!popHost.shadowRoot.querySelector(".chip"), "chip lives inside the popover");
const popChip = popHost.shadowRoot.querySelector(".chip");
ok(popChip.style.position === "absolute", "chip is absolutely positioned within the layer");
popChip.fire("click");
await sleep(120);
ok(sent.length === sentBefore + 1, "chip click starts the translation");
const popPanelHost = popover.children.find((c) => c.id === "xlt-sel-host");
ok(!!popPanelHost && !!popPanelHost.shadowRoot.querySelector(".panel"), "panel also lives inside the popover");
ok(popPanelHost.shadowRoot.querySelector(".panel").style.position === "absolute", "panel is absolutely positioned within the layer");
ok(popPanelHost.shadowRoot.querySelector(".body").textContent.startsWith("T:"), "panel renders the translation");
fireDoc("mousedown", { composedPath: () => [] }); // page click: popover contract dismisses us
ok(!popover.children.some((c) => c.id === "xlt-sel-host"), "outside click removes our chrome");
// default tab follows a global target switch while no panel is open
const selListeners = new Set();
globalThis.chrome.storage.onChanged = {
  addListener: (f) => selListeners.add(f),
  removeListener: (f) => selListeners.delete(f),
  _fire: (changes, area) => {
    for (const f of selListeners) f(changes, area);
  },
};
globalThis.chrome.storage.onChanged._fire({ target: { newValue: "ja" } }, "local");
selText = "default follows the switch now";
selAnchor = null;
fireDoc("mouseup");
await sleep(250);
body.children.find((c) => c.id === "xlt-sel-host").shadowRoot.querySelector(".chip").fire("click");
await sleep(120);
ok(sent.at(-1).target === "ja", "selection default follows the global target switch");
process.exit(failures ? 1 : 0);
