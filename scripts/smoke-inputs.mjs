// @ts-check
// Smoke test: input-box widget must SURVIVE the blur caused by clicking 译.
// Regression for "输入框点译后 div 一闪而过，什么都没处理".
// Run: node scripts/smoke-inputs.mjs
function cls() {
  const s = new Set();
  return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) };
}
function makeEl(tag = "div") {
  const children = [];
  let text = "";
  const e = {
    tagName: tag,
    children,
    style: {},
    listeners: {},
    dataset: {},
    attrs: {},
    rect: null,
    offsetWidth: 44,
    id: "",
    className: "",
    title: "",
    value: "",
    classList: null,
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
      return Object.prototype.hasOwnProperty.call(e.attrs, k) ? e.attrs[k] : null;
    },
    addEventListener(t, f) {
      (e.listeners[t] ??= []).push(f);
    },
    focus() {},
    setSelectionRange() {},
    select() {},
    dispatched: [],
    dispatchEvent(ev) {
      e.dispatched.push(ev?.type ?? "?");
      for (const f of e.listeners[ev?.type] ?? []) f(ev);
      return true;
    },
    attachShadow() {
      const r = makeEl("#shadow");
      e.shadowRoot = r;
      return r;
    },
    getBoundingClientRect: () => e.rect ?? { left: 40, top: 300, right: 600, bottom: 340, width: 560, height: 40 },
    querySelector(sel) {
      return e.querySelectorAll(sel)[0] ?? null;
    },
    querySelectorAll(sel) {
      const found = [];
      const matchOne = (n, part) =>
        part === "*" ? true : part.startsWith(".") ? (n.className || "").split(" ").includes(part.slice(1)) : String(n.tagName).toLowerCase() === part;
      const walk = (n, parts) => {
        for (const c of n.children) {
          if (matchOne(c, parts[0])) {
            if (parts.length === 1) found.push(c);
            else walk(c, parts.slice(1));
          }
          walk(c, parts);
        }
      };
      const parts = sel.split(" ").filter(Boolean);
      if (e.shadowRoot) walk(e.shadowRoot, parts);
      walk(e, parts);
      return found;
    },
    remove() {
      if (e.parent) e.parent.children.splice(e.parent.children.indexOf(e), 1);
    },
    matches() {
      return false; // pointer is NOT over the card — the exact failing condition
    },
    fire(t, ev) {
      for (const f of e.listeners[t] ?? []) f(ev ?? {});
    },
  };
  e.classList = cls();
  Object.defineProperty(e, "textContent", {
    get: () => text + children.map((c) => c.textContent).join(""),
    set: (v) => {
      text = v;
      if (v === "") children.length = 0;
    },
  });
  return e;
}
// real Element identity checks in inputs.js use instanceof; supply tiny classes
class HTMLTextAreaElement {}
class HTMLInputElement {}
class HTMLElement {}
const body = makeEl("body");
const docListeners = {};
const sent = [];
const store = { inputTargets: ["en"] };
// @ts-ignore
globalThis.window = { innerWidth: 1024, innerHeight: 768, top: null, self: null, getSelection: () => null };
globalThis.window.self = globalThis.window;
globalThis.window.top = globalThis.window;
// @ts-ignore
globalThis.HTMLTextAreaElement = HTMLTextAreaElement;
// @ts-ignore
globalThis.HTMLInputElement = HTMLInputElement;
// @ts-ignore
globalThis.HTMLElement = HTMLElement;
Object.setPrototypeOf(HTMLElement.prototype, Object.prototype);
Object.setPrototypeOf(HTMLTextAreaElement.prototype, HTMLElement.prototype);
Object.setPrototypeOf(HTMLInputElement.prototype, HTMLElement.prototype);
/** @param {string} v */
function fakeField(v, h = 64) {
  const el = makeEl("textarea");
  Object.setPrototypeOf(el, HTMLTextAreaElement.prototype);
  el.value = v;
  el.isContentEditable = false;
  el.rect = { left: 40, top: 300, right: 600, bottom: 300 + h, width: 560, height: h };
  return el;
}
/** @param {string} v @param {Record<string, string>} [attrs] */
function fakeFieldWith(v, attrs, h = 64) {
  const el = fakeField(v, h);
  el.attrs = { ...attrs };
  return el;
}
/** @param {string} v */
function fakeInput(v) {
  const el = makeEl("input");
  Object.setPrototypeOf(el, HTMLInputElement.prototype);
  el.value = v;
  el.type = "text";
  el.isContentEditable = false;
  el.rect = { left: 40, top: 300, right: 600, bottom: 336, width: 560, height: 36 };
  return el;
}
/** contenteditable block, e.g. a Slack/Discord composer @param {number} h */
function fakeEditable(h) {
  const el = makeEl("div");
  Object.setPrototypeOf(el, HTMLElement.prototype);
  el.textContent = "draft text";
  el.isContentEditable = true;
  el.rect = { left: 40, top: 300, right: 600, bottom: 300 + h, width: 560, height: h };
  return el;
}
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
  documentElement: { lang: "en" },
};
// @ts-ignore
globalThis.document.execCommand = (/** @type {string} */ cmd, _ui, /** @type {string} */ value) => {
  execCalls.push([cmd, value ?? ""]);
  return true;
};
const execCalls = [];
const clipboardWritten = [];
// @ts-ignore
Object.defineProperty(globalThis, "navigator", {
  value: {
    clipboard: {
      writeText: async (/** @type {string} */ text) => {
        clipboardWritten.push(text);
        return undefined;
      },
    },
  },
  configurable: true,
});
// @ts-ignore
globalThis.chrome = {
  i18n: { getUILanguage: () => "zh-CN" },
  storage: { local: { get: (k, cb) => cb(structuredClone(store)), set: (o, cb) => { Object.assign(store, structuredClone(o)); cb?.(); } } },
  runtime: {
    sendMessage: async (m) => {
      sent.push(m);
      return { ok: true, texts: [`译文[${m.target}]:${m.texts[0]}`], engine: "google" };
    },
  },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fireDoc = (t, ev) => docListeners[t]?.forEach((f) => { try { f(ev ?? {}); } catch (e) { console.log("LISTENER THREW", e.message); } });
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
const { watchInputs } = await import("../packages/core/src/inputs.js");
watchInputs();
const field = fakeField("Hello there");
fireDoc("focusin", { target: field });
await sleep(10);
ok(body.children.length === 1, "widget mounts on focus");
const host = body.children[0];
const go = host.querySelector(".go");
ok(!!go, "translate chip anchored to the field");
// The chip must sit OUTSIDE the field box: over the text it hides what the
// user is typing (the composer screenshot that prompted this).
const overField = () => {
  const l = parseFloat(go.style.left);
  const tp = parseFloat(go.style.top);
  const r = field.getBoundingClientRect();
  const w = go.offsetWidth;
  const h = 26;
  return l < r.right && l + w > r.left && tp < r.bottom && tp + h > r.top;
};
ok(!overField(), `chip does not cover the field (${go.style.left}, ${go.style.top})`);
const fr = field.getBoundingClientRect();
ok(parseFloat(go.style.left) >= fr.right, "chip sits to the right of the field");
ok(parseFloat(go.style.top) >= 0 && parseFloat(go.style.top) + 26 <= 768, "chip stays in viewport");
// THE BUG: clicking 译 blurs the field, then 150ms later the widget vanished.
go.fire("click");
fireDoc("focusout", { target: field }); // browser order: blur fires with the click
await sleep(300); // past the old 150ms auto-dismiss
ok(body.children.length === 1, "widget survives blur after clicking 译");
const card = host.querySelector(".card");
ok(!!card, "result card stays open");
await sleep(50);
ok(card.textContent.includes("译文[en]:Hello there"), "translation rendered in card");
ok(sent.length === 1, "exactly one translate request");
// positioning stays on-screen
ok(parseFloat(card.style.left) >= 0 && parseFloat(card.style.left) <= 1024 - 320, "card left within viewport");
ok(parseFloat(card.style.top) >= 0, "card top within viewport");
// scroll while open must move the card, not kill it (keyboard popups etc.)
fireDoc("scroll", {});
ok(body.children.length === 1, "scroll does not dismiss open card");
ok(host.querySelector(".card") !== null, "card still attached after scroll");
const closeBtn = card.querySelector(".x");
closeBtn.fire("click");
ok(body.children.length === 0, "explicit × dismisses");
// Every writable text field gets the chip on focus — single-line <input>
// included, since coverage gaps ("no 译 on this one") were the complaint.
const dismissNow = async () => {
  fireDoc("focusout", { target: {} });
  await sleep(200);
};
fireDoc("focusin", { target: fakeInput("short query") });
await sleep(10);
ok(body.children.length === 1, "chip mounts on single-line input");
ok(!!body.children[0].querySelector(".go"), "single-line input gets the chip");
await dismissNow();
const shortArea = fakeField("tiny", 40);
fireDoc("focusin", { target: shortArea });
await sleep(10);
ok(body.children.length === 1, "chip mounts on a short textarea too");
await dismissNow();
const inlineEditable = fakeEditable(32);
fireDoc("focusin", { target: inlineEditable });
await sleep(10);
ok(body.children.length === 1, "chip mounts on an inline contenteditable");
await dismissNow();
// Fields that own a native dropdown, password boxes and read-only fields must
// never be touched: anchoring a button there broke browser autocomplete.
const fakeInputWith = (v, attrs) => {
  const el = fakeInput(v);
  el.attrs = { ...attrs };
  return el;
};
const excluded = [
  ["autocomplete field", fakeFieldWith("x", { autocomplete: "email" })],
  ["readonly textarea", fakeFieldWith("x", { readonly: "" })],
  ["password input", fakeInputWith("hunter2", { type: "password" })],
  ["number input", fakeInputWith("42", { type: "number" })],
];
for (const [name, el] of excluded) {
  fireDoc("focusin", { target: el });
  await sleep(5);
  ok(body.children.length === 0, `no widget on ${name}`);
}
// A real block editor still gets one, placed outside its box.
const editor = fakeEditable(120);
fireDoc("focusin", { target: editor });
await sleep(10);
ok(body.children.length === 1, "widget mounts on block editor");
const go2 = body.children[0].querySelector(".go");
const er = editor.getBoundingClientRect();
ok(parseFloat(go2.style.left) >= er.right, "chip sits outside the editor box");
// Near the right edge the chip flips to the left side instead of overflowing.
fireDoc("focusout", { target: editor });
await sleep(200);
const wide = fakeField("x");
wide.rect = { left: 900, top: 400, right: 1000, bottom: 470, width: 100, height: 70 };
fireDoc("focusin", { target: wide });
await sleep(10);
const go3 = body.children[0]?.querySelector(".go");
ok(!!go3, "widget mounts for narrow field at right edge");
ok(parseFloat(go3.style.left) + go3.offsetWidth <= wide.rect.left, "chip flips left instead of overflowing");
// Composer grows while typing → chip follows the field's new edge.
fireDoc("focusout", { target: wide });
await sleep(200);
const grow = fakeField("x", 64);
fireDoc("focusin", { target: grow });
await sleep(10);
const before = parseFloat(body.children[0].querySelector(".go").style.top);
grow.rect = { left: 40, top: 500, right: 600, bottom: 500 + 64, width: 560, height: 64 };
fireDoc("input", { target: grow });
await sleep(5);
const after = parseFloat(body.children[0].querySelector(".go").style.top);
ok(before !== after && after >= 500, `chip follows a growing composer (${before} → ${after})`);
// 1. A short composer gets the chip right away; growth just moves it.
fireDoc("focusout", { target: wide });
await sleep(200);
const mini = fakeField("hi", 30);
fireDoc("focusin", { target: mini });
await sleep(5);
ok(body.children.length === 1, "chip appears on a short composer immediately");
mini.rect = { left: 40, top: 300, right: 600, bottom: 300 + 70, width: 560, height: 70 };
fireDoc("input", { target: mini });
await sleep(10);
ok(body.children.length === 1, "chip survives the composer growing");
// 2. Replace goes through the native editing pipeline (frameworks observe real
// input events), not just the value setter.
fireDoc("focusout", { target: mini });
await sleep(200);
const rep = fakeField("source text here", 70);
fireDoc("focusin", { target: rep });
await sleep(10);
body.children[0].querySelector(".go").fire("click");
await sleep(50);
execCalls.length = 0;
const row = () => body.children[0].querySelector(".row");
row().children.find((b) => b.textContent === "替换" || b.textContent === "Replace").fire("click");
await sleep(10);
ok(execCalls.some(([c, v]) => c === "insertText" && String(v).startsWith("译文[en]:")), `replace uses native insertText (${JSON.stringify(execCalls)})`);
ok(rep.dispatched.includes("input"), "replace fires a real input event");
ok(body.children.length === 0, "replace dismisses the card");
// 3. Copy dismisses on success.
const cp = fakeField("copy me", 70);
fireDoc("focusin", { target: cp });
await sleep(10);
body.children[0].querySelector(".go").fire("click");
await sleep(50);
body.children[0].querySelector(".row").children.find((b) => b.textContent === "复制" || b.textContent === "Copy").fire("click");
await sleep(10);
ok(clipboardWritten.includes("译文[en]:copy me"), "copy writes the translation");
ok(body.children.length === 0, "copy closes the card on success");
// 4. Esc closes an open card without touching the field.
const esc = fakeField("esc me", 70);
fireDoc("focusin", { target: esc });
await sleep(10);
ok(body.children.length === 1, "chip mounted before esc");
fireDoc("keydown", { key: "Escape" });
await sleep(5);
ok(body.children.length === 0, "esc dismisses the widget");
ok(esc.value === "esc me", "esc leaves the field text untouched");
// 5. Multiple input targets render one section each, with independent actions.
store.inputTargets = ["en", "ja"];
const multi = fakeField("multi target text", 80);
fireDoc("focusin", { target: multi });
await sleep(10);
body.children[0].querySelector(".go").fire("click");
await sleep(80);
const sections = () => body.children[0].querySelectorAll(".sec");
ok(sections().length === 2, `one section per configured target (${sections().length})`);
ok(sections()[0].textContent.includes("译文[en]:multi target text"), "english section shows its own translation");
ok(sections()[1].textContent.includes("译文[ja]:multi target text"), "japanese section shows its own translation");
const sentTargets = sent.filter((m) => m.type === "xlt:translate").map((m) => m.target);
ok(sentTargets.includes("en") && sentTargets.includes("ja"), `one request per target (${sentTargets.join(",")})`);
// each section replaces with ITS OWN result, never the other language's
execCalls.length = 0;
sections()[1].querySelector(".row").children[0].fire("click");
await sleep(10);
ok(execCalls.some(([c, v]) => c === "insertText" && v === "译文[ja]:multi target text"), "section replace uses that language's text");
// Full-width field (no room either side) puts the chip in the toolbar row above.
fireDoc("focusout", { target: wide });
await sleep(200);
const full = fakeField("x");
full.rect = { left: 20, top: 400, right: 1004, bottom: 470, width: 984, height: 70 };
fireDoc("focusin", { target: full });
await sleep(10);
const go4 = body.children[0]?.querySelector(".go");
ok(!!go4, "widget mounts for full-width field");
ok(parseFloat(go4.style.top) + 26 <= full.rect.top, "chip sits above a full-width field, not over it");
process.exit(failures ? 1 : 0);
