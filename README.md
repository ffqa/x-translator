# XLT Translator — 一核三壳

仿沉浸式翻译的双语对照翻译插件。核心无浏览器 API，三端壳只剩 manifest + 构建产物。

## 布局

- `packages/core/src/` — 唯一真相：`walker.js`（段落采集）、`renderer.js`（译文双语渲染）、
  `engines.js`（free gtx + BYOK OpenAI 兼容，失败自动降级）、`ext.js`（`chrome.*`/`browser.*` 垫片+后台转发）
## 平台差异（只剩 manifest 两三行）

| 点 | chromium（Arc） | firefox（Zen） | safari |
|---|---|---|---|
| `background` | `service_worker` | `scripts`（常驻，可长连接） | `service_worker`（不保活） |
| 快捷键 | `suggested_key` 有效 | 有效 | 声明即忽略去系统设置手配 |
| 加载方式 | **选目录** `dist/chromium` | **选文件**（xpi 或点进目录选 manifest） | 转 Xcode 工程后运行 |

侧栏声明（`side_panel`/`sidebar_action`）已删：没有任何代码用它们，留着只会干扰工具栏点击。
配置页是独立 tab（`options.html`），popup 只留范围+语言+按钮，不再承载输入框。

## 本地加载

```sh
node scripts/build.mjs          # 全量构建到 dist/
node scripts/build.mjs firefox  # 单平台
node scripts/zip.mjs firefox    # 出 release/xlt-firefox.xpi
```

- **Arc/Chrome**：`chrome://extensions` → 开发者模式 → 加载已解压的扩展程序 → 选 `dist/chromium`
- **Zen/Firefox**：`about:debugging#/runtime/this-firefox` → 载入临时附加组件 →
  选 `release/xlt-firefox.xpi`（或钻进 `dist/firefox` 选 `manifest.json`）。
  Firefox 没有"加载已解压目录"这一入口，目录选不了，这是浏览器本身限制，不是构建问题。
  临时附加组件在重启后消失，需重新载入；长期使用可走 `about:config` 关签名校验或自签。
- **Safari**：`xcrun safari-web-extension-converter dist/safari --project-location ./safari-app`，
  用 Xcode 打开签名运行

构建会先清空 `dist/<平台>`，并校验 manifest 引用的每个文件都存在，缺文件直接 FAIL。

## 改代码只改一处

改 `packages/core` 或 `platforms/shared` 后重新 `node scripts/build.mjs`，
三端 dist 同步更新，Arc 照常用。平台特有 hack 必须进对应 `platforms/<端>/`，
并在上方表格补一行，不准漏进 core。

## 下一步（按序）

1. ~~engines 接真实接口~~ 已接：免费优先 → BYOK 降级，options 里可切“我的模型优先”
2. ~~walker 加 MutationObserver~~ 已上：整页翻译开着时增量翻译 SPA 路由/无限滚动新内容
   （去抖 600ms、每轮上限 40 段）；同时覆盖 `<div>` 型正文（X/新 Reddit 无 `<p>`），
   done 标记带源文签名，虚拟列表复用节点换文本后会重译
3. ~~popup 加目标语言 + 开关~~ 已上；BYOK 配置与连通性实测在 options tab（popup 里输配置不可靠）
4. 换正式图标（当前 `platforms/shared/icons/128.png` 为占位）

## 取证：到底跑没跑你的模型

- 每次翻译（划词/输入框/整页）气泡或页面都会带一个通道小标签（免费·Google / 免费·MyMemory / BYOK主 / BYOK备）
- popup 显示上次整页翻译的引擎/段数/耗时
- options 页“连通性实测”直接打两条链路，BYOK 显示 raw 回包前 300 字和解析结果：
  网关返回的不是 OpenAI 形状一眼就能看见
- 整页失败不再静默：FAB 变红 `!`，hover 显示具体错误（超时/429/网关拒绝）

## 翻译链路

四种入口，一个链路：`requestTranslate(texts, target?, src?)` → 发消息给 background →
`translateTexts()` 按优先级逐个试引擎，第一个成功返回，全挂则合并报错。
网络只允许在 background 里发（content script 受页面 CSP 限制）。
免费请求全部单条 POST、串行发出；同页重复段落在 background 内去重只译一次；
命中缓存（500 条 LRU，key=语言+优先级+原文）直接返回不走网络。

| 引擎 | 用户看到的通道名 | 说明 |
|---|---|---|
| `google` | 免费·Google | 单条 POST实测 200；但当前网络下会被 302 跳 sorry 页（见下） |
| `mymemory` | 免费·MyMemory | keyless GET 实测 200；**不支持 auto 源语言**，只在页面带 `<html lang>` 时启用；配额/429 自动让路 |
| `byok` | BYOK主 | 默认本地网关 `http://127.0.0.1:3425` + `group/eco`，key 随便填 |
| `byok2` | BYOK备 | options 里启用，主 HTTP 失败自动切；回执引擎名区分 |

通道名到处可见：划词气泡/输入框卡片顶部小标签、整页完成 toast、popup 与 options 的“上次翻译”。
options 连通性实测逐个打免费两通道（Google 单条MyMemory 用 en 源试连通）+ BYOK 主 raw 回包。

**关于 429**：整页是逐段请求没错，省资源的手段是去重+缓存+失败即切——但 Google 当前对我们这个
出口就是 302 sorry（连单条 POST 也拦，不是配额是 IP 级），所以加了**冷却**：429/sorry/配额的引擎
当场休息（普通 5 分钟，配额 1 小时），期间链路直接跳过不再 hammer。冷却只活在 background 内存里，
重启/重载扩展即清零；options 实测直调引擎不受冷却影响，方便你看裸状态。
入口与展示（双语对照，译文插在**原文段落正下方**，不是单独面板）。
**结构安全**：译文块追加为原段落容器的**最后一个子元素**，绝不插入兄弟节点——
Reddit 卡片 / grid / 表格这类布局里，兄弟插入会变成新的布局项打乱阅读顺序；
只有 a/button 这类交互内联元素才用兄弟插入（块级子元素会并进链接）。

- 划词：选中 ≥2 字 → 选中**下方**出面板（不盖原文），顶部语言页签**全量 7 种**
  （与设置页/输入框/悬浮球菜单共用同一份 `LANGS`，默认中文，点 JP 即切日文），
  面板宽度默认 320，选区更宽时**与选区同宽对齐**；高度随内容走（只有超出视口
  才出现滚动条）；多段选区**逐段发送、逐段渲染，保留原分段**；
  同文本同语言只请求一次；**弹出层内**（menu/dialog/tooltip/popover，如 X 的菜单）
  chip 与结果面板**挂进弹层 DOM 内部**（挂在 `<html>` 下会被当成 outside click
  关掉弹层）：两步流程不变，面板保留自己的深色卡片底（宽度/高度按弹层尺寸收敛），
  点击面板不算离开弹层；弹层关闭时我们的 UI 随 DOM 一起消失
- 输入框：聚焦**任何可写文本字段** → 字段框外侧出 `译` 钮（chip 在字段外、
  shadow host 内，不监听字段本身的事件）：多行 `<textarea>`、富文本编辑器
  （Quill/ProseMirror/TinyMCE-inline/Gmail 这类页内 `contenteditable`，
  TinyMCE-classic 的 iframe 靠 `all_frames` 同样覆盖），单行
  text/search/url/tel/email `<input>` 也覆盖；带 autocomplete（浏览器管下拉）、
  密码、数字、只读字段仍排除——实测在那些字段旁放按钮会跟浏览器自动补全打架；
  结果卡自带**目标语言下拉**（单次选择不污染全局默认），
  按钮分 [替换] [追加（保留原文）] [复制] [关闭] —— 默认不再清原文
- 整页：小悬浮球（可拖拽，松手即吸附左/右边缘，贴边侧变直边+白圈融进边框；
  hover 只出四个小圆钮：◎翻译设置 / ☰悬浮球设置 / ✎写作翻译 / ×，与球同列贴边，
  点圆钮才展开 232px 窄面板；光标常驻手形；球在上半屏时 rail/面板翻到下方展开）/ popup / 快捷键，
  范围 `内容区` 或 `全屏`；翻译设置里切目标语言+范围，悬浮球设置里切深浅色/缩小/隐藏/划词开关；
  开始/完成/失败都有页面 toast，失败同时记入 options 页“上次整页翻译”（含完整错误串）。
  “已是目标语言”按**内容取样**判断（取前 24 个文本块判主导文字系统），不信任
  `<html lang>` 声明——x.com 声明 zh-CN 但正文多为英文，照样翻
- 写作浮层（✎）：独立悬浮面板，输入/粘贴后**停顿 800ms 自动翻译**；按段落
  切分逐段送引擎、逐段渲染（段落对应原文换行）；**增量**——只送新增/改动过的段，
  已译段落直接复用（后台缓存兜底）；[复制译文] 一键复制全部；× 关闭即清空。
  面板高随内容，超出视口才出滚动条；随全局目标语言走，切换语言自动重译

批量防呆：整页 batch 要求网关回**严格 JSON 数组**（长度对齐），模型一旦开始写
markdown 闲聊直接判失败走降级，不会把 md 灌进页面；划词/输入框单条仍可用宽松解析。

## 版本与构建号

- `manifest.version` 每次提交**自动** patch +1（`scripts/bump.mjs` 由
  `.githooks/pre-commit` 调用）：patch 0–99，到 100 进位 `0.3.0`（当前 0.2.x）。
  新克隆需启用一次钩子：`git config core.hooksPath .githooks`。
- 每次构建生成 `build.json`：`{version, build, builtAt}`。`build` 有 git 时取短 hash
  （脏工作区带 `+dirty`），无 git 时取全部源码的内容哈希（同源码重复构建立即同 id，
  改一行就变）。options 页顶部直接显示 `v0.2.x · build h… · 时间`。
- 判断"手里是不是新包"看 build id，版本号每提交必变。
