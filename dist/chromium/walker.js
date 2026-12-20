// @ts-check
import { srcSig, sourceText } from "./renderer.js";
// Paragraph collection: leaf text blocks worth translating. Site-agnostic:
// the classic paragraph tags PLUS styled containers (X and new Reddit render
// post text as <div> with inline children — a <p>-only walker misses every
// post). A candidate must not contain another block container, so each text
// block is collected exactly once, at its deepest element.
const BLOCK = new Set([
  "P", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "BLOCKQUOTE", "DT", "DD",
  "DIV", "SECTION", "TD", "TH", "FIGCAPTION", "SUMMARY", "ADDRESS",
  "MAIN", "ARTICLE", "ASIDE", "HEADER", "FOOTER", "NAV",
]);
const QUERY = [...BLOCK].join(",");
// A candidate holding any of these is a wrapper, not a text block: the inner
// element gets collected instead (no duplicate translations), and form
// controls / code blocks are never translated from the outside.
const CONTAINER = new Set([
  ...BLOCK,
  "UL", "OL", "DL", "TABLE", "THEAD", "TBODY", "TFOOT", "TR", "FORM",
  "FIELDSET", "DETAILS", "FIGURE", "PRE", "HR",
  "TEXTAREA", "INPUT", "SELECT", "BUTTON",
]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT"]);
const DONE = "data-xlt-done";
/** @param {string} text */
export function hasForeign(text) {
  return /[a-zA-Z]{3,}/.test(text);
}
/** Every eligible text block, ANY language — the content-language sample is
 * taken from here: walkParagraphs' latin filter would bias it toward "foreign".
 * @param {ParentNode} [root] @returns {HTMLElement[]} */
export function walkBlocks(root = document) {
  const out = [];
  const els = root.querySelectorAll(QUERY);
  for (const el of els) {
    if (!(el instanceof HTMLElement)) continue;
    // Done markers carry a signature of what was translated. Virtualized
    // feeds recycle nodes: the same element can come back with new text, and
    // a bare marker would skip it forever.
    const doneOwner = /** @type {Element | null} */ (el.closest(`[${DONE}]`));
    if (doneOwner) {
      if (doneOwner !== el) continue; // inside an already translated paragraph
      if (doneOwner.getAttribute(DONE) === srcSig(sourceText(el))) continue;
      el.removeAttribute(DONE); // recycled node: its text changed since render
    }
    // Never translate our own output: a re-walk over a translated page must
    // come back empty, not Chinese-to-Chinese twins under every paragraph.
    if (el.closest(".xlt-block")) continue;
    if (el.classList.contains("xlt-block")) continue;
    if (el.closest("[data-xlt-skip]")) continue;
    // Editors own their text: a full-page pass must not rewrite what the
    // user is typing (composers, comment boxes, role=textbox widgets).
    const editable = el.closest("[contenteditable]");
    if (editable && editable.getAttribute("contenteditable") !== "false") continue;
    if (el.closest("[role='textbox']")) continue;
    // Wrapper, not a text block: an inner container will be collected instead.
    let wrapper = false;
    for (const child of el.children) {
      // our own inside-placed block is NOT a real container
      if (/** @type {any} */ (child).classList?.contains("xlt-block")) continue;
      if (CONTAINER.has(child.tagName)) {
        wrapper = true;
        break;
      }
    }
    if (wrapper) continue;
    // Hidden / screen-reader-only text (X keeps an a11y twin of every tweet):
    // translating it wastes requests and renders invisible duplicates.
    if (el.closest("[aria-hidden='true']")) continue;
    if (typeof el.getClientRects === "function" && el.getClientRects().length === 0) continue;
    // sr-only style hiding keeps a 1×1 rect (X's a11y twin of the focal
    // tweet is H1.sr-only): a real paragraph is never that tiny.
    if (typeof el.getBoundingClientRect === "function") {
      const r = el.getBoundingClientRect();
      if (r.width < 2 && r.height < 2) continue;
    }
    const text = sourceText(el);
    if (text.length < 20) continue;

    out.push({ el, text });
  }
  return out;
}
/** Text blocks that actually need translating (foreign text only).
 * @param {ParentNode} [root] @returns {HTMLElement[]} */
export function walkParagraphs(root = document) {
  return walkBlocks(root).filter((b) => hasForeign(b.text));
}
/** @param {string} tag */
export function isSkippable(tag) {
  return SKIP.has(tag);
}
/** Dominant script of a text sample — decides whether the CONTENT is already
 * in the target language. The document's `lang` attribute is a weak signal
 * (x.com declares zh-CN while most posts are English), so the decision is
 * made from the paragraphs that will actually be translated.
 * @param {string} text @returns {"zh"|"ja"|"ko"|"ru"|"latin"|""} */
export function dominantScript(text) {
  let han = 0;
  let kana = 0;
  let hangul = 0;
  let cyr = 0;
  let latin = 0;
  for (const ch of text) {
    const c = /** @type {number} */ (ch.codePointAt(0));
    if ((c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf)) han++;
    else if (c >= 0x3040 && c <= 0x30ff) kana++;
    else if (c >= 0xac00 && c <= 0xd7af) hangul++;
    else if (c >= 0x0400 && c <= 0x04ff) cyr++;
    else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) latin++;
  }
  if (!han && !kana && !hangul && !cyr && !latin) return "";
  if (kana > 2) return "ja"; // kana is decisive for Japanese
  if (hangul > han && hangul > latin && hangul > cyr) return "ko";
  if (han >= latin && han >= cyr) return "zh";
  if (cyr > latin) return "ru";
  return "latin";
}
