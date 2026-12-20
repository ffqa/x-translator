// @ts-check
// Floating translate button. Hover reveals a compact icon rail (translate
// settings / ball settings / compose / close) — NOT a big panel. Clicking a
// rail icon opens a narrow panel (232px). Draggable, prefs persisted.
import { createShadowHost, shadowStyle, ensureOverlayAttached } from "./shadow.js";
import { loadSettings, saveSettings } from "./settings.js";
import { LANGS } from "./langs.js";
import { ext } from "./ext.js";
import { setUiLang, t, UI_LANGS } from "./i18n.js";
import { BALL, ballCss, fabIconSvg } from "./ball.js";
import { openCompose } from "./compose.js";
// Ball mark = the extension logo's double arrow, drawn with currentColor so it
// follows the ball's state (dark on white, white on the active blue, white on
// error red). Language-neutral: the UI ships in 7 languages, no CJK/Latin text.
// Rendered with innerHTML so no extra DOM plumbing is needed; shadow CSS sizes it.
const FAB_ICON = fabIconSvg();
const HOST_ID = "xlt-fab-host";
const PANEL_W = 232;
const CSS = [
  ...ballCss(),
  ".rail{position:fixed;z-index:2147483647;display:none;flex-direction:column;gap:6px}",
  ".rail.show{display:flex}",
  ".rail.small{gap:4px}",
  ".rbtn{width:30px;height:30px;border-radius:50%;border:none;background:#fff;color:#0284c7;",
  "box-shadow:0 2px 8px rgba(0,0,0,.22);cursor:pointer;font-size:14px;line-height:1;",
  "display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;padding:0}",
  ".rail.small .rbtn{width:22px;height:22px;font-size:11px}",
  ".rbtn.x{color:#6b7280}",
  // Width follows the content (the 8-tag language row needs more than 232px);
  // a fixed width used to clip it and spill past the panel edge.
  ".menu{position:fixed;z-index:2147483647;width:max-content;min-width:232px;",
  "max-width:min(320px,calc(100vw - 8px));box-sizing:border-box;",
  "background:#fff;color:#111;",
  "border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.22);font-family:system-ui,sans-serif;",
  "font-size:13px;padding:10px 12px;display:none}",
  ".menu.open{display:block}",
  ".m-head{display:flex;align-items:center;justify-content:space-between;font-size:14px;",
  "font-weight:600;margin-bottom:6px}",
  ".m-x{background:none;border:none;font-size:15px;color:#aaa;cursor:pointer;padding:0 2px}",
  ".seg{display:flex;background:#f1f1f4;border-radius:8px;padding:2px;margin:4px 0 8px}",
  ".seg button{flex:1;border:none;background:transparent;border-radius:6px;padding:5px 0;",
  "font-size:12px;cursor:pointer;color:#666;font-family:inherit}",
  ".seg button.on{background:#111;color:#fff}",
  ".seg.tight{padding:2px;gap:1px}",
  ".seg.tight button{padding:5px 0;font-size:11px;min-width:22px}",
  ".row{display:flex;align-items:center;justify-content:space-between;margin:7px 0;font-size:12.5px}",
  ".sw{width:34px;height:20px;border-radius:10px;border:none;background:#d4d4d8;cursor:pointer;position:relative;flex:none}",
  ".sw::after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.3)}",
  ".sw.on{background:#0ea5e9}",
  ".sw.on::after{left:16px}",
  ".m-select{width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #ddd;border-radius:6px;font-size:12.5px}",
  ".m-foot{display:block;width:100%;margin-top:8px;padding:7px 0;background:none;border:none;",
  "border-top:1px solid #eee;color:#0284c7;font-size:12.5px;font-weight:600;cursor:pointer;font-family:inherit}"
].join("");
// The live ball, for every panel placement to avoid (THE never-cover rule).
let ballState = { rect: () => null, dock: () => "right" };
/** THE never-cover-the-ball guard, callable from any panel module. */
export function avoidBall(el) {
  if (typeof avoidBallInner === "function") avoidBallInner(el);
}
/** @returns {{ unmount: () => void, error: (msg: string) => void, refresh: () => void }} */
function noopApi() {
  return { unmount: () => {}, error: () => {}, refresh: () => {} };
}
/**
 * @param {{ onToggle: () => void, isActive: () => boolean }} opts
 */

/**
 * Feasible ball travel: the rail must fit on the side it unpacks to, so the
 * ball can never rest somewhere its rail would clip. Upper half → rail below →
 * the rail's full length is reserved under the ball; lower half → mirror.
 * Viewports shorter than ball + rail fall back to a plain clamp. Module-level
 * and pure (viewport height is a parameter) so tests can drive it directly.
 * @param {number} y @param {number} SZ @param {number} RAIL_H @param {number} vh
 */
export function clampBallY(y, SZ, RAIL_H, vh) {
  const GAP = 8;
  const M = 4;
  const lower = y + SZ / 2 >= vh / 2;
  let lo;
  let hi;
  if (lower) {
    lo = RAIL_H + GAP + M;
    hi = vh - SZ;
  } else {
    lo = 0;
    hi = vh - SZ - GAP - RAIL_H - GAP - M;
  }
  if (lo > hi) {
    lo = 0;
    hi = Math.max(0, vh - SZ);
  }
  return Math.max(lo, Math.min(hi, y));
}
export function mountFloating(opts) {
  if (typeof document === "undefined") return noopApi();
  if (typeof window !== "undefined" && window.top !== window.self) return noopApi();
  if (document.getElementById(HOST_ID)) return noopApi();
  if (!document.body) return noopApi();
  const created = createShadowHost(HOST_ID);
  if (!created) return noopApi();
  const { host, root, unmount } = created;
  root.appendChild(shadowStyle(CSS));
  const btn = document.createElement("button");
  btn.className = "fab";
  btn.innerHTML = FAB_ICON;
  btn.title = t("translateHint");
  const rail = document.createElement("div");
  rail.className = "rail";
  const panel = document.createElement("div");
  panel.className = "menu";
  root.appendChild(btn);
  root.appendChild(rail);
  root.appendChild(panel);
  /** @type {{ x: number|null, y: number|null, small: boolean, hidden: boolean, dark: boolean, selection: boolean }} */
  let pref = { x: null, y: null, small: false, hidden: false, dark: false, selection: true };
  let scope = "content";
  let target = "zh-CN";
  let uiLangPref = "auto";
  let panelKind = ""; // "" | "global" | "ball"
  let dock = "right"; // last placement: "left" | "right" (placePanel reads it)
  let reopenBlocked = false;
  let hideTimer = 0;
  const sync = () => {
    if (opts.isActive()) btn.classList.add("active");
    else btn.classList.remove("active");
  };
  // Edge-snapped ball: it lives ONLY on the left or right viewport edge
  // (like the reference), dragging releases snap to the nearer edge, and the
  // At the edge the ball stays a full circle (flattening it read as a rounded
  // rectangle, not a ball) — just flush against the border.
  // Rail + panel stack in the same column and flip above/below by room.
  // Layout width minus whatever scrollbar actually narrows the page. The
  // scrollbar can live on <html> OR on <body> (html,body{height:100%}
  // body{overflow-y:auto} is a common pattern) — documentElement.clientWidth
  // alone misses the body one, so take the tightest of both plus a probe that
  // measures the document's classic scrollbar width directly.
  let lastHealLog = 0;
  // Layout width = what fixed positioning should respect: the VIEWPORT
  // (innerWidth) narrowed by the scrollbar the DOCUMENT has
  // (documentElement.clientWidth). A constrained body (body{max-width}) must
  // NOT pull the ball into the page — the ball docks at the screen edge.
  // Exception: the body-scroller pattern (html,body{height:100%}
  // body{overflow-y:auto}; Chromium narrows documentElement anyway, Firefox
  // does not) — when the body actually scrolls, its clientWidth is the truth.
  function viewW() {
    let w = window.innerWidth;
    const de = document.documentElement?.clientWidth;
    if (typeof de === "number" && de > 0) w = Math.min(w, de);
    const bd = document.body;
    if (bd && bd.scrollHeight > bd.clientHeight + 1) {
      const bcw = bd.clientWidth;
      if (typeof bcw === "number" && bcw > 0) w = Math.min(w, bcw);
    }
    return Math.max(0, w);
  }
  /** Horizontal bounds of what the user can actually see: a classic
   * scrollbar narrows it, and pinch-zoom (visualViewport) can park fixed UI
   * outside the visible window. Re-read on every call. */
  function bounds() {
    const vv = /** @type {any} */ (window).visualViewport;
    const offL = typeof vv?.offsetLeft === "number" ? vv.offsetLeft : 0;
    const vw = typeof vv?.width === "number" && vv.width > 0 ? vv.width : viewW();
    const left = Math.max(0, Math.min(offL, viewW()));
    const right = Math.max(left, Math.min(viewW(), offL + vw));
    return { left, right };
  }
  function edgeOf(x, ballW) {
    const b = bounds();
    return x + ballW / 2 < (b.left + b.right) / 2 ? "left" : "right";
  }
  function applyPos() {
    const small = !!pref.small;
    const ICON = small ? 22 : 30;
    const RAIL_H = 4 * ICON + 3 * (small ? 4 : 6);
    const SZ = small ? BALL.small.size : BALL.normal.size; // plate diameter
    const PAD = (SZ - (small ? BALL.small.discR : BALL.normal.discR) * 2) / 2;
    const b = bounds();
    let ballX;
    dock = "right";
    if (pref.x != null) {
      // free drag position → snap to the nearer edge on release (see endDrag)
      ballX = Math.max(b.left, Math.min(b.right - SZ, pref.x));
      dock = edgeOf(ballX, SZ);
    } else {
      dock = "right";
      ballX = b.right - SZ;
    }
    let ballY =
      pref.y != null
        ? clampBallY(pref.y, SZ, RAIL_H, window.innerHeight)
        : Math.round(window.innerHeight / 2 - SZ / 2);
    // Direction follows the ball's half: upper half → rail below, lower half →
    // rail above. A pure fit-check ("only flip when it clips") reads as "always
    // above" everywhere except the very top. The fit guard below is only the
    // fallback for viewports shorter than ball + rail combined.
    let flipDown = ballY + SZ / 2 < window.innerHeight / 2;
    if (flipDown && ballY + SZ + 8 + RAIL_H + 8 > window.innerHeight - 4) flipDown = false;
    else if (!flipDown && ballY - RAIL_H - 8 < 4) flipDown = true;
    // Docked: the plate's flat side sits on the border (BALL.gap = 0); its
    // padding is what keeps the icon off the edge.
    ballX = dock === "right" ? b.right - SZ - BALL.gap : b.left + BALL.gap;
    btn.style.left = ballX + "px";
    btn.style.top = ballY + "px";
    btn.style.right = "";
    btn.style.transform = "";
    // SELF-HEAL: whatever broke the coordinate system (zoom/transform on
    // <html>, inner scrollers, anything we did not predict) shows up as the
    // RENDERED box landing off the intended spot — measure it once and
    // compensate. Report when it fires so the cause can be reported.
    const rb = btn.getBoundingClientRect?.();
    if (rb && Number.isFinite(rb.left) && rb.width) {
      const dx = (dock === "right" ? b.right : b.left) - (dock === "right" ? rb.right : rb.left);
      const dy = ballY - rb.top;
      if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
        const fixedX = ballX + dx;
        const fixedY = ballY + dy;
        // Apply only when the correction lands back INSIDE the intended
        // bounds: zoom/transform push the ball out and the fix pulls it back.
        // Arbitrary stub rects would otherwise corrupt test geometry.
        if (fixedX >= b.left - 0.5 && fixedX <= b.right - SZ + 0.5) {
          ballX = fixedX;
          ballY = fixedY;
          btn.style.left = Math.round(ballX) + "px";
          btn.style.top = Math.round(ballY) + "px";
          const now = Date.now();
          if (now - lastHealLog > 5000) {
            lastHealLog = now;
            console.warn("[xlt] ball self-healed", {
              intendedLeft: Math.round(fixedX - dx),
              dx: Math.round(dx),
              dy: Math.round(dy),
              innerWidth: window.innerWidth,
              htmlClientWidth: document.documentElement?.clientWidth,
              bodyClientWidth: document.body?.clientWidth,
              htmlZoom: (typeof getComputedStyle === "function" && getComputedStyle(document.documentElement)?.zoom) || undefined,
              htmlTransform: (typeof getComputedStyle === "function" && getComputedStyle(document.documentElement)?.transform) || undefined,
            });
          }
        }
      }
    }

    const discLeft = ballX + PAD;
    const discRight = ballX + SZ - PAD;
    rail.classList.toggle("small", small);
    orderRail(flipDown);
    btn.classList.toggle("dock-r", dock === "right");
    btn.classList.toggle("dock-l", dock === "left");
    // rail icons share the disc's column, aligned to its rim
    rail.style.left = (dock === "right" ? discRight - ICON : discLeft) + "px";
    rail.style.right = "";
    rail.style.transform = "";
    rail.style.top = flipDown ? ballY + SZ + 8 + "px" : Math.max(4, ballY - RAIL_H - 8) + "px";
    // The panel is positioned by placePanel() when it opens (it knows the real
    // height and the clicked icon). Nothing here may pre-place it, or a stale
    // above/below guess flashes for one frame before the correction lands.
    panel.style.transform = "";
  }
  function clearHide() {
    clearTimeout(hideTimer);
    hideTimer = 0;
  }
  function hideAll() {
    clearHide();
    rail.classList.remove("show");
    panel.classList.remove("open");
    panelKind = "";
  }
  function scheduleHide() {
    clearHide();
    reopenBlocked = false;
    hideTimer = setTimeout(() => {
      if (!panel.classList.contains("open")) rail.classList.remove("show");
    }, 260);
    if (hideTimer && typeof hideTimer.unref === "function") hideTimer.unref();
  }
  // Panels open beside the icon that asked for them: build the panel next to
  // the clicked rail button, stacked vertically (--above: button sits on top,
  // panel grows down; button at the bottom, panel grows up), and never leave it
  // outside the viewport. Anchoring horizontally first answers "which icon?",
  // the vertical flip answers "which side fits?", and fitPanel is only the
  // final guardrail that keeps 4px of margin.
  /** @param {"global" | "ball"} kind @param {HTMLButtonElement} [at] */
  function openPanel(kind, at) {
    panelKind = kind;
    rail.classList.add("show");
    panel.classList.add("open");
    renderPanel(at); // ends with fitPanel()
  }
  /**
   * Put the panel next to the clicked rail icon: same column as the rail, panel
   * edge flush with the button edge, growing down when there is room below and
   * up when there is not. The panel never leaves the viewport — it flips first,
   * fitPanel only trims the last 4px.
   * @param {HTMLButtonElement} [at]
   */
  /** THE rule: a panel may never sit over the ball. Slides it to the page
   * side of the ball column; when there is no horizontal room, slides it
   * vertically clear of the ball's band. @param {HTMLElement} el */
  /** @param {HTMLElement} el */
  function avoidBallInner(el) {
    const r = ballState.rect();
    if (!r || !r.width) return; // ball hidden/unmeasurable: nothing to avoid
    const p = el.getBoundingClientRect?.();
    if (!p || !p.width || !p.height) return;
    const overlap =
      p.left < r.right + 4 && p.right > r.left - 4 && p.top < r.bottom + 4 && p.bottom > r.top - 4;
    if (!overlap) return;
    const M = 4;
    const dockRight = ballState.dock() === "right";
    const side = dockRight ? r.left - 8 - p.width : r.right + 8;
    if (side >= M && side + p.width <= window.innerWidth - M) {
      el.style.left = Math.round(side) + "px";
      el.style.right = "";
      return;
    }
    const above = r.top - M - p.height;
    const below = r.bottom + M;
    el.style.top = Math.round(above >= M ? above : Math.min(below, Math.max(M, window.innerHeight - M - p.height))) + "px";
  }
  function placePanel(at) {
    const M = 4;
    const GAP = 8;
    const vw = viewW();
    const vh = window.innerHeight;
    const b = (() => {
      const el = at ?? rail.children[0];
      if (!el || typeof el.getBoundingClientRect !== "function") return null;
      return el.getBoundingClientRect();
    })();
    if (!b || !b.width) return fitPanel(); // no geometry (tests): legacy path
    const W = panel.offsetWidth || PANEL_W;
    const H = panel.offsetHeight || panel.scrollHeight || 0;
    const onRight = dock === "right";
    const railBox = typeof rail.getBoundingClientRect === "function" ? rail.getBoundingClientRect() : null;
    // Fly out to the PAGE side of the icon column — never over the ball or the
    // rail. Docked right → panel sits left of the column; docked left → right.
    let left = railBox && railBox.width ? (onRight ? railBox.left - GAP - W : railBox.right + GAP) : onRight ? b.left - GAP - W : b.right + GAP;
    if (left < M || left + W > vw - M) {
      // no room on the page side: fall back to the other side, then clamp
      left = onRight ? b.right + GAP : b.left - GAP - W;
    }
    if (left < M) left = M;
    if (left + W > vw - M) left = vw - M - W;
    panel.style.left = Math.round(Math.max(M, left)) + "px";
    // Vertically follow the clicked icon, then slide only as far as needed.
    // A ball pushed near the top means its rail was already unpacked below it
    // (flipDown): the panel belongs below the icon, and so must the × end —
    // closest to the ball is always a settings icon, never ×.
    let top = b.top;
    if (H && top + H > vh - M) top = vh - M - H;
    if (top < M) top = M;
    panel.style.top = Math.round(top) + "px";
    panel.style.bottom = "auto";
    avoidBall(panel);
    fitPanel();
  }

  // After content renders, pull the panel back on-screen: measure the real
  // box (CSS transform only shifts it) and clamp against the viewport.
  function fitPanel() {
    try {
      if (!panel.offsetHeight) return;
      const vw = viewW();
      const vh = window.innerHeight;
      const r = panel.getBoundingClientRect();
      let dx = 0;
      let dy = 0;
      if (r.left < 4) dx = 4 - r.left;
      else if (r.right > vw - 4) dx = vw - 4 - r.right;
      if (r.top < 4) dy = 4 - r.top;
      else if (r.bottom > vh - 4) dy = vh - 4 - r.bottom;
      panel.style.transform = dx || dy ? `translate(${Math.round(dx)}px, ${Math.round(dy)}px)` : "";
    } catch {
      /* measurement unavailable (test stub): keep applyPos placement */
    }
  }
  function renderPanel(at) {
    if (!panelKind) return;
    panel.textContent = "";
    placePanel(at);
    const head = document.createElement("div");
    head.className = "m-head";
    const span = document.createElement("span");
    span.textContent = panelKind === "global" ? t("transSettings") : t("ballSettings");
    const x = document.createElement("button");
    x.className = "m-x";
    x.textContent = "×";
    x.addEventListener("click", () => {
      panel.classList.remove("open");
      panelKind = "";
      rail.classList.remove("show");
    });
    head.appendChild(span);
    head.appendChild(x);
    panel.appendChild(head);
    if (panelKind === "global") renderGlobal(); else renderBall();
    const foot = document.createElement("button");
    foot.className = "m-foot";
    foot.textContent = t("settings");
    foot.addEventListener("click", () => {
      // Ask the background worker to open it: extension pages open reliably
      // from there, while a content-script direct call silently no-ops.
      try {
        const p = ext?.runtime?.sendMessage?.({ type: "xlt:open-options" });
        if (p && typeof p.catch === "function") p.catch(() => {});
      } catch {
        /* background will be reloaded with the extension; user can use popup */
      }
      panel.classList.remove("open");
      panelKind = "";
      rail.classList.remove("show");
    });
    panel.appendChild(foot);
    placePanel(at);
  }
  /** @param {[string, string][]} options @param {string} val @param {(v: string) => void} onPick */
  function segRow(options, val, onPick) {
    const seg = document.createElement("div");
    seg.className = "seg";
    for (const [code, label] of options) {
      const b = document.createElement("button");
      b.textContent = label;
      if (code === val) b.classList.add("on");
      b.addEventListener("click", () => onPick(code));
      seg.appendChild(b);
    }
    return seg;
  }
  /** @param {string} label @param {boolean} val @param {(v: boolean) => void} onFlip */
  function toggleRow(label, val, onFlip) {
    const row = document.createElement("div");
    row.className = "row";
    const s = document.createElement("span");
    s.textContent = label;
    const sw = document.createElement("button");
    sw.className = "sw" + (val ? " on" : "");
    sw.addEventListener("click", () => onFlip(!sw.classList.contains("on")));
    row.appendChild(s);
    row.appendChild(sw);
    return row;
  }
  const TARGETS = LANGS;
  function renderGlobal() {
    const lab = document.createElement("div");
    lab.className = "row";
    const s = document.createElement("span");
    s.textContent = t("pageTarget");
    lab.appendChild(s);
    panel.appendChild(lab);
    const sel = document.createElement("select");
    sel.className = "m-select";
    for (const [code, label] of TARGETS) {
      const o = document.createElement("option");
      o.value = code;
      o.textContent = label;
      if (code === target) o.selected = true;
      sel.appendChild(o);
    }
    sel.addEventListener("change", () => {
      target = sel.value;
      saveSettings({ target }).catch(() => {});
    });
    panel.appendChild(sel);
    const lab2 = document.createElement("div");
    lab2.className = "row";
    const s2 = document.createElement("span");
    s2.textContent = t("scope");
    lab2.appendChild(s2);
    panel.appendChild(lab2);
    panel.appendChild(
      segRow(
        [
          ["content", t("scopeContent")],
          ["full", t("scopeFull")],
        ],
        scope,
        (v) => {
          scope = v;
          saveSettings({ scope }).catch(() => {});
          renderPanel();
        },
      ),
    );
    // Interface language: one row of short tags so every supported UI language
    // is reachable from the page, not just the settings page.
    const lab3 = document.createElement("div");
    lab3.className = "row";
    const s3 = document.createElement("span");
    s3.textContent = t("uiLang");
    lab3.appendChild(s3);
    panel.appendChild(lab3);
    const langSeg = segRow(
      UI_LANGS.map(([code, , short]) => [code, code === "auto" ? t("auto") : short]),
      uiLangPref,
      (v) => {
        uiLangPref = v;
        setUiLang(v);
        saveSettings({ uiLang: v }).catch(() => {});
        applyAll(); // relabels the tooltip and the open panel in place
      },
    );
    langSeg.classList.add("tight");
    panel.appendChild(langSeg);
  }
  function renderBall() {
    panel.appendChild(
      segRow(
        [
          ["light", t("light")],
          ["dark", t("dark")],
        ],
        pref.dark ? "dark" : "light",
        (v) => void saveFab({ dark: v === "dark" }),
      ),
    );
    panel.appendChild(toggleRow(t("smallBall"), pref.small, (v) => void saveFab({ small: v })));
    panel.appendChild(toggleRow(t("hideBall"), pref.hidden, (v) => void saveFab({ hidden: v })));
    panel.appendChild(toggleRow(t("selectionOn"), pref.selection, (v) => void saveFab({ selection: v })));
  }
  function applyAll() {
    ensureOverlayAttached(host); // body transform/modal rebuilds must not drag us
    btn.title = t("translateHint");
    // Rail labels are built at mount, before settings (and uiLang) load: relabel
    // them on every applyAll so a language switch is not frozen into the rail.
    railGlobal.title = t("transSettings");
    railBall.title = t("ballSettings");
    railCompose.title = t("compose");
    railClose.title = t("close");
    btn.classList.toggle("small", !!pref.small);
    btn.classList.toggle("dark", !!pref.dark);
    host.style.display = pref.hidden ? "none" : "";
    applyPos();
    sync();
    if (panelKind) renderPanel();
  }
  async function refresh() {
    try {
      const s = await loadSettings();
      setUiLang(s.uiLang);
      pref = { ...pref, ...(s.fab ?? {}) };
      if (s.scope === "full" || s.scope === "content") scope = s.scope;
      if (typeof s.target === "string" && s.target) target = s.target;
      if (typeof s.uiLang === "string" && s.uiLang) uiLangPref = s.uiLang;
    } catch {
      /* keep current */
    }
    applyAll();
  }
  /** persist one fab pref without clobbering the others */
  async function saveFab(patch) {
    pref = { ...pref, ...patch };
    try {
      const s = await loadSettings();
      await saveSettings({ fab: { ...(s.fab ?? {}), ...patch } });
    } catch {
      /* non-fatal */
    }
    applyAll();
  }
  /** @param {string} icon @param {string} title @param {(b: HTMLButtonElement) => void} onClick */
  function railBtn(icon, title, onClick, cls = "rbtn") {
    const b = document.createElement("button");
    b.className = cls;
    b.textContent = icon;
    b.title = title;
    b.addEventListener("click", () => onClick(b));
    return b;
  }
  const railGlobal = railBtn("◎", t("transSettings"), (b) => openPanel("global", b));
  const railBall = railBtn("☰", t("ballSettings"), (b) => openPanel("ball", b));
  const railCompose = railBtn("✎", t("compose"), () => {
    hideAll();
    reopenBlocked = true;
    openComposeBeside(); // beside the ball, guarded by avoidBall
  });
  /** Rail button AND popup entry both use this: the popup knows nothing
   * about the ball's position, so the anchor + never-cover guard live here.
   * @returns {{ unmount: () => void, error: (msg: string) => void, refresh: () => void }} */
  function openComposeBeside() {
    const r = btn.getBoundingClientRect?.();
    const anchor =
      r && r.width
        ? { left: dock === "right" ? r.left - 8 - 440 : r.right + 8, top: r.top }
        : undefined;
    openCompose(anchor);
    const cmp = document.getElementById("xlt-compose-host")?.shadowRoot?.querySelector(".cmp");
    if (cmp) avoidBall(cmp);
  }

  const railClose = railBtn(
    "×",
    t("close"),
    () => {
      hideAll();
      reopenBlocked = true;
    },
    "rbtn x",
  );
  /**
   * Order follows the ball's side: the rail grows away from the ball, so the
   * close button is always the FARTHEST from it. When the rail sits below the
   * ball the order is ◎ ☰ ×; above the ball it mirrors to × ☰ ◎. A close
   * button next to the ball is a misclick waiting to happen.
   * @param {boolean} below
   */
  function orderRail(below) {
    const want = below ? [railGlobal, railBall, railCompose, railClose] : [railClose, railCompose, railBall, railGlobal];
    const cur = [...rail.children];
    if (cur.length === want.length && cur.every((c, i) => c === want[i])) return;
    rail.textContent = "";
    for (const b of want) rail.appendChild(b);
  }
  btn.addEventListener("mouseenter", () => {
    if (reopenBlocked) return;
    clearHide();
    rail.classList.add("show");
  });
  btn.addEventListener("mouseleave", scheduleHide);
  rail.addEventListener("mouseenter", clearHide);
  rail.addEventListener("mouseleave", scheduleHide);
  panel.addEventListener("mouseenter", clearHide);
  panel.addEventListener("mouseleave", () => {
    panel.classList.remove("open");
    panelKind = "";
    scheduleHide();
  });
  // drag vs click: move > 6px = drag (persist position), else click = translate
  let downX = 0;
  let downY = 0;
  let origLeft = 0;
  let origTop = 0;
  let moved = false;
  let dragBounds = null; // cached once per drag: pointermove must not force layout
  btn.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    moved = false;
    reopenBlocked = false;
    downX = e.clientX;
    downY = e.clientY;
    const r = btn.getBoundingClientRect?.();
    origLeft = r?.left ?? 0;
    origTop = r?.top ?? 0;
    dragBounds = bounds();
    btn.classList.add("drag");
    hideAll();
    try {
      btn.setPointerCapture?.(e.pointerId);
    } catch {
      /* noop */
    }
  });
  btn.addEventListener("pointermove", (e) => {
    if (!btn.classList.contains("drag")) return;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) moved = true;
    if (!moved) return;
    const SZ = pref.small ? BALL.small.size : BALL.normal.size;
    const ICON = pref.small ? 22 : 30;
    const RAIL_H = 4 * ICON + 3 * (pref.small ? 4 : 6);
    const db = dragBounds ?? bounds();
    btn.style.left = Math.max(db.left, Math.min(db.right - SZ, origLeft + e.clientX - downX)) + "px";
    btn.style.top = clampBallY(origTop + e.clientY - downY, SZ, RAIL_H, window.innerHeight) + "px";
    btn.style.right = "";
    btn.style.transform = "";
  });
  const endDrag = (e) => {
    if (!btn.classList.contains("drag")) return;
    btn.classList.remove("drag");
    dragBounds = null;
    if (moved) {
      const SZ = pref.small ? BALL.small.size : BALL.normal.size;
      const ICON = pref.small ? 22 : 30;
      const RAIL_H = 4 * ICON + 3 * (pref.small ? 4 : 6);
      const eb = dragBounds ?? bounds();
      let x = Math.max(eb.left, Math.min(eb.right - SZ, origLeft + e.clientX - downX));
      const y = clampBallY(origTop + e.clientY - downY, SZ, RAIL_H, window.innerHeight);
      // snap: ball lives ONLY on the left/right edge, never mid-air
      // preview the docked gap while dragging, so release does not jump
      x = edgeOf(x, SZ) === "left" ? eb.left + BALL.gap : eb.right - SZ - BALL.gap;
      void saveFab({ x: Math.round(x), y: Math.round(y) });
    }
  };
  btn.addEventListener("pointerup", endDrag);
  btn.addEventListener("pointercancel", () => btn.classList.remove("drag"));
  btn.addEventListener("click", () => {
    if (moved) {
      moved = false; // drag's click: swallow
      return;
    }
    hideAll();
    opts.onToggle();
    sync();
  });
  ballState = {
    rect: () => btn.getBoundingClientRect?.() ?? null,
    dock: () => dock,
  };
  // A transform/filter on <html>/<body> (drawers, modals, page transitions)
  // re-anchors every fixed child to that element. Re-place when the page's
  // root attributes change, so the ball returns to the edge immediately.
  const teardown = [];
  try {
    const de = /** @type {any} */ (globalThis.document?.documentElement);
    const bd = /** @type {any} */ (globalThis.document?.body);
    if (typeof MutationObserver === "function" && de?.nodeType === 1) {
      const mo = new MutationObserver(() => {
        if (btn.classList.contains("drag")) return; // pointermove owns the box
        ensureOverlayAttached(host);
        applyPos();
      });
      const opts = { attributes: true, attributeFilter: ["class", "style", "hidden"] };
      mo.observe(de, opts);
      if (bd && bd !== de) mo.observe(bd, opts);
      teardown.push(() => mo.disconnect());
    }
    const onResize = () => {
      ensureOverlayAttached(host);
      applyPos();
    };
    if (typeof window !== "undefined" && window.addEventListener) {
      window.addEventListener("resize", onResize);
      teardown.push(() => window.removeEventListener?.("resize", onResize));
    }
    // Classic scrollbars appear/disappear AFTER load (content grows): the
    // layout width changes with no window resize — a ResizeObserver on <html>
    // and <body> (either can be the scroller) fires on that box change and
    // re-docks the ball.
    if (typeof ResizeObserver === "function" && de?.nodeType === 1) {
      const ro = new ResizeObserver(onResize);
      ro.observe(de);
      if (bd && bd !== de && bd.nodeType === 1) ro.observe(bd);
      teardown.push(() => ro.disconnect());
    }
    // Pinch-zoom (visualViewport) can park fixed UI outside the visible window.
    const vv = /** @type {any} */ (window).visualViewport;
    if (vv?.addEventListener) {
      vv.addEventListener("resize", onResize);
      vv.addEventListener("scroll", onResize);
      teardown.push(() => {
        vv.removeEventListener?.("resize", onResize);
        vv.removeEventListener?.("scroll", onResize);
      });
    }
  } catch {
    /* no DOM events available (tests, exotic frames) */
  }
  applyAll();
  void refresh();
  return {
    unmount: () => {
      for (const fn of teardown) fn();
      unmount();
    },
    error: (msg) => {
      const m = String(msg || "translate failed");
      // red background + message in title; the globe stays put
      btn.classList.add("err");
      btn.title = m;
      const tid = setTimeout(() => {
        btn.classList.remove("err");
        btn.title = t("translateHint");
        sync();
      }, 4000);
      if (tid && typeof tid.unref === "function") tid.unref();
    },
    refresh: () => void refresh(),
    openComposeBeside,
  };
}
