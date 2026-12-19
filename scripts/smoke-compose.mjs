// @ts-check
// Compose panel smoke: open from the rail call, type → debounced translate,
// per-paragraph cards, incremental passes (only new paragraphs sent), copy,
// close. Run: node scripts/smoke-compose.mjs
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
    value: "",
    placeholder: "",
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
    addEventListener(t, f) {
      (e.listeners[t] ??= []).push(f);
    },
    attachShadow() {
      const r = makeEl("#shadow");
      e.shadowRoot = r;
      return r;
    },
    focus() {
      e.focused = true;
    },
    querySelector(sel) {
      return e.querySelectorAll(sel)[0] ?? null;
    },
    querySelectorAll(sel) {
      const wantClass = sel.startsWith(".") ? sel.slice(1) : null;
      const wantTag = wantClass ? null : sel.toLowerCase();
      const found = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (wantClass && (c.className || "").split(" ").includes(wantClass)) found.push(c);
          else if (wantTag && String(c.tagName).toLowerCase() === wantTag) found.push(c);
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
const sent = [];
let copied = "";
let clipCalls = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// @ts-ignore
globalThis.window = { innerWidth: 1024, innerHeight: 768, getSelection: () => null };
globalThis.window.self = globalThis.window;
globalThis.window.top = globalThis.window;
Object.defineProperty(globalThis, "navigator", { value: { clipboard: { writeText: async (s) => { copied = s; clipCalls++; } } }, configurable: true });
// @ts-ignore
globalThis.document = { createElement: (t) => makeEl(t), getElementById: () => null, addEventListener() {}, body };
const listeners = new Set();
const stored = {};
// @ts-ignore
globalThis.chrome = {
  storage: {
    local: { get: (keys, cb) => cb({ ...stored }), set: (o, cb) => cb?.() },
    onChanged: {
      addListener: (f) => listeners.add(f),
      removeListener: (f) => listeners.delete(f),
      _fire: (changes, area) => {
        for (const [k, v] of Object.entries(changes || {})) stored[k] = v.newValue;
        for (const f of listeners) f(changes, area);
      },
    },
  },
  runtime: {
    sendMessage: async (msg) => {
      sent.push(msg);
      return { ok: true, texts: msg.texts.map((x) => `T:${msg.target}:${x}`), engine: "free" };
    },
  },
};
const { openCompose, closeCompose } = await import("../packages/core/src/compose.js");
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}

openCompose();
await sleep(1000);
ok(body.children.length === 1, "compose panel mounts into its own host");
const panel = body.children[0].querySelector(".cmp");
ok(!!panel && !!panel.querySelector("textarea"), "panel has the draft textarea");
ok(panel.querySelector("textarea").focused === true, "textarea focused on open");

// type two paragraphs → debounced pass translates BOTH as separate strings
const ta = panel.querySelector("textarea");
ta.value = "Hello world again.\n\nSecond paragraph stands.";
ta.fire("input");
ok(body.children[0].querySelector(".out").children.length === 0, "typing alone does not translate");
await sleep(1100); // past the 800ms debounce + engine
const out = body.children[0].querySelector(".out");
ok(sent.length === 1 && sent[0].texts.length === 2, "paragraphs sent as one batch of separate strings");
ok(out.querySelectorAll(".para").length === 2, "one card per paragraph");
ok(out.textContent.includes("T:zh-CN:Hello world again."), "first paragraph translated");
ok(out.textContent.includes("T:zh-CN:Second paragraph stands."), "second paragraph translated");

// add a third paragraph → incremental: ONLY the new one goes out
ta.value = "Hello world again.\n\nSecond paragraph stands.\n\nThird paragraph joins.";
ta.fire("input");
await sleep(1100);
ok(sent.length === 2 && sent[1].texts.length === 1, "incremental pass sends only the new paragraph");
ok(body.children[0].querySelector(".out").querySelectorAll(".para").length === 3, "three cards after the pass");

// removing text → cache trimmed, no request for what is already translated
ta.value = "Hello world again.";
ta.fire("input");
await sleep(1100);
ok(sent.length === 2, "no request when nothing is new");
ok(body.children[0].querySelector(".out").querySelectorAll(".para").length === 1, "dropped paragraph disappears from the output");

// copy takes the whole translation
body.children[0].querySelector(".row").children.find((b) => (b.className || "").includes("keep")).fire("click");
await sleep(50);
ok(clipCalls === 1 && copied === "T:zh-CN:Hello world again.", `copy takes the rendered translation (${JSON.stringify(copied)})`);
// anchored flyout: floating.js computes the panel's LEFT edge beside the ball
// column; compose clamps it into the viewport (stub viewport is 1024 wide)
closeCompose();
openCompose({ left: 900, top: 100 });
let p2 = body.children[0].querySelector(".cmp");
ok(p2.style.left === "576px" && p2.style.top === "100px", `anchored placement clamps into view (${p2.style.left}, ${p2.style.top})`);
closeCompose();
openCompose(); // no anchor: default CSS position (right/top), nothing over the ball
ok(!body.children[0].querySelector(".cmp").style.left, "unanchored open keeps the CSS default position");
ok(body.children[0].querySelector("textarea").value === "Hello world again.", "draft text survives close/reopen");
// language tabs: pin the draft's language, global switch stops overriding
const tabs2 = body.children[0].querySelectorAll(".tab");
ok(tabs2.length === 7, "compose panel has the seven language tabs");
const jaTab = tabs2.find((t) => t.dataset.code === "ja");
jaTab.fire("click");
await sleep(150);
ok(sent.at(-1).target === "ja", "tab click retranslates the draft in Japanese");
ok(jaTab.classList.contains("active"), "active tab follows the pin");
const sentBeforePin = sent.length;
globalThis.chrome.storage.onChanged._fire({ target: { newValue: "fr" } }, "local");
await sleep(150);
ok(sent.length === sentBeforePin, "a pinned draft ignores the global target switch");
ta.value = "one more line to translate";
ta.fire("input");
await sleep(1100);
ok(sent.at(-1).target === "ja", "new paragraphs keep the pinned language");
// close resets the pin: reopen follows the global target again
closeCompose();
openCompose();
await sleep(1000);
await sleep(50);
ok(sent.at(-1).target === "fr" || sent.at(-1).target === "zh-CN", "reopen follows the global target");
const tabs3 = body.children[0].querySelectorAll(".tab");
const frTab2 = tabs3.find((t) => t.dataset.code === "fr");
ok(!!frTab2?.classList.contains("active"), "default active tab is the global target again");

// global target switch while open → retranslate the draft (stub listener)
const sentBeforeSwitch = sent.length;
const onChanged = globalThis.chrome.storage.onChanged;
ok(!!onChanged && typeof onChanged.addListener === "function", "storage.onChanged listener wired");
globalThis.chrome.storage.onChanged._fire({ target: { newValue: "ja" } }, "local");
await sleep(150);
ok(sent.length === sentBeforeSwitch + 1 && sent.at(-1).target === "ja", "target switch retranslates the open draft");

// close removes everything (draft text itself is kept for the next open)
closeCompose();
ok(body.children.length === 0, "close tears the panel down");
openCompose();
await sleep(1000);
ok(body.children[0].querySelector("textarea").value === "Hello world again.", "draft restored after an accidental ×");
// header drag moves the panel inside the viewport (no persistence by design)
const headEl = body.children[0].querySelector(".head");
headEl.fire("pointerdown", { clientX: 800, clientY: 100, pointerId: 1 });
headEl.fire("pointermove", { clientX: 300, clientY: 200, pointerId: 1 });
const dragged = body.children[0].querySelector(".cmp");
ok(dragged.style.left === "4px" && dragged.style.top === "100px", `drag clamps into view (${dragged.style.left}, ${dragged.style.top})`);
headEl.fire("pointerup", {});
closeCompose();
process.exit(failures ? 1 : 0);
