// @ts-check
// Smoke test for toast.js with a minimal DOM stub (node has no DOM).
// Run: node scripts/smoke-toast.mjs
import { toast } from "../packages/core/src/toast.js";
function makeEl(tag = "div") {
  const children = [];
  const e = {
    tagName: tag,
    children,
    style: {},
    id: "",
    className: "",
    textContent: "",
    parent: null,
    appendChild(c) {
      children.push(c);
      c.parent = e;
      return c;
    },
    setAttribute() {},
    addEventListener() {},
    attachShadow() {
      const r = makeEl("#shadow");
      e.shadowRoot = r;
      return r;
    },
    querySelector(sel) {
      const want = sel.startsWith(".") ? sel.slice(1) : null;
      const walk = (n) => {
        for (const c of n.children) {
          if (want && (c.className || "").split(" ").includes(want)) return c;
          const hit = walk(c);
          if (hit) return hit;
        }
        return null;
      };
      return e.shadowRoot ? walk(e.shadowRoot) : walk(e);
    },
    remove() {
      if (e.parent) e.parent.children.splice(e.parent.children.indexOf(e), 1);
    },
  };
  return e;
}
const body = makeEl("body");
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
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
toast("翻译完成 3段 · byok", "ok");
ok(body.children.length === 1, "toast host appended");
const t = body.children[0].querySelector(".toast");
ok(!!t && t.textContent === "翻译完成 3段 · byok", "toast shows message");
ok(t.className.includes("ok"), "toast kind class");
toast("翻译失败：timeout", "err");
ok(body.children.length === 1, "second toast replaces first");
const e = body.children[0].querySelector(".toast");
ok(e.className.includes("err") && e.textContent.includes("timeout"), "error toast visible");
process.exit(failures ? 1 : 0);
