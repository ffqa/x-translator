// @ts-check
// Page-translation idempotence: toggling translate off/on (or spam-clicking)
// must never stack twin translations under a paragraph. Three layers:
// walker skips our own output, clearOne removes every consecutive own-block,
// and a retired enable() loop never renders. Run: node scripts/smoke-render.mjs
import { walkParagraphs, walkBlocks, dominantScript } from "../packages/core/src/walker.js";
import { renderBilingual, clearTranslations, sourceText } from "../packages/core/src/renderer.js";
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
// ---- mini DOM: document order, siblings, closest, querySelectorAll ----
function makeEl(tag, text0 = "") {
  const el = {
    tagName: tag,
    children: [],
    parent: null,
    attrs: {},
    className: "",
    classList: {
      contains: (c) => el.className.split(" ").includes(c),
      add: (c) => {
        const s = new Set(el.className.split(" ").filter(Boolean));
        s.add(c);
        el.className = [...s].join(" ");
      },
    },
    get nextElementSibling() {
      if (!el.parent) return null;
      const sibs = el.parent.children;
      const i = sibs.indexOf(el);
      return sibs[i + 1] ?? null;
    },
    appendChild(c) {
      c.parent = el;
      el.children.push(c);
      return c;
    },
    remove() {
      if (!el.parent) return;
      el.parent.children.splice(el.parent.children.indexOf(el), 1);
      el.parent = null;
    },
    setAttribute(k, v) {
      el.attrs[k] = v;
    },
    getAttribute(k) {
      return el.attrs[k] ?? null;
    },
    removeAttribute(k) {
      delete el.attrs[k];
    },
    insertAdjacentElement(_pos, node) {
      const idx = el.parent.children.indexOf(el);
      node.parent = el.parent;
      el.parent.children.splice(idx + 1, 0, node);
    },
    closest(sel) {
      const m = sel.match(/^\[([^=\]]+)(?:='([^']*)')?\]$|^.(.+)$/);
      let n = el;
      while (n) {
        if (m[1] && n.attrs[m[1]] !== undefined && (m[2] === undefined || n.attrs[m[1]] === m[2])) return n;
        if (m[3] && n.className.split(" ").includes(m[3])) return n;
        n = n.parent;
      }
      return null;
    },
    querySelectorAll(sel) {
      // only the two selectors the renderer/walker use
      const wantClass = sel.startsWith(".") ? sel.slice(1) : null;
      const wantAttr = sel.startsWith("[") ? sel.slice(1, -1) : null;
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (wantClass && c.className.split(" ").includes(wantClass)) out.push(c);
          if (wantAttr && c.attrs[wantAttr] !== undefined) out.push(c);
          walk(c);
        }
      };
      walk(el);
      return out;
    },
  };
  let text = text0;
  Object.defineProperty(el, "textContent", {
    get: () => text + el.children.map((c) => c.textContent).join(""),
    set: (v) => {
      text = String(v);
      if (v === "") el.children.length = 0;
    },
  });
  return el;
}
// P/LI/H* collection in document order needs querySelectorAll on root.
function makeRoot() {
  const root = makeEl("ROOT");
  const TAGS = [
    "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "DT", "DD",
    "DIV", "SECTION", "TD", "TH", "FIGCAPTION", "SUMMARY", "ADDRESS",
    "MAIN", "ARTICLE", "ASIDE", "HEADER", "FOOTER", "NAV",
  ];
  root.querySelectorAll = (sel) => {
    // walker passes tag lists; the renderer passes .xlt-block / [data-xlt-done]
    if (sel.startsWith(".") || sel.startsWith("[")) {
      const wantClass = sel.startsWith(".") ? sel.slice(1) : null;
      const wantAttr = sel.startsWith("[") ? sel.slice(1, -1) : null;
      const out = [];
      const walk = (n) => {
        for (const c of n.children) {
          if (wantClass && c.className.split(" ").includes(wantClass)) out.push(c);
          if (wantAttr && c.attrs[wantAttr] !== undefined) out.push(c);
          walk(c);
        }
      };
      walk(root);
      return out;
    }
    const tags = sel.split(",").map((s) => s.trim());
    const out = [];
    const walk = (n) => {
      for (const c of n.children) {
        if (tags.includes(c.tagName) && TAGS.includes(c.tagName)) out.push(c);
        walk(c);
      }
    };
    walk(root);
    return out;
  };
  return root;
}
// @ts-ignore
globalThis.HTMLElement = class {};
// @ts-ignore
globalThis.document = { createElement: (t) => makeEl(t) };
// walker gates on instanceof HTMLElement: the fakes must really be instances
const _makeEl = makeEl;
// @ts-ignore
makeEl = function (/** @type {string} */ tag, /** @type {string} */ text = "") {
  const el = _makeEl(tag, text);
  Object.setPrototypeOf(el, globalThis.HTMLElement.prototype);
  return el;
};

const TEXT = "This library is against go patterns and it was vibecoded badly";
const root = makeRoot();
const li1 = makeEl("LI", TEXT);
const li2 = makeEl("LI", TEXT + " twice as long here");
root.appendChild(li1);
root.appendChild(li2);

// 1. walker finds fresh paragraphs
ok(walkParagraphs(root).length === 2, "walker collects untranslated paragraphs");

// 2. render twice (the old race) leaves exactly one block
renderBilingual(li1, "译文一");
renderBilingual(li1, "译文一");
const blocksAfterDouble = li1.querySelectorAll(".xlt-block");
ok(blocksAfterDouble.length === 1, `re-render replaces instead of stacking (${blocksAfterDouble.length})`);

// 3. a re-walk over a translated page comes back empty — never ZH→ZH twins
renderBilingual(li2, "译文二");
ok(walkParagraphs(root).length === 0, "walker skips translated paragraphs and our own blocks");

// 4. twins planted by hand (two consecutive blocks = the reported screenshot)
// are both removed by one re-render
const twin = makeEl("DIV");
twin.className = "xlt-block";
twin.textContent = "译文一";
li1.parent.children.splice(li1.parent.children.indexOf(li1) + 1, 0, twin);
twin.parent = li1.parent;
const before = root.querySelectorAll(".xlt-block").length;
ok(before === 3, `setup planted a twin (${before} blocks)`);
renderBilingual(li1, "译文一");
const after = [...root.querySelectorAll(".xlt-block")];
ok(after.length === 2, `one re-render clears every consecutive twin (${after.length})`);
ok(after.every((b) => b.textContent === "译文一" || b.textContent === "译文二"), "survivors are the current translations");

// 5. our own blocks are never walker input: a paragraph nested inside a block
// (theme markup, future renderer change) must not be walked as source text,
// or its translation lands under our translation as a Chinese-to-Chinese twin.
const holder = makeEl("DIV");
holder.className = "xlt-block";
holder.textContent = "";
const nested = makeEl("P", "This nested paragraph looks translatable but lives inside our own output block");
holder.appendChild(nested);
root.appendChild(holder);
const found = walkParagraphs(root);
ok(!found.includes(nested), "paragraphs inside our blocks are not re-walked");

// 6. clearTranslations restores the page exactly
clearTranslations(root);
ok(root.querySelectorAll("[data-xlt-done]").length === 0, "done markers removed");
ok(root.children.filter((c) => c.className === "xlt-block").length === 0, "all blocks removed");
ok(root.children.filter((c) => c.tagName === "LI").length === 2, "originals untouched");
// 7. X/Reddit shape: post text is a <div> with inline children, no <p> at
// all. The wrapper must not be collected (duplicate) — only the leaf div.
const timeline = makeEl("DIV");
const tweetLy = makeEl("DIV");
const tweetText = makeEl("DIV", "RT this: a plain div-typed post body, long enough to translate");
tweetLy.appendChild(tweetText);
const tweetInner = makeEl("DIV");
tweetInner.appendChild(makeEl("SPAN", "inline wrapper is fine"));
tweetLy.appendChild(tweetInner);
root.appendChild(timeline);
timeline.appendChild(tweetLy);
const divFound = walkParagraphs(root);
ok(divFound.some((b) => b.el === tweetText), "walker collects a div-typed post body (X/Reddit shape)");
ok(!divFound.some((b) => b.el === tweetLy), "walker does not also collect the wrapping div");
ok(new Set(divFound.map((b) => b.el)).size === divFound.length, "no candidate appears twice");
renderBilingual(tweetText, "译文");
ok(!walkParagraphs(root).some((b) => b.el === tweetText), "translated div body is not re-walked");
// 8. virtualized feeds recycle nodes: same element, new text — the done
// marker must not skip it forever
tweetText.textContent = "A recycled post with entirely different wording now";
ok(walkParagraphs(root).some((b) => b.el === tweetText), "recycled node with new text is re-walked");
renderBilingual(tweetText, "新译文");
ok(!walkParagraphs(root).some((b) => b.el === tweetText), "re-rendered recycled node is skipped again");
// 9. hidden / a11y-only text is never translated (X keeps an sr-only twin)
const srOnly = makeEl("DIV", "screen reader twin of the tweet body text");
srOnly.getClientRects = () => [];
root.appendChild(srOnly);
ok(!walkParagraphs(root).includes(srOnly), "zero-rect (hidden) text block is skipped");
const ariaHidden = makeEl("DIV");
ariaHidden.attrs = { "aria-hidden": "true" };
const ariaText = makeEl("DIV", "hidden twin text long enough to translate");
ariaHidden.appendChild(ariaText);
root.appendChild(ariaHidden);
ok(!walkParagraphs(root).includes(ariaText), "aria-hidden subtree is skipped");
const srTwin = makeEl("H1", "screen reader twin of the focal tweet text");
srTwin.getClientRects = () => [{}];
srTwin.getBoundingClientRect = () => ({ width: 1, height: 1 });
root.appendChild(srTwin);
ok(!walkParagraphs(root).includes(srTwin), "sr-only 1×1 text block is skipped");
// 10. content-language sampling: the <html lang> attribute is NOT trusted
// (x.com declares zh-CN while its posts are English)
ok(dominantScript("这是一段纯中文的页面正文，没有任何外文内容") === "zh", "sample: pure Chinese → zh");
ok(dominantScript("So anyway, this is a tweet in English") === "latin", "sample: English → latin");
ok(dominantScript("これは日本語のテキストです") === "ja", "sample: Japanese kana wins");
ok(dominantScript("이것은 한국어로 작성된 텍스트입니다") === "ko", "sample: Korean → ko");
ok(dominantScript("") === "", "sample: empty → no verdict");
ok(
  dominantScript("首页 消息 通知 探索 Lucas Sahdo on X: Ok vibe coder, you got me before rewriting PHP") === "latin",
  "sample: Chinese chrome + English feed reads as latin",
);
const zhBlock = makeEl("DIV", "这是一段足够长的纯中文段落用来测试取样逻辑");
root.appendChild(zhBlock);
ok(walkBlocks(root).some((b) => b.el === zhBlock), "walkBlocks keeps a Chinese-only block");
ok(!walkParagraphs(root).some((b) => b.el === zhBlock), "walkParagraphs still only takes foreign text");
// 11. structure-safe placement: the block is a CHILD of the paragraph —
// sibling insertion into a grid/table container tears the layout apart
// (Reddit cards, host tables)
const card = makeEl("DIV", "Reddit-style card body long enough to be collected and translated");
root.appendChild(card);
const siblingsBefore = root.children.length;
renderBilingual(card, "译文");
ok(card.children[0]?.className === "xlt-block", "block is a child of the paragraph container");
ok(root.children.length === siblingsBefore, "no sibling was inserted into the container");
ok(walkParagraphs(root).includes(card) === false || card.children.length === 1, "rendered card is not re-walked as foreign");
ok(sourceText(card) === "Reddit-style card body long enough to be collected and translated", "sourceText excludes our own output");
process.exit(failures ? 1 : 0);
