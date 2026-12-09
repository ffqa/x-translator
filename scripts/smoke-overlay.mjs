// @ts-check
// Overlay anchoring: hosts must live under <html>, never inside a transformed
// <body> (drawers/modals add transform to body → every fixed child re-anchors
// to that element and the ball jumps to the page centre).
// Run: node scripts/smoke-overlay.mjs
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
function el(tag = "div") {
  const children = [];
  const e = {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    id: "",
    className: "",
    children,
    style: {},
    appendChild(c) {
      if (c.parentNode) c.parentNode.children.splice(c.parentNode.children.indexOf(c), 1);
      children.push(c);
      c.parentNode = e;
      return c;
    },
    remove() {
      if (e.parentNode) e.parentNode.children.splice(e.parentNode.children.indexOf(e), 1);
      e.parentNode = null;
    },
    attachShadow() {
      const r = el("#shadow");
      e.shadowRoot = r;
      return r;
    },
    getElementById: () => null,
    querySelector: () => null,
  };
  return e;
}
const html = el("html");
const body = el("body");
html.appendChild(body);
html.style.transform = "translateZ(0)"; // the real-world trigger, on <body>/<html>
// @ts-ignore
globalThis.document = {
  documentElement: html,
  body,
  createElement: (t) => el(t),
  getElementById: (id) => {
    const walk = (n) => {
      if (n.id === id) return n;
      for (const c of n.children) {
        const hit = walk(c);
        if (hit) return hit;
      }
      return null;
    };
    return walk(html);
  },
};
const { createShadowHost, ensureOverlayAttached, overlayRoot } = await import("../packages/core/src/shadow.js");
ok(overlayRoot() === html, "overlay root is <html>, not <body>");
const a = createShadowHost("xlt-a");
ok(!!a && a.host.parentNode === html, "new host mounts under <html>");
ok(html.children.includes(a.host) && !body.children.includes(a.host), "host is not inside <body>");
// A host left in body (older build, or an SPA re-parenting children) is moved
// back before positioning — that is what fixes the mid-page ball at runtime.
const stray = el("div");
body.appendChild(stray);
ensureOverlayAttached(stray);
ok(stray.parentNode === html, "stray body-mounted host is reattached to <html>");
// No duplicate nodes after repeated calls.
ensureOverlayAttached(stray);
ok(html.children.filter((c) => c === stray).length === 1, "reattach is idempotent");
// Re-hosting the same id replaces the old host instead of stacking copies.
const again = createShadowHost("xlt-a");
ok(html.children.filter((c) => c.id === "xlt-a").length === 1, "same id never stacks hosts");
ok(again !== a, "createShadowHost returns the new shell");
// When <html> is missing (fragment tests), fall back to body instead of throwing.
// @ts-ignore
globalThis.document.documentElement = { nodeType: 9 };
ok(overlayRoot() === body, "falls back to body without an element documentElement");
process.exit(failures ? 1 : 0);
