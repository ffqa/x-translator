// @ts-check
// Popup logic (external file: extension CSP forbids inline scripts, so this
// MUST NOT be inlined into popup.html). Imports resolve to flat dist siblings.
import { ext, storageGet } from "../../packages/core/src/ext.js";
import { loadSettings, saveSettings } from "../../packages/core/src/settings.js";
import { engineLabel } from "../../packages/core/src/engines.js";
import { applyI18n, setUiLang, t } from "../../packages/core/src/i18n.js";
import { LANGS } from "../../packages/core/src/langs.js";
const $ = (/** @type {string} */ id) => document.getElementById(id);
const status = (/** @type {string} */ msg) => {
  $("status").textContent = msg;
};
const s = await loadSettings().catch(() => null);
setUiLang(s?.uiLang ?? "auto");
applyI18n(document);
// Target languages come from the shared list: one source for tabs, popup, options.
for (const [code, label] of LANGS) {
  const o = document.createElement("option");
  o.value = code;
  o.textContent = label;
  $("target").appendChild(o);
}
if (s) {
  const radio = document.querySelector(`input[name=scope][value=${s.scope}]`);
  if (radio) radio.checked = true;
  $("target").value = s.target;
  $("showfab").checked = !(s.fab?.hidden ?? false);
  $("last").title = t("lastRun");
}
$("showfab").addEventListener("change", async () => {
  const cur = await loadSettings();
  await saveSettings({ fab: { ...(cur.fab ?? {}), hidden: !$("showfab").checked } });
  status("✓");
});
document.querySelectorAll("input[name=scope]").forEach((r) =>
  r.addEventListener("change", async () => {
    await saveSettings({ scope: document.querySelector("input[name=scope]:checked").value });
    status("✓");
  }),
);
$("target").addEventListener("change", async () => {
  await saveSettings({ target: $("target").value });
  status("✓");
});
$("adv").onclick = () => {
  ext?.runtime?.openOptionsPage?.();
  window.close();
};
storageGet(["xlt.last"])
  .then((v) => {
    const l = v?.["xlt.last"];
    if (!l) return;
    $("last").textContent = l.error
      ? `✗ ${String(l.error).slice(0, 60)}`
      : `✓ ${engineLabel(l.engine)} · ${l.n} · ${Math.round(l.ms / 1000)}s`;
  })
  .catch(() => {});
$("go").onclick = async () => {
  try {
    const cur = await loadSettings();
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    if (tab?.id != null) await ext.tabs.sendMessage(tab.id, { type: "xlt:toggle", scope: cur.scope });
    window.close();
  } catch {
    status("✗");
  }
};
$("compose").onclick = async () => {
  try {
    const [tab] = await ext.tabs.query({ active: true, currentWindow: true });
    if (tab?.id != null) await ext.tabs.sendMessage(tab.id, { type: "xlt:compose" });
    window.close();
  } catch {
    status("✗");
  }
};
