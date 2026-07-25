# S03 · Lilian Weng：面向自我改进的 Harness Engineering

- **链接**：https://pandatalk8.com/blog/harness-engineering-self-improvement/document  
- **原文**：Lilian Weng · Harness Engineering for Self-Improvement · 2026-07-04  
- **类型**：研究综述（RSI × harness）  
- **层**：L3 自我改进前沿  
- **摘要日期**：2026-07-25  

## 一句话

近期实用的递归自我改进（RSI），更可能先落在 **改进 harness**，而不是模型直接改自己的权重。

## Harness 定义（文中）

环绕基础模型的系统：编排执行，决定模型如何思考与规划、调用工具、感知与管理上下文、存储产物、评估结果。相对早期「LLM + memory + tools + planning」，还包含 **loop / 评估 / 权限 / 持久状态**——更接近运行时与软件系统设计。

## 设计模式

1. **工作流自动化** — 目标导向：计划 → 执行 → 观察/测试 → 改进（例：Karpathy autoresearch；Codex agent 循环）  
2. **文件系统作持久记忆** — 长周期产物不塞进上下文；读写文件是模型基础技能  
3. **子 Agent 与后台任务** — 并行显式可检查；结果落盘才能恢复  

编码 Agent 工具面已趋同：文件系统 / shell / git·LSP / MCP·Skills / web / artifacts / cron / spawn_agent 等。

## Harness 与核心智能

预测：harness 走向 **元方法论**（改进「获得更好答案的机器」）；成熟 harness 支撑自动化研究；更强模型反过来防止 harness 过度工程化。许多改进最终可能内化进模型，但与外部上下文/工具的接口仍会保留（类似提示词工程的弱化版历史）。

## 优化阶梯与代表工作

| 阶梯 | 代表 |
| --- | --- |
| 上下文工程 | ACE（playbook 条目化）→ MCE（机制 vs 内容双层）→ Meta-Harness（优化「存取呈现」的代码） |
| 工作流设计 | AI Scientist、ScientistOne、Autodata；搜索：ADAS、AFlow（MCTS） |
| 自我改进 harness | STOP（改进改进器）、Self-Harness（弱点挖掘 → 有界提案 → held-in/out 验证） |
| 进化搜索 | Promptbreeder、GEPA、AlphaEvolve、ThetaEvolve、ShinkaEvolve |

**代码是通用语言**：能优化执行 Agent 的代码，就打开比手写提示词大得多的设计空间。

## 关键警示

- STOP：强模型上下游提升，弱模型上可能变差 → **递归结构本身不够，基础能力要够**。  
- Self-Harness：可编辑表面需妥善设计；权限与安全层应在循环之外；奖励黑客风险仍在。  

## 对我仓库的动作

- [x] 挂到概念地图 L3  
- [ ] 整理 `concepts/07-self-improving-harness.md`  
- [ ] 附录 benchmark 列表可另开 `sources/S03-benchmarks.md`（需要时再拆）  
