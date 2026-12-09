// @ts-check
// Options page harness: a mini-DOM good enough to execute the real options.js
// end-to-end (settings load, i18n apply, tab switching, language switch) and
// catch the class of breakage where a markup rewrite silently kills the script
// (tabs stop switching, controls stay empty). Run: node scripts/smoke-options.mjs
import { readFileSync } from "node:fs";
const sent = [];
const saved = {};
function makeEl(tag, attrs = {}) {
  const listeners = {};
  const el = {
    tagName: String(tag).toUpperCase(),
    children: [],
    className: attrs.class ?? "",
    dataset: {},
    style: {},
    textContent: "",
    title: "",
    value: attrs.value ?? "",
    href: attrs.href ?? "",
    checked: attrs.checked ?? false,
    disabled: false,
    type: attrs.type ?? "",
    name: attrs.name ?? "",
    id: attrs.id ?? "",
    classList: {
      add: (c) => { const s = new Set(el.className.split(" ").filter(Boolean)); s.add(c); el.className = [...s].join(" "); },
      remove: (c) => { el.className = el.className.split(" ").filter((x) => x && x !== c).join(" "); },
      toggle: (c, f) => { const has = el.className.split(" ").includes(c); const want = f ?? !has; if (want) el.classList.add(c); else el.classList.remove(c); },
      contains: (c) => el.className.split(" ").includes(c),
    },
    appendChild(c) { el.children.push(c); return c; },
    addEventListener: (ev, fn) => { (listeners[ev] ??= []).push(fn); },
    fire: (ev, arg) => { for (const fn of listeners[ev] ?? []) fn(arg); },
    click: () => el.fire("click"),
    querySelector: (sel) => el.querySelectorAll(sel)[0] ?? null,
    querySelectorAll: (sel) => {
      const out = [];
      const match = (n) => {
        if (sel.startsWith(".")) return n.className.split(" ").includes(sel.slice(1));
        if (sel.startsWith("#")) return n.id === sel.slice(1);
        const am = sel.match(/^\[data-([\w-]+)\]$/);
        if (am) return n.dataset[am[1].replace(/-(.)/g, (_m, c) => c.toUpperCase())] !== undefined;
        return n.tagName === sel.toUpperCase();
      };
      const walk = (n) => { for (const c of n.children) { if (match(c)) out.push(c); walk(c); } };
      walk(el);
      return out;
    },
    setAttribute: () => {},
    remove: () => {},
  };
  for (const [k, v] of Object.entries(attrs)) if (k.startsWith("data-")) el.dataset[k.slice(5)] = v;
  return el;
}
// Parse the real markup: ids, classes, data-i18n keys, input names/values.
const html = readFileSync(new URL("../platforms/shared/options.html", import.meta.url), "utf8");
const byId = new Map();
const inputs = [];
for (const m of html.matchAll(/<(button|select|input|div|span|pre|h1|h3|p|section|aside|main|label|a|code)([^>]*)>/g)) {
  const attrs = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  const el = makeEl(m[1], { id: attrs.id ?? "", class: attrs.class ?? "", value: attrs.value ?? "", type: attrs.type ?? "", name: attrs.name ?? "" });
  if (attrs["data-tab"]) el.dataset.tab = attrs["data-tab"];
  if (attrs["data-i18n"]) el.dataset.i18n = attrs["data-i18n"];
  if (attrs.name) inputs.push(el);
  if (el.id) byId.set(el.id, el);
}
// tab buttons + panes need classList toggling; sections carry ids pane-*.
const tabBtns = [...html.matchAll(/class="tab-btn[^"]*" data-tab="([^"]+)"/g)].map((m) => {
  const el = makeEl("button", { class: "tab-btn" });
  el.dataset.tab = m[1];
  return el;
});
const panes = ["lang", "engine", "byok", "byok2", "probe", "status"].map((n) => {
  const el = makeEl("section", { class: "pane", id: `pane-${n}` });
  byId.set(`pane-${n}`, el);
  return el;
});
const i18nEls = [...html.matchAll(/<(\w+)[^>]*data-i18n="([^"]+)"[^>]*>/g)].map((m) => {
  const el = makeEl(m[1]);
  el.dataset.i18n = m[2];
  return el;
});
// @ts-ignore
globalThis.document = {
  getElementById: (id) => byId.get(id) ?? null,
  createElement: (tag) => makeEl(tag),
  querySelectorAll: (sel) => {
    if (sel === ".tab-btn") return tabBtns;
    if (sel === ".pane") return panes;
    if (sel === "input,select") return [...byId.values()].filter((e) => ["INPUT", "SELECT"].includes(e.tagName));
    if (sel === ".chan") return [];
    if (sel.startsWith("[data-")) {
      const am = sel.match(/^\[data-([\w-]+)\]$/);
      const key = am ? am[1].replace(/-(.)/g, (_m, c) => c.toUpperCase()) : "";
      return i18nEls.filter((e) => e.dataset[key] !== undefined);
    }
    if (/^#\w+\s+\w+$/.test(sel)) {
      const [id, tag] = sel.slice(1).split(/\s+/);
      const host = byId.get(id);
      return host ? host.querySelectorAll(tag) : [];
    }
    if (sel.startsWith("input[name=")) {
      const name = sel.match(/name=(\w+)/)[1];
      const val = sel.match(/value=(\w+)/)?.[1];
      return inputs.filter((e) => e.name === name && (!val || e.value === val));
    }
    return [];
  },
  querySelector: (sel) => globalThis.document.querySelectorAll(sel)[0] ?? null,
};
// @ts-ignore
globalThis.window = { addEventListener: () => {} };
// @ts-ignore
globalThis.location = { hash: "" };
// @ts-ignore
globalThis.history = { replaceState: (_a, _b, h) => { globalThis.location.hash = String(h).replace(/^#/, ""); } };
// @ts-ignore
globalThis.chrome = {
  i18n: { getUILanguage: () => "zh-CN" },
  storage: { local: { get: (k, cb) => { const r = {}; if (typeof cb === "function") cb(r); return Promise.resolve(r); }, set: (o, cb) => { Object.assign(saved, o); if (typeof cb === "function") cb(); return Promise.resolve(); } }, onChanged: { addListener: () => {} } },
  runtime: { getManifest: () => ({ version: "0.1.0" }), openOptionsPage: () => {} },
};
// @ts-ignore
globalThis.fetch = async () => { throw new Error("no build.json in test"); };
// @ts-ignore
globalThis.performance = { now: () => 0 };
let failures = 0;
/** @param {boolean} cond @param {string} name */
function ok(cond, name) {
  console.log(cond ? `ok ${name}` : `FAIL ${name}`);
  if (!cond) failures++;
}
await import("../platforms/shared/options.js");
await new Promise((r) => setTimeout(r, 30));
ok(tabBtns.some((b) => b.classList.contains("on")), "a tab is active after boot");
ok(panes.find((p) => p.id === "pane-lang")?.classList.contains("on"), "lang pane visible by default");
// i18n actually ran: keys resolved, selects filled from shared lists.
ok(i18nEls.filter((e) => e.textContent).length > 30, `markup labels filled (${i18nEls.filter((e) => e.textContent).length})`);
const uiSel = byId.get("uiLangSide") ?? byId.get("uiLang");
ok(!!byId.get("uiLangSide"), "sidebar owns the dedicated language switch");
ok(!!uiSel && uiSel.children.length >= 8, `language switch lists all UI languages (${uiSel?.children.length ?? 0})`);
// clicking another tab switches the visible pane
tabBtns.find((b) => b.dataset.tab === "engine")?.click();
ok(panes.find((p) => p.id === "pane-engine")?.classList.contains("on"), "engine tab switches pane");
ok(!panes.find((p) => p.id === "pane-lang")?.classList.contains("on"), "lang pane hides on switch");
tabBtns.find((b) => b.dataset.tab === "lang")?.click();
ok(panes.find((p) => p.id === "pane-lang")?.classList.contains("on"), "switching back works");
// pricing link follows the UI language (zh → zh-Hans, everything else → en)
const agnes = byId.get("agnesLink");
ok(!!agnes, "agnes note link exists");
ok(String(agnes.href).includes("/zh-Hans/docs/pricing"), `zh UI reads zh-Hans pricing (${agnes.href})`);
// Input targets: a multi-select group, separate from the page target.
ok(!!byId.get("inputTargets"), "input-target picker exists");
ok(!!byId.get("target"), "page target picker exists separately");
const boxes = () => byId.get("inputTargets").children;
ok(boxes().length === 7, `one checkbox per supported language (${boxes().length})`);
const cbOf = (code) => boxes().map((l) => l.children[0]).find((c) => c.value === code);
ok(!!cbOf("en") && !!cbOf("ja"), "checkboxes carry language codes");
// toggling one saves the list, independent of the page target
cbOf("ja").checked = true;
cbOf("ja").fire("change");
await new Promise((r) => setTimeout(r, 30));
ok(JSON.stringify(saved.inputTargets) === '["en","ja"]', `input targets persist (${JSON.stringify(saved.inputTargets)})`);
ok(saved.target === "zh-CN", "page target untouched by the input picker");
// switching UI language relabels and persists
if (uiSel) {
  uiSel.value = "de";
  uiSel.fire("change");
  await new Promise((r) => setTimeout(r, 30));
  ok(saved.uiLang === "de", "language choice persisted");
  ok(String(agnes.href).includes("/en/docs/pricing"), `de UI reads en pricing (${agnes.href})`);
  ok(tabBtns.length === 6, "tab buttons intact after relabel");
}
process.exit(failures ? 1 : 0);
