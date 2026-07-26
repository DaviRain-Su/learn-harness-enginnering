# 概念地图与术语

> 最后更新：2026-07-25  
> 主路径：Code Agent · 扩展：通用 Agent / 自我改进 Harness

## 一句话

**模型提供智能；Harness 提供约束、记忆、工具、反馈与可观测性，使 Agent 在真实工程环境里可靠做事。**

```text
Agent = Model + Harness
```

## 三层学习地图

```text
┌─────────────────────────────────────────────────────────────┐
│  L3  自我改进前沿（研究）                                      │
│      优化对象：提示词 → 上下文 → 工作流 → harness 代码 → 优化器   │
│      代表：ACE / MCE / Meta-Harness / STOP / Self-Harness     │
│      资料：Lilian Weng RSI 文                                 │
├─────────────────────────────────────────────────────────────┤
│  L2  运行时解剖（产品样本）                                     │
│      Prompt 控制面 · Query Loop · 权限 · Compact · 恢复 ·     │
│      多代理验证 · 团队制度                                      │
│      资料：Harness Books · Claude Code                        │
├─────────────────────────────────────────────────────────────┤
│  L1  工程落地（实践）                                          │
│      五层防御 · AGENTS.md · feature list · DoD · 诊断循环      │
│      资料：WalkingLabs 课程                                   │
└─────────────────────────────────────────────────────────────┘
```

建议顺序：**L1 → L2 → L3**。先能修失败，再懂运行时，再看自我进化。

## 核心结构（设计模式）

来自实践课 + Weng 综述，合并后的「几乎总要有」的组件：

| 组件 | Code Agent 表现 | 更广 Agent 系统 |
| --- | --- | --- |
| **工作流 / Loop** | plan → edit → test → 再迭代 | 目标导向循环；loop engineering |
| **持久记忆** | 仓库文件、进度 JSON、会话产物 | 文件系统 / 外部 store，而非塞满上下文 |
| **工具面** | 读写、shell、git、LSP、MCP | 领域工具 + 权限边界 |
| **子 Agent** | Planner / Generator / Evaluator（或探索·实现·评审） | 并行假设、隔离上下文；做评分离 |
| **验证** | 测试、lint、类型检查、E2E / Playwright QA | 独立裁判 + 可打分准则；避免自我背书 |
| **交接** | context reset 或 compaction + 结构化 handoff | 长任务跨窗续跑 |
| **观测** | trace、日志、失败归因 | 可调试、可回归 |
| **熵管理** | lint / 黄金规则 / 后台扫偏差（「垃圾回收」） | 防止坏模式被 agent 复制放大 |

Book1 的口号可作口诀：

> **Prompt 决定怎么说话；Harness 决定怎么做事。**

## 五层防御（诊断用）

失败时按层归因（WalkingLabs L01）：

1. **任务规范** — 模糊需求、无完成定义  
2. **上下文供给** — 隐性约定未写入、上下文焦虑/过载  
3. **执行环境** — 依赖缺口、工具/权限不足  
4. **验证反馈** — 「我觉得做完了」≠ 可验证完成  
5. **状态管理** — 跨会话丢失、收尾不干净  

配套习惯：**诊断循环** = 执行 → 观察失败 → 定位层 → 修 harness → 再执行。

## 优化对象阶梯（研究用）

Weng 文中的演进（越往下越「元」）：

```text
指令提示词
  → 结构化上下文（ACE playbook 等）
  → 工作流（ADAS / AFlow / AI Scientist）
  → harness 代码（Meta-Harness / Self-Harness）
  → 优化器代码（STOP 改进改进器）
```

警示：**弱模型上递归改进 harness 可能负提升**——harness 放大能力，不能替代能力。

## 术语表

| 术语 | 含义 |
| --- | --- |
| **Harness** | 模型权重之外的一切工程基础设施与约束结构；亦可写成「上下文 + 工具 + 约束 + 验证 + 纠正」（S07） |
| **Capability Gap** | 基准表现 vs 真实任务表现的落差 |
| **Harness 诱导失败** | 模型能力够，但环境结构导致失败 |
| **验证缺口** | Agent 自称完成 vs 独立验证通过的偏差 |
| **Definition of Done (DoD)** | 可用命令验证的完成条件集合 |
| **System of Record** | 以仓库/文件为权威状态，而非聊天上下文 |
| **Query Loop** | Agent 主循环：生成 ↔ 工具 ↔ 状态推进 |
| **Compact / Context 治理** | 把上下文当预算管理，而非无限追加 |
| **Guides / Sensors** | 前馈塑造 vs 反馈自纠（S10）；可再分 computational / inferential |
| **Harness loop** | 模型宣称完成后，外环决定是否续跑（≠ 内部 agent loop；S13） |
| **Ralph Loop** | 最小外环：while + 文件系统状态 + 每轮一项（S13） |
| **RSI** | Recursive Self-Improvement：改进产生智能的机器本身 |
| **可编辑表面** | 允许自我修改的 harness 边界；其外需权限与安全层 |
| **Loop Engineering** | 设计 agent 的迭代节奏与完成判定（vs Harness Engineering 设计环境与约束） |
| **Stacking Loops** | 多层循环叠加：Agent Loop → Verification Loop → Event-Driven Loop → Hill-Climbing Loop |
| **Managed Agents** | Brain（推理）与 Hands（工具/环境）解耦的架构模式 |
| **Harness 成熟度** | Solo → Team → Org 三级：个人规则 → 共享 CI/评审 → 标准化治理 |
| **Harnessability** | 代码库「可套马具」的程度：强类型、清晰模块、好测试 → 更易建 harness |
| **反模式** | 常见 harness 错误：单体腐烂规则文件、prompt 替代确定性工具、过早宣称完成 |

## 资料挂载点

| ID | 资料 | 挂在地图哪一层 |
| --- | --- | --- |
| S01 | [WalkingLabs 课程](https://walkinglabs.github.io/learn-harness-engineering/zh/) | L1 |
| S02 | [Harness Books · Book1](https://harness-books.agentway.dev/book1-claude-code/preface.html) | L2 |
| S03 | [Weng · Self-Improvement](https://pandatalk8.com/blog/harness-engineering-self-improvement/document) | L3 |
| S04 | [Anthropic · Long-running apps](https://www.anthropic.com/engineering/harness-design-long-running-apps) | L1+L2（三角色） |
| S05 | [Awesome Harness Engineering](https://github.com/walkinglabs/awesome-harness-engineering) | 跨层索引 |
| S06 | [deusyu 学习档案](https://github.com/deusyu/harness-engineering) | L1 平行路径 |
| S07 | [bojieli · AI Agent 书](https://github.com/bojieli/ai-agent-book) | 跨层教材 |
| S08 | [OpenAI · Harness engineering](https://openai.com/index/harness-engineering/) | L1 范式源头 |
| S09 | [Hashimoto · AI Adoption](https://mitchellh.com/writing/my-ai-adoption-journey) | L1 术语源头 |
| S10 | [Fowler · Coding agent harness](https://martinfowler.com/articles/harness-engineering.html) | Guides/Sensors |
| S11 | [Anthropic · Long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents) | L1 交接基础 |
| S12 | [LangChain · Anatomy + Deep Agents](https://blog.langchain.com/improving-deep-agents-with-harness-engineering/) | L2 + 提分证据 |
| S13 | [Ralph / Osmani / Ronacher](sources/S13-loop-ralph-osmani-ronacher.md) | Loop 外环 |
| S14 | [pi-book 运行时](https://zhanghandong.github.io/pi-book/) | L2 Inner Runtime |
| S15 | [Grok Build 源码书](https://zhanghandong.github.io/grok-build/) | L2 生产级解剖 |
| S16 | [grok-build-wiki](https://linearuncle.github.io/grok-build-wiki/#/) | L2 易读 Wiki |
| S17 | [Loop Engineering vs Harness + Stacking Loops](sources/S17-loop-engineering-vs-harness.md) | L2 Loop 专题补充 |
| S18 | [Managed Agents + 企业 Harness](sources/S18-managed-agents-enterprise.md) | L1–L2 企业落地 |

摘要见 [`sources/`](sources/)。

### 从一手资料补进地图的要点

- **犯错 → 永久修进 harness**（S09）；规模化现场（S08）：地图式 AGENTS.md、机械化 lint、熵=GC、Ralph 评审环。  
- **Guides / Sensors** + 可维护性·架构·行为三类 regulation（S10）；内/外 harness。  
- **Initializer + feature list + 干净交接**（S11）→ Planner/Generator/Evaluator（S04）。  
- **做评分离 + sprint contract**（S04）；reset ≠ compact；harness 随模型拆脚手架。  
- **只改 harness 涨分**（S12）：自验证、环境上下文投递、doom-loop 检测、推理三明治。  
- **Agent loop vs Harness loop**（S13）；Ralph 外环；Ronacher：外环放大烂品味与理解外包风险。  
- **约束 · 验证 · 纠正**（S07）；地图/机械化/熵（S06）；书单入口（S05）。  
- **Runtime ≠ 调用库**（S14）：无状态 agentLoop、洋葱分层、可不内建 sub-agent。  
- **生产级 coding agent 一生**（S15/S16）：loop → 工具 → 沙箱 → TUI → MCP；Wiki 易读，书带 file:line。  
- **Harness vs Loop 分工**（S17）：Harness = 环境与约束；Loop = 迭代节奏与完成判定；Stacking Loops 四层模型。  
- **Managed Agents 解耦**（S18）：Brain/Hands/Interface 三层；企业成熟度 Solo→Team→Org；结构进结构出。
- **失败必须回写 Harness**（本仓 Story-to-video 实验）：无声、风格漂移和错误衔接不是“模型没发挥好”，而是 DoD、Reference、执行能力、QA 与状态链路同时缺失；修复应升级结构而非堆 Prompt。
- **Hash 一致性 ≠ 来源证明**（同一实验）：artifact hash 只能发现意外漂移；生成来源要有 request/receipt，派生产物要可重放（tail 像素、audio PCM），语义质量仍需绑定产物的 Human QA。若执行者可改审批文件，还需外部只读或签名信任边界。

## 待展开的 concept 笔记

- [ ] `concepts/01-five-layer-defense.md` — 五层防御与诊断循环  
- [ ] `concepts/02-repo-as-system-of-record.md` — 仓库即权威状态  
- [ ] `concepts/03-definition-of-done.md` — 完成定义与验证缺口  
- [ ] `concepts/04-query-loop-and-control-plane.md` — 控制面与主循环  
- [ ] `concepts/05-context-budget.md` — 上下文预算与 compact  
- [ ] `concepts/06-verification-vs-self-endorsement.md` — 验证与角色分离  
- [ ] `concepts/07-self-improving-harness.md` — 自我改进阶梯与风险  
- [x] `concepts/10-anti-patterns.md` — Harness 反模式清单（初版完成）

## 开放问题

- Code Agent 的「最小充分 harness」边界在哪？（何时 AGENTS.md 够用，何时需要多代理）  
- 团队制度（hooks、权限、评审）哪些应在模型外强制，哪些可提示？  
- 自我改进循环的可编辑表面如何设计才不奖励黑客？  
