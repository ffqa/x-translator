// @ts-check
// Translate scope: whole page vs content area. The scope root feeds walkParagraphs,
// so 全屏/内容区 is one argument, not two code paths.
// Duck-typed (no instanceof): keeps working across frames and stays unit-testable.
/** @param {{ textContent?: unknown }} [el] */
function textLen(el) {
  return typeof el?.textContent === "string" ? el.textContent.trim().length : 0;
}
/** @param {"full" | "content" | string} scope @returns {Element} */
export function resolveScopeRoot(scope) {
  if (typeof document === "undefined") throw new Error("no document");
  if (scope !== "content") return /** @type {Element} */ (document.body);
  return detectContentRoot() ?? /** @type {Element} */ (document.body);
}
/** @returns {Element | null} semantic container first, else largest text block */
export function detectContentRoot() {
  const direct = document.querySelector("main, article, [role='main']");
  if (direct && textLen(direct) > 200) return direct;
  let best = null;
  let bestLen = 0;
  for (const el of document.querySelectorAll("div, section")) {
    const len = textLen(el);
    if (len > bestLen) {
      bestLen = len;
      best = el;
    }
  }
  if (best && bestLen > 200) return best;
  return direct ?? null;
}
