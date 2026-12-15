# Store Listing — 中英文案

各商店直接复制对应段落。名称、简介、详细描述、权限说明、隐私声明都在这里。

---

## 名称 / Name

- 中文：XLT Translator — 双语对照翻译
- English: XLT Translator — Bilingual Translation

## 简介简介 / Short description（≤132 字符）

- 中文：仿沉浸式翻译：划词、输入框、整页双语对照翻译。免费引擎 + 自有模型，缓存去重，通道全透明。
- English: Bilingual inline translation like Immersive Translate: selection, input box, and full-page modes. Free engines + your own model, fully transparent.

## 详细描述 / Detailed description

### 中文

仿沉浸式翻译的双语对照翻译插件：译文直接插在原文段落正下方，不另开面板。

**三种入口，一条链路**
- **划词**：选中文字后下方出结果面板，顶部 7 种语言页签，点一下即切换目标语言
- **输入框**：聚焦 `<textarea>`、富文本编辑器出「译」按钮，结果卡支持替换 / 追加（保留原文）/ 复制
- **整页**：可拖拽悬浮球（贴边吸附），范围可选内容区或全屏，开始 / 完成 / 失败均有页面提示；快捷键 Alt+T 一键翻译/还原

**翻译引擎**
- 免费优先：Google、MyMemory（keyless，无需注册）
- 自有模型（BYOK）：任意 OpenAI 兼容接口，可配置主 / 备双通道，失败自动降级
- 每条译文都带通道小标签（免费·Google / BYOK主 / BYOK备），用的什么模型一目了然
- 设置页「连通性实测」直接打两条链路，回包形状不对一眼可见

**省资源**
- 整页逐段请求前先去重：同页重复段落只译一次
- 500 条 LRU 缓存：翻过的段落、来回切页签都不再走网络
- 引擎 429 / 配额自动冷却（5 分钟 / 1 小时），期间链路自动让路，不会反复撞墙
- 整页翻译要求引擎返回严格 JSON 数组，模型输出闲聊文本直接判失败降级，不会把脏内容灌进页面

**隐私**
- 全部代码本地运行，无遥测、无账号体系
- 只把选中的文本发送给你选定的翻译引擎
- 设置与缓存在本机存储；BYOK 的密钥只存在本地，仅用于调用你填的接口

### English

Bilingual translation inspired by Immersive Translate: the translation is rendered right below each original paragraph — no separate panel.

**Three entries, one pipeline**
- **Selection**: select text to get a panel below it, with 7 target-language tabs you can switch in one click
- **Input box**: focus a textarea or rich-text editor to get a Translate button; the result card supports Replace / Append (keep original) / Copy
- **Full page**: a draggable floating ball that snaps to the edges; scope can be content area or full screen, with page toasts for start / finish / failure; hotkey Alt+T to translate or restore

**Engines**
- Free first: Google and MyMemory (keyless, no sign-up)
- Bring your own model (BYOK): any OpenAI-compatible endpoint, primary + backup channels with automatic fallback
- Every translation carries a channel tag (Free·Google / BYOK primary / BYOK backup) — you always know which model produced it
- The options page has a live connectivity test that calls each channel and shows the raw response, so a non-conforming gateway is visible at a glance

**Resource friendly**
- Duplicated paragraphs on a page are deduplicated and translated only once
- 500-entry LRU cache: already-translated paragraphs and tab switches never hit the network again
- Engines hitting 429 / quota cool down automatically (5 min / 1 hour) so the pipeline moves on instead of hammering
- Full-page mode requires a strict JSON array response; chatty model output is rejected and falls back — never injected into the page

**Privacy**
- All code runs locally. No telemetry, no accounts.
- Only the text you select or the page paragraphs you choose are sent to the translation engine you picked.
- Settings and cache stay on-device; your BYOK key is stored locally and used only against the endpoint you configured.

## 权限说明 / Permission justification

- `host_permissions: http/https`（`<all_urls>`）：content script 需要在所有网页注入双语译文；网络请求只在 background 发出，仅指向用户选择的翻译引擎。
  EN: Content scripts need to inject bilingual rendering on arbitrary pages. Network requests only originate from the background worker and go only to the user-selected translation engines.
- `storage`：本地保存设置（目标语言、引擎配置、BYOK 密钥）与翻译缓存。
  EN: Stores settings (target language, engine config, BYOK key) and the translation cache locally.
- `tabs`/`activeTab` 类如被商店点名：用于获取当前页面语言与触发整页翻译。EN: reads the active tab to trigger full-page translation.

## 隐私政策 / Privacy policy（可贴进商店的「隐私」栏）

中文：本扩展不收集、不上传任何个人数据。它不在本地存储之外的任何位置传输内容；唯一的网络出站请求是把你主动选择的文本发送到你配置的翻译引擎（免费公共引擎或你自己的 OpenAI 兼容接口）。这些引擎自身的数据处理方式由其各自的隐私政策决定。卸载扩展即可删除全部本地数据。

English: This extension does not collect or transmit any personal data. The only outbound network requests send the text you explicitly choose to translate to the engines you configure (public free engines or your own OpenAI-compatible endpoint). How those engines handle data is governed by their own privacy policies. Uninstalling removes all locally stored data.

## 商店素材 / Assets 清单

- 图标：`platforms/shared/icons/`（由 `scripts/icons.mjs` 生成，改矢量定义重跑即可）
- 截图（每家店 1–5 张，1280×800 或 640×400）：①整页双语对照效果 ②划词面板+语言页签 ③输入框结果卡 ④设置页连通性实测 ⑤悬浮球/设置面板
- Chrome/Edge 需 440×280 宣传图一张（可用整页截图裁切）

## 各店提交参数

| 项 | Chrome Web Store | Edge Add-ons | Firefox AMO | Safari |
|---|---|---|---|---|
| 产物 | `release/xlt-chromium.zip`（`node scripts/zip.mjs chromium`） | 同 Chrome，同一 zip | `release/xlt-firefox.xpi` | `release/xlt-safari.zip` → converter 出 Xcode 工程后签名 |
| 发布前改 | — | — | ~~gecko.id~~ 已设 `xlt-translator@neatcn.com`（AMO 首次提交后不可改） | App 图标走 Xcode Asset |
| 账号 | $5 一次性 | 免费 Microsoft Partner Center | 免费 | $99/年 Apple Developer |
| 审核重点 | `<all_urls>` 说明 + 无远程代码声明 | 宽松 | add-on 描述一致性 | 隐私详情 + 截图 |

建议顺序：Edge → Firefox AMO（签名版）→ Chrome → Safari。
