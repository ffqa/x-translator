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
（进行中）
