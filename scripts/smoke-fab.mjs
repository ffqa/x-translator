// @ts-check
// Smoke test for floating.js: mount, toggle, hover menu, theme/size toggles,
// drag-to-move, × close/reopen, error flash, open-options message, unmount.
const sentMsgs = [];
// @ts-ignore
globalThis.chrome = { i18n: { getUILanguage: () => "zh-CN" }, runtime: { sendMessage: async (m) => { sentMsgs.push(m); return { ok: true }; } } };
const { mountFloating, clampBallY } = await import("../packages/core/src/floating.js");
const { t } = await import("../packages/core/src/i18n.js");
function cls(e) {
  const parts = () => (e.className || "").split(" ").filter(Boolean);
  const write = (p) => (e.className = [...p].join(" "));
  return {
    add: (c) => { const p = new Set(parts()); p.add(c); write(p); },
    remove: (c) => { const p = new Set(parts()); p.delete(c); write(p); },
    contains: (c) => parts().includes(c),
    toggle: (c, f) => { const want = f ?? !parts().includes(c); if (want) e.classList.add(c); else e.classList.remove(c); },
  };
}
function makeEl(tag = "div") {
  const children = [];
  let text = "";
  const e = {
    tagName: tag,
    children,
    style: {},
    listeners: {},
    attributes: {},
    dataset: {},
    id: "",
    className: "",
    title: "",
    classList: null,
    shadowRoot: null,
    parent: null,
    parentNode: null,
    appendChild(c) {
      if (c.parentNode) c.parentNode.removeChild?.(c);
      children.push(c);
      c.parent = e;
      c.parentNode = e;
      return c;
    },
    removeChild(c) {
      const i = children.indexOf(c);
      if (i >= 0) children.splice(i, 1);
      c.parent = null;
      c.parentNode = null;
    },
    setAttribute(k, v) {
      e.attributes[k] = v;
    },
    addEventListener(t, f) {
      (e.listeners[t] ??= []).push(f);
    },
    setPointerCapture() {},
    getBoundingClientRect: () => ({ left: 990, top: 300, right: 1022, bottom: 332, width: 32, height: 32 }),
    offsetHeight: 0,
    scrollHeight: 0,
    dataset: {},
    attachShadow() {
      const r = makeEl("#shadow");
      e.shadowRoot = r;
      return r;
    },
    querySelector(sel) {
      return e.querySelectorAll(sel)[0] ?? null;
    },
    querySelectorAll(sel) {
      const found = [];
      const matchClass = (n, cls) => (n.className || "").split(" ").includes(cls);
      const matchTag = (n, tag) => String(n.tagName).toLowerCase() === tag;
      const matchOne = (n, part) => {
        if (part === "*") return true;
        if (part.startsWith(".")) return matchClass(n, part.slice(1));
        return matchTag(n, part.toLowerCase());
      };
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
      if (e.parent) {
        const i = e.parent.children.indexOf(e);
        if (i >= 0) e.parent.children.splice(i, 1);
      }
      e.parent = null;
      e.parentNode = null;
    },
    fire(t, ev) {
      for (const f of e.listeners[t] ?? []) f(ev ?? {});
    },
  };
  e.classList = cls(e);
  let html = "";
  Object.defineProperty(e, "innerHTML", {
    get: () => html,
    set: (v) => { html = String(v); children.length = 0; },
  });
  // DOM semantics the menu relies on: assigning clears kids, reading
  // concatenates descendants (entry buttons hold their text in spans)
  Object.defineProperty(e, "textContent", {
    get: () => text + children.map((c) => c.textContent).join(""),
    set: (v) => {
      text = v;
      if (v === "") children.length = 0;
    },
  });
  return e;
}
const body = makeEl("body");
const self = {};
// @ts-ignore
const winListeners = {};
globalThis.window = {
  top: self,
  self,
  innerWidth: 1280,
  innerHeight: 800,
  addEventListener: (t, f) => (winListeners[t] ??= []).push(f),
  removeEventListener: (t, f) => {
    winListeners[t] = (winListeners[t] ?? []).filter((x) => x !== f);
  },
};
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
  body,
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
let state = false;
const api = mountFloating({ onToggle: () => (state = !state), isActive: () => state });
await sleep(20); // async prefs refresh settles
ok(body.children.length === 1, "one host appended to body");
const host = body.children[0];
const btn = host.querySelector(".fab");
ok(!!btn && btn.innerHTML.includes("<svg"), "button shows a vector mark, not text");
// The ball carries the logo's double arrow (brand consistency), not the old globe.
ok(btn.innerHTML.includes("M5.6 8.6") && btn.innerHTML.includes("M18.4 15.4"), "ball uses the logo arrow glyph");
ok(!btn.innerHTML.includes("<circle"), "old globe mark is gone");
ok(/stroke="currentColor"/.test(btn.innerHTML), "mark inherits state colour");
// One brand colour across the ball UI (a white ball in a page corner was
// invisible, and the rose accent clashed with the blue icon).
const fabCss = host.shadowRoot.querySelectorAll("style").map((n) => n.textContent).join("");
ok(/radial-gradient\(circle at 50% 50%,var\(--c\)/.test(fabCss), "plate and disc are one painted element");
ok(/opacity:0?\.72/.test(fabCss), "ball rests semi-transparent");
ok(/\.fab:hover,\.fab\.active,\.fab\.err\{opacity:1\}/.test(fabCss), "full opacity on hover or while active");
ok(/--r:14px/.test(fabCss), "28px disc radius (4px padding inside the 36px plate)");
ok(!/\.fab::before/.test(fabCss), "no nested disc layer left to misalign");
ok(/\.fab\.active\{--c:#0369a1\}/.test(fabCss), "active only swaps the disc colour");
ok(/\.fab\{position:fixed;z-index:2147483647;width:36px/.test(fabCss), "plate is 36px, flush with the border when docked");
ok(/\.fab svg\{width:15px/.test(fabCss), "mark scales with the 28px disc");
ok(/viewBox="4\.2 4\.2 15\.6 15\.6"/.test(btn.innerHTML), "glyph box is cropped to the mark (no dead padding)");
ok(/\.fab\.small\{width:30px;height:30px;--r:11px\}/.test(fabCss), "compact ball scales down proportionally");
ok(/\.fab\.dock-r\{border-radius:50% 0 0 50%;box-shadow:-3px 0/.test(fabCss), "right dock: flat on the border, shadow inward only");
ok(/\.fab\.dock-l\{border-radius:0 50% 50% 0;box-shadow:3px 0/.test(fabCss), "left dock is the exact mirror");
ok(!/border:4px solid #fff/.test(fabCss), "no border ring: the padding is the plate, not a stroke");
ok(/#0284c7/.test(fabCss), "rail icons use the brand blue");
ok(!/#f43f5e/.test(fabCss), "no stray rose accent left in the ball UI");
ok(btn.title === t("translateHint"), "button tooltip label");
// click toggles
btn.fire("click");
ok(state === true, "click flips state on");
ok(btn.classList.contains("active"), "active class after enable");
btn.fire("click");
ok(state === false && !btn.classList.contains("active"), "second click restores idle");
// hover opens a compact icon rail (not a wall of controls)
btn.fire("mouseenter");
const menu = host.querySelector(".menu");
const rail = host.querySelector(".rail");
ok(!!rail && rail.classList.contains("show"), "hover opens icon rail");
ok(!menu.classList.contains("open"), "hover alone does not open panel");
const railBtns = () => rail.querySelectorAll(".rbtn");
ok(railBtns().length === 4, "rail has exactly four icon buttons");
const railByTitle = (title) => railBtns().find((n) => n.title === title);
const railGlobal = () => railByTitle("翻译设置");
const railBall = () => railByTitle("悬浮球设置");
const railX = () => railByTitle("关闭");
ok(railBtns().length === 4 && railBtns().every((b) => b.title), "rail buttons all carry titles");
// translator submenu: target select + scope seg
railGlobal().fire("click");
ok(menu.classList.contains("open"), "translator icon opens panel");
// The panel anchors beside the icon that was clicked: same rail column, panel
// edge flush with the icon edge, never outside the viewport (the old code grew
// the panel above/below the ball and could bleed past the window edge).
// placePanel runs inside renderPanel → the menu already measured H=0 in the
// stub, so give it a realistic height and re-drive placement once.
const iconBox = { left: 990, top: 300, right: 1022, bottom: 332, width: 32, height: 32 };
railGlobal().getBoundingClientRect = () => iconBox;
railBall().getBoundingClientRect = () => ({ left: 990, top: 338, right: 1022, bottom: 370, width: 32, height: 32 });
railX().getBoundingClientRect = () => ({ left: 990, top: 376, right: 1022, bottom: 408, width: 32, height: 32 });
Object.defineProperty(menu, "offsetHeight", { value: 260, configurable: true });
railGlobal().fire("click");
const px = parseFloat(menu.style.left);
ok(px === 750, `panel flies out to the page side of the icon column (${menu.style.left})`);
// Expands UPWARD from the icon's border: panel bottom = icon top − 6px gap,
// so the rail and the ball underneath stay visible.
const pTop = parseFloat(menu.style.top);
ok(pTop === iconBox.top, `panel follows the clicked icon vertically (${menu.style.top})`);
ok(px + 232 <= iconBox.left, "panel never covers the icon column or the ball");
// Rail order: close is always the farthest control from the ball, so a rail
// above the ball starts with × (the reported misclick).
const titles = () => railBtns().map((b) => b.title);
ok(titles()[0] === "关闭", `rail above the ball puts close on top (${titles().join(" / ")})`);
ok(titles().slice(1).join("|") === "写作翻译|悬浮球设置|翻译设置", "the other three keep a stable order");
// The ball pushed near the top must unpack its rail BELOW it (the reported bug
// was a rail that always grew upward no matter where the ball was).
btn.fire("mouseleave");
// drag the ball near the top edge, then hover: the rail must unpack below
btn.fire("pointerdown", { clientX: 500, clientY: 400, button: 0 });
btn.fire("pointermove", { clientX: 500, clientY: 60 });
btn.fire("pointerup", { clientX: 500, clientY: 60 });
await sleep(30);
btn.fire("mouseenter");
await sleep(5);
const lowTitles = () => railBtns().map((b) => b.title);
ok(lowTitles()[3] === "关闭", `rail below the ball puts close at the bottom (${lowTitles().join(" / ")})`);
ok(lowTitles().slice(0, 3).join("|") === "翻译设置|悬浮球设置|写作翻译", "settings icons stay next to the ball");
// Travel reservation: the rail must fit on the side it unpacks to, so the ball
// can never rest where its rail would clip (the competitor reserves this room;
// here the bound follows the ball's half, symmetric top and bottom).
ok(clampBallY(700, 36, 102, 768) === 700, "bottom rest is reachable (rail fits above)");
ok(clampBallY(10, 36, 102, 768) === 10, "top rest is reachable (rail fits below)");
ok(clampBallY(650, 36, 102, 400) === 364, "lower-half ball stays on-screen");
ok(clampBallY(100, 36, 102, 250) === 92, "upper-half ball reserves rail room below it");
ok(clampBallY(300, 36, 102, 400) === 300, "lower-half ball keeps rail room above it");
ok(clampBallY(50, 36, 102, 150) === 50, "tiny viewport falls back to a plain clamp");
ok(clampBallY(140, 36, 102, 150) === 114, "tiny viewport still keeps the ball on-screen");
const sel = menu.querySelector(".m-select");
ok(!!sel && sel.children.length >= 4, "translator submenu has target language select");
const segBtns = () => menu.querySelectorAll(".seg button");
ok(segBtns().some((n) => n.textContent.includes("内容区")), "translator submenu has scope segmented");
// UI language row: every supported language is reachable from the page.
const langBtns = () =>
  [...menu.querySelectorAll(".tight button")].map((b) => b.textContent);
ok(langBtns().length >= 8, `language row lists all UI languages (${langBtns().join(" ")})`);
ok(langBtns().includes("简") && langBtns().includes("EN"), "language row uses short tags");
const foot = menu.querySelector(".m-foot");
ok(!!foot && foot.textContent.includes("全部设置"), "panel links to full settings page");
foot.fire("click");
ok(!menu.classList.contains("open"), "settings link closes panel");
ok(sentMsgs.some((m) => m && m.type === "xlt:open-options"), "settings link asks background to open options");
btn.fire("mouseenter");
// ball submenu: theme seg + 3 switches
railBall().fire("click");
ok(menu.classList.contains("open"), "ball icon opens panel");
const byText = (t) => menu.querySelectorAll("button").find((n) => n.textContent === t);
ok(menu.querySelectorAll(".sw").length === 3, "ball submenu has shrink/hide/selection switches");
ok(!!byText("浅色") && !!byText("深色"), "ball submenu has theme segmented");
// dark theme toggle applies
byText("深色").fire("click");
await sleep(30);
ok(btn.classList.contains("dark"), "dark theme applies to ball");
// shrink toggle applies (re-query: rebuild swaps nodes)
const sw0 = () => menu.querySelectorAll(".sw")[0];
sw0().fire("click");
await sleep(30);
ok(btn.classList.contains("small"), "shrink toggle applies to ball");
sw0().fire("click");
await sleep(30);
// drag right side → snaps to the right edge, docked look, click swallowed
btn.fire("pointerdown", { clientX: 100, clientY: 100, button: 0 });
btn.fire("pointermove", { clientX: 160, clientY: 120 });
btn.fire("pointerup", { clientX: 160, clientY: 120 });
await sleep(30);
ok(btn.style.left === "1244px", `plate sits flush on the right border (${btn.style.left})`);
ok(btn.classList.contains("dock-r"), "right dock flattens the border side");
ok(btn.classList.contains("small") === false, "size unchanged by drag");
btn.fire("click");
ok(state === false, "drag click does not toggle");
// drag to the left half → snaps flush left
btn.fire("pointerdown", { clientX: 160, clientY: 120, button: 0 });
btn.fire("pointermove", { clientX: -900, clientY: 120 });
btn.fire("pointerup", { clientX: -900, clientY: 120 });
await sleep(30);
ok(btn.style.left === "0px", `plate sits flush on the left border (${btn.style.left})`);
ok(btn.classList.contains("dock-l"), "left dock flattens the border side");
byText("×").fire("click");
ok(!menu.classList.contains("open"), "panel × closes panel");
ok(!rail.classList.contains("show"), "panel × also hides rail");
// re-hover to bring the rail back, then rail × blocks reopen
btn.fire("mouseleave");
btn.fire("mouseenter");
ok(rail.classList.contains("show"), "rail reshows on hover");
railX().fire("click");
ok(!rail.classList.contains("show"), "rail × hides rail");
btn.fire("mouseenter");
ok(!rail.classList.contains("show"), "no instant reopen after rail ×");
btn.fire("mouseleave");
btn.fire("mouseenter");
ok(rail.classList.contains("show"), "reopens after re-enter");
// error flash
api.error("boom happened");
ok(btn.classList.contains("err") && btn.innerHTML.includes("<svg"), "error keeps icon, flags red state");
ok(btn.title === "boom happened", "error message on title");
// switching UI language from the ball relabels the panel in place (no reload)
btn.fire("mouseenter");
railGlobal().fire("click");
const deBtn = () => menu.querySelectorAll(".tight button").find((b) => b.textContent === "DE");
ok(!!deBtn(), "DE tag present in language row");
deBtn().fire("click");
ok(menu.querySelector(".m-head span").textContent === "Übersetzung", `panel retitled in German (${menu.querySelector(".m-head span").textContent})`);
ok(menu.querySelectorAll(".seg button").some((b) => b.textContent === "Inhaltsbereich"), "scope seg relabelled in German");
ok(btn.title !== "" && /Alt/.test(btn.title), "ball tooltip follows UI language");
// classic (non-overlay) scrollbar: a right-docked ball must clear
// documentElement.clientWidth, not window.innerWidth, or the page scrollbar
// clips the disc (the reported bug). Reuse this mount: drag back to the
// right edge first (earlier tests left it docked left), then shrink the
// layout width via a classic scrollbar and fire the resize path.
btn.fire("pointerdown", { clientX: 160, clientY: 120, button: 0 });
btn.fire("pointermove", { clientX: 1000, clientY: 120 });
btn.fire("pointerup", { clientX: 1000, clientY: 120 });
await sleep(30);
// @ts-ignore
document.documentElement = { clientWidth: 1265 }; // 15px classic scrollbar
for (const f of winListeners.resize ?? []) f();
ok(btn.classList.contains("dock-r"), "ball still docks right with a classic scrollbar");
ok(parseInt(btn.style.left, 10) <= 1265 - 36, `ball clears the classic scrollbar (left=${btn.style.left})`);
api.unmount();
ok(body.children.length === 0, "unmount removes host");
process.exit(failures ? 1 : 0);
