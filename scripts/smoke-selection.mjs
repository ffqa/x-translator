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
      for (const f of e.listeners[t] ?? []) f(ev ?? {});
    },
  };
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
    getRangeAt: () => ({ getBoundingClientRect: () => ({ left: 100, top: 100, right: 300, bottom: 120 }) }),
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
      return { ok: true, texts: [`T:${msg.target}:${msg.texts[0]}`], engine: "free" };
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
// popover layer: a chip click IS an outside click (closes the menu), so the
// translation must be embedded INTO the layer instead
const popover = makeEl("DIV");
popover.attrs = { role: "menu" };
const item = makeEl("LI");
const itemText = makeEl("DIV", "Delete this tweet forever and block");
item.appendChild(itemText);
popover.appendChild(item);
body.appendChild(popover);
selText = "Delete this tweet forever and block";
selAnchor = itemText;
fireDoc("mouseup");
await sleep(250);
ok(body.children.length === 1, "popover embed mounts no floating shell");
ok(!body.children[0].querySelector(".chip"), "no chip inside a popover");
const embedded = item.parent.children.find((c) => c.className === "xlt-block");
ok(!!embedded && String(embedded.textContent).startsWith("T:"), "translation embedded below the menu item");
ok(sent.length >= 1, "embed requested a translation");
fireDoc("mouseup"); // same selection: no duplicate embed
await sleep(250);
ok(item.parent.children.filter((c) => c.className === "xlt-block").length === 1, "re-select does not duplicate the embed");
selText = "Copy link to this post please";
selAnchor = item;
fireDoc("mouseup"); // different selection re-embeds at the new holder
await sleep(250);
ok(item.parent.children.some((c) => c.className === "xlt-block"), "second embed lands");
process.exit(failures ? 1 : 0);
