# S16 · grok-build-wiki（linearuncle）

- **链接**：https://linearuncle.github.io/grok-build-wiki/#/
- **仓库说明**：https://github.com/linearuncle/grok-build-wiki（若公开）
- **对象**：xAI Grok Build 的 **中文深度解读 Wiki**（非源码本体）
- **体量**：约 37 页 + 大量架构图（Mermaid）
- **层**：L2 入门向字典（与 S15 同源，更易扫）
- **摘要日期**：2026-07-25
- **注意**：Wiki 为 AI 生成解读，关键结论建议对照源码 / S15

## 一句话

把 Grok Build「从里到外」用大白话拆开：使用者 / 贡献者 / 研究者三条读者路径。

## 内容分区（跟进用）

| 区 | 主题 |
| --- | --- |
| 总览 | 是什么、5 分钟上手、仓库导览 |
| 核心架构 | 三层协作、一轮对话旅程、会话生命周期、上下文 |
| TUI | 渲染、滚动、斜杠命令、Mermaid、语音… |
| Agent 运行时 | Run loop、Goal 拆分、compaction、采样重试 |
| 工具 | Tool trait、终端权限、工作区、LSP、溯源 |
| 扩展 | MCP、插件/hooks、ACP |
| 横切 | 配置、遥测、沙箱、记忆、多实例 |
| 构建发布 / 参考 | 更新、测试、命令索引、术语 |

## 三层协作（与本仓用语对照）

```text
TUI 交互层     ≈ 产品壳 / 呈现
Agent 运行时   ≈ Inner harness（loop、compact、goal）
工具执行层     ≈ 工具面 + 沙箱 + 权限（Sensors 的执行侧）
```

Outer harness（AGENTS.md、团队 lint、DoD）仍在仓库侧，Wiki 较少覆盖——继续靠本仓课程 M1–M3。

## 建议用法

1. 本仓交互课读到 **L12（两种 Loop）** 后  
2. 打开本 Wiki 第 4–5、15–17 页建立画面  
3. 需要 file:line 与 codex 对照 → 转 S15  
4. 关心「无状态 loop / 不做 sub-agent」哲学 → 转 S14  

## 对我仓库的动作

- [x] 收为 S16（Grok 轨道的易读入口）  
- [ ] 资料库搜索「Grok / loop / compact」时优先推荐本页  
