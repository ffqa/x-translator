// @ts-check
// Page-level toast: the full-page flow must be LOUD (start/done/error).
// Silence after clicking translate ("点了没显示") was a bug, not a design choice.
import { createShadowHost, shadowStyle } from "./shadow.js";
const HOST_ID = "xlt-toast-host";
const CSS = [
  ".toast{position:fixed;left:50%;bottom:48px;transform:translateX(-50%);z-index:2147483647;",
  "max-width:min(480px,90vw);padding:10px 16px;border-radius:10px;font-size:14px;line-height:1.5;",
  "font-family:system-ui,sans-serif;color:#fff;background:#111;box-shadow:0 6px 20px rgba(0,0,0,.35)}",
  ".toast.ok{background:#15803d}",
  ".toast.err{background:#b91c1c}",
].join("");
/** @param {string} msg @param {"info" | "ok" | "err"} [kind] @param {number} [ms] */
export function toast(msg, kind = "info", ms) {
  if (typeof document === "undefined" || !document.body) return;
  document.getElementById(HOST_ID)?.remove();
  const created = createShadowHost(HOST_ID);
  if (!created) return;
  const { root, unmount } = created;
  root.appendChild(shadowStyle(CSS));
  const d = document.createElement("div");
  d.className = kind === "info" ? "toast" : `toast ${kind}`;
  d.textContent = msg;
  root.appendChild(d);
  const t = setTimeout(unmount, ms ?? (kind === "err" ? 6000 : 3000));
  if (t && typeof t.unref === "function") t.unref();
}
