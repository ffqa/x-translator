// @ts-check
// Paragraph collection: block-level text nodes worth translating.
// Skips script/style/noscript, already-translated nodes, short noise.
const BLOCK = new Set(["P", "H1", "H2", "H3", "H4", "LI", "BLOCKQUOTE", "DT", "DD"]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "INPUT", "SELECT"]);
const DONE = "data-xlt-done";
/** @param {ParentNode} [root] @returns {HTMLElement[]} */
export function walkParagraphs(root = document) {
  const out = [];
  const els = root.querySelectorAll([...BLOCK].join(","));
  for (const el of els) {
    if (!(el instanceof HTMLElement)) continue;
    if (el.closest(`[${DONE}]`)) continue;
    // Never translate our own output: a re-walk over a translated page must
    // come back empty, not Chinese-to-Chinese twins under every paragraph.
    if (el.closest(".xlt-block")) continue;
    if (el.classList.contains("xlt-block")) continue;
    if (el.closest("[data-xlt-skip]")) continue;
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
