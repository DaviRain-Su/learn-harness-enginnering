# S15 · Grok Build 源码书（zhanghandong）

- **链接**：https://zhanghandong.github.io/grok-build/（开篇 https://zhanghandong.github.io/grok-build/ch01-era-and-what.html）
- **对象**：xAI **Grok Build**（Rust，多 crate 终端 coding agent）
- **参照系**：openai/codex、sst/opencode
- **类型**：生产级 coding agent 设计空间剖析（file:line 纪律）
- **层**：L2 运行时 + 工具/沙箱/TUI
- **摘要日期**：2026-07-25

## 一句话

主线是「一个 agent 的一生」：键入 prompt → 采样 → 工具执行 → 渲染 → 持久化；每章对照「同一问题，codex 怎么做」。

## 品类骨架（与本仓公式对齐）

Coding agent 品类共享：

- 终端原生  
- **agentic loop**（思考→工具→观察→再思考）  
- 工具面、上下文压缩、沙箱、扩展（MCP/hooks）  

本书把这套骨架落到 **真实 Rust 仓库**，是 Book1（Claude Code 原则）的「另一具尸体解剖」。

## 六部地图

1. 全景（时代 + 工程哲学）  
2. 代理运行时（Actor 会话、loop、压缩、持久化、leader-follower）  
3. 工具系统（抽象、编辑、checkpoint/worktree、沙箱）  
4. TUI（事件循环、增量渲染、流式 Markdown）  
5. 扩展与治理（MCP/Hooks、记忆）  
6. Rust 工程纪律  

**锚点章**：第 3 章 Actor 会话引擎——时间紧只读一章就读它。

## 事实纪律（可学）

- 架构陈述带 `file:line`  
- **以实现为准，注释仅为线索**（注释会骗人）  
- 版本快照标明 SOURCE_REV  

## 路径（书内）

- A 内核：1–2 → 3–8  
- B 工具与安全：8–12、18  
- C TUI：13–16  
- D 扩展：8、17–18  

## 与 S14 / S16

| | S14 pi-book | S15 本书 | S16 wiki |
| --- | --- | --- | --- |
| 语气 | 设计决策 / 取舍 | 对照式源码解剖 | 大白话 Wiki + 图 |
| 栈 | TypeScript 运行时 | Rust 产品 | 同 Grok Build |
| 何时读 | 想抽象「runtime 该长什么样」 | 想看生产级全栈选择 | 想快速建立画面感 |

## 对我仓库的动作

- [x] 收为 S15  
- [ ] L2 深挖时：先 Wiki(S16) 总览 → 本书锚点第 3 章 → 按角色选路径  
