// @ts-check
import { srcSig } from "./renderer.js";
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
/** @param {ParentNode} [root] @returns {HTMLElement[]} */
export function walkParagraphs(root = document) {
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
      if (doneOwner.getAttribute(DONE) === srcSig((el.textContent || "").trim())) continue;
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
    const text = (el.textContent || "").trim();
    if (text.length < 20) continue;
    if (!/[a-zA-Z]{3,}/.test(text)) continue; // nothing foreign to do
    out.push(el);
  }
  return out;
}
/** @param {string} tag */
export function isSkippable(tag) {
  return SKIP.has(tag);
}
