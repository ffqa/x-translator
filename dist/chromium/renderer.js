// @ts-check
// Bilingual renderer: translated text goes UNDER the original (immersive style).
// One <div class="xlt-block"> per paragraph; idempotent via data-xlt-done.
const DONE = "data-xlt-done";
const CLS = "xlt-block";
/**
 * @param {HTMLElement} el
 * @param {string} translated
 */
export function renderBilingual(el, translated) {
  clearOne(el);
  const div = document.createElement("div");
  div.className = CLS;
  div.textContent = translated;
  el.insertAdjacentElement("afterend", div);
  el.setAttribute(DONE, "1");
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
  let next = el.nextElementSibling;
  while (next && next.classList && next.classList.contains(CLS)) {
    const kill = next;
    next = next.nextElementSibling;
    kill.remove();
  }
  el.removeAttribute(DONE);
}
