// @ts-check
// Bilingual renderer: translated text goes UNDER the original (immersive
// style). One <div class="xlt-block"> per paragraph; idempotent via
// data-xlt-done. The block is appended INSIDE the paragraph container — a
// sibling insertion becomes a new flex/grid/table item and tears the page's
// own layout apart (Reddit cards, host tables). Only interactive inline
// elements (a/button/label) keep sibling placement, where a block child
// would join the link. The done marker carries a signature of the SOURCE
// text: virtualized feeds (X) recycle DOM nodes, and a recycled node must
// translate again instead of being skipped by a stale marker.
const DONE = "data-xlt-done";
const CLS = "xlt-block";
/** @param {string} text */
export function srcSig(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}
/** The paragraph's own text, our output excluded. Real DOM walks childNodes;
 * stub DOMs keep text in a property, where the block is the LAST child so its
 * text is a suffix. @param {HTMLElement} el */
export function sourceText(el) {
  if (el.childNodes) {
    let kids = "";
    for (const n of el.childNodes) {
      if (n.nodeType === 1 && /** @type {any} */ (n).classList?.contains(CLS)) continue;
      kids += n.textContent ?? "";
    }
    return kids.trim();
  }
  let t = el.textContent || "";
  for (const c of /** @type {any} */ (el).children ?? []) {
    if (c.classList?.contains(CLS)) t = t.slice(0, Math.max(0, t.length - (c.textContent || "").length));
  }
  return t.trim();
}
/**
 * @param {HTMLElement} el
 * @param {string} translated
 */
export function renderBilingual(el, translated) {
  clearOne(el);
  const src = (el.textContent || "").trim(); // before our block joins the tree
  const div = document.createElement("div");
  div.className = CLS;
  div.textContent = translated;
  const tag = el.tagName;
  if (tag === "A" || tag === "BUTTON" || tag === "LABEL") el.insertAdjacentElement("afterend", div);
  else el.appendChild(div);
  el.setAttribute(DONE, srcSig(src));
}
/** @param {ParentNode} [root] */
export function clearTranslations(root = document) {
  for (const n of root.querySelectorAll(`.${CLS}`)) n.remove();
  for (const n of root.querySelectorAll(`[${DONE}]`)) n.removeAttribute(DONE);
}
/**
 * Remove this paragraph's own output before (re)rendering. ALL consecutive
 * blocks go, not just the first: if two runs ever raced (toggle spam, a page
 * script inserting nodes mid-loop), a single removal leaves the twin behind.
 * @param {HTMLElement} el
 */
function clearOne(el) {
  // Legacy sibling placement (and interactive inline targets): trailing blocks
  let next = el.nextElementSibling;
  while (next && next.classList && next.classList.contains(CLS)) {
    const kill = next;
    next = next.nextElementSibling;
    kill.remove();
  }
  // Inside placement: our block is a child of the paragraph itself
  for (const c of /** @type {any} */ (el).children ?? []) {
    if (c.classList?.contains(CLS)) c.remove();
  }
  el.removeAttribute(DONE);
}
