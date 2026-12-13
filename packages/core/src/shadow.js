// @ts-check
// Isolated overlay shell: one shadow host per page feature, page CSS can't touch it.
// Returns null outside DOM (lets bundles load in node for smoke tests).
/**
 * @param {string} id
 * @param {HTMLElement} [container] mount INSIDE this element (popover mode:
 * a host under <html> is an outside click and closes the popover)
 * @returns {{ host: HTMLElement, root: ShadowRoot, unmount: () => void } | null}
 */
export function createShadowHost(id, container) {
  if (typeof document === "undefined") return null;
  document.getElementById(id)?.remove();
  const host = document.createElement("div");
  host.id = id;
  const root = host.attachShadow({ mode: "open" });
  if (container) container.appendChild(host);
  else overlayRoot().appendChild(host);
  markUiHost(host);
  return { host, root, unmount: () => { unmarkUiHost(host); host.remove(); } };
}
/**
 * Where overlay hosts mount. `position: fixed` is relative to the nearest
 * ancestor with transform/filter/backdrop-filter/will-change/contain:paint/zoom,
 * so mounting inside <body> made the ball jump to the page centre whenever a
 * panel added a transform to body. <html> is almost never transformed.
 * @returns {HTMLElement}
 */
export function overlayRoot() {
  const de = typeof document !== "undefined" ? /** @type {any} */ (document.documentElement) : null;
  if (de && de.nodeType === 1 && typeof de.appendChild === "function") return de;
  return document.body;
}
/**
 * Keep an overlay host under <html>: SPAs and modals re-create body children,
 * and a host left inside a transformed body drifts away from the viewport edge.
 * @param {HTMLElement} host
 */
export function ensureOverlayAttached(host) {
  const root = overlayRoot();
  if (host.parentNode !== root) root.appendChild(host);
}
const uiHosts = new Set();
/** @param {HTMLElement} host */
export function markUiHost(host) {
  uiHosts.add(host);
}
/** @param {HTMLElement} host */
export function unmarkUiHost(host) {
  uiHosts.delete(host);
}
/**
 * True when the event landed inside ANY of our floating UI (fab, selection
 * panel, input card). Used to tell "user clicked our own chrome" apart from
 * "user clicked the page" — the former must never retrigger page features.
 * @param {Event} e
 */
export function inOwnUi(e) {
  const path = typeof e.composedPath === "function" ? e.composedPath() : [];
  return (path || []).some((n) => n != null && uiHosts.has(n));
}
/**
 * @param {string} css
 * @returns {HTMLStyleElement}
 */
export function shadowStyle(css) {
  const s = document.createElement("style");
  s.textContent = css;
  return s;
}
