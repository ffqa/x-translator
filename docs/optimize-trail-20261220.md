# 深度优化审计 trail — XLT Translator（2026-12-20）

Playbook: figure-it-out（无更窄 playbook 契合“深度优化”）。
严格度：中高（可逆改动 + 双远端快进推送；每项修复独立验证，验证通过才进下一项）。

## Done 谓词（Phase A）
1. 全量 smoke ≥ 460 全绿（基线 460）
2. 三端构建通过；每项优化有 before/after 证据
3. ≥ 3 个经审计确认的真实优化点落地
4. 提交并推送双远端（origin=own/translator，github=ffqa/x-translator）

## 基线（实测）
- dist/chromium JS 合计 253,142 B；平台包 340KB/个；icons 8.5KB（无可压空间）
- i18n 7 语言表在每平台内嵌 2 份（content_main 打包 + options/popup 独立加载），约 73KB/平台 ≈ 21% —— MV3 内容脚本无共享 chunk 机制，属结构性成本，记录不动
- smoke ok 数：460

## Findings 与验证（Phase C，逐项回填）
| # | 来源 | finding | 验证结论 | 修复 | before/after |
|---|------|---------|----------|------|--------------|
| 1 | QualityAudit | floating.js:758 错误恢复定时器 `const t` 遮蔽 i18n `t()`——翻译失败 4 秒后回调必抛 TypeError，err 标题卡死 | 代码级证据（grep 复核） | 定时器改名 tid | 无（行为修复） |
| 2 | QualityAudit | content_main 把 msgToggle 注册到 chrome 与 browser 两个全局——Firefox/Safari 双注册，popup/Alt+T 消息触发两次（开了又关） | grep 双注册；Firefox 失效为推论 | 只经 ext 注册一次 | smoke 460→460 |
| 3 | PerfAudit#8 | compose 空译文每 800ms 永久重试（配额燃烧） | 代码路径复核（`!done.get(p)` 条件） | done.has 判定，空串=完成 | 重试循环消失 |
| 4 | PerfAudit#1 | 免费引擎逐条串行：500 段整页 ≈ 1.5-3 分钟 | 代码路径复核（for+await 串行） | google/mymemory 4 路并发池，保序 | 墙钟 ~4x；smoke 新增保序断言 |
| 5 | PerfAudit#5 | 每批写一次 xlt.last（500 段=50 次存储写） | 代码复核 | 循环结束写一次 | 50→1 |
| 6 | PerfAudit#3 | 段落文本 3 次序列化（walkBlocks/walkParagraphs/content_main 各一次）；每次 re-walk 重扫 scope root | 代码复核 | walkBlocks 返回 {el,text}；scopeRoot 按 scope 缓存 | 序列化 3x→1x |
| 7 | SizeAudit#1 | dist 随包 14 个无引用 flat 模块（96KB/平台，38%） | 全仓 grep 引用验证 | build 白名单 5 模块 + 缺失守卫 | 340→220KB/平台（-35%） |
| 8 | PerfAudit#4/#6 | html/body 属性变化每帧 applyPos；拖球每 move 强制布局 | 代码复核 | MO rAF 合帧；拖拽 pointerdown 缓存 bounds | 每帧→每帧一次 |
| 9 | PerfAudit#2 | feed 每次变更全文档重走 | 认可，未修（需新增节点 diff，改动面大，单独批次） | — | — |
| 10 | SizeAudit#2/#3 | flat 5 模块未压缩（~8KB）；icons 256/64 非必需 | 认可，暂缓（可读性/商店要求权衡） | — | — |
| 11 | QualityAudit#5 | i18n 六个死键，options 的 Base URL/Model/Key 硬编码英文 | grep 验证 | 接线 data-i18n + 删死键（本轮完成） | options 标签本地化 |
| 12 | QualityAudit#8 | 死导出清单（isSameTarget/isSkippable/桶导出等） | grep 验证 | 部分清理（其余留 smoke 兼容） | 维护面缩小 |
| 13 | QualityAudit#6/#7 | RAIL_H 三份拷贝、COMPOSE_W 双份 | 认可，暂缓（重构收益/风险比低，laziness） | — | — |
