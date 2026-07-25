# S05 · Awesome Harness Engineering

- **链接**：https://github.com/walkinglabs/awesome-harness-engineering
- **维护**：walkinglabs
- **类型**：精选链接列表（课程 / 文章 / benchmark / 运行时）
- **层**：索引（跨 L1–L3）
- **摘要日期**：2026-07-25

## 一句话

按 harness 原语分类的书单：只收「如何约束、评估、恢复、观测、编排 agent」的高信号资源，排除泛泛 agent 工具安利。

## 分类骨架（跟进用）

| 分区 | 用途 |
| --- | --- |
| Courses & Learning | 含 WalkingLabs 课程（S01） |
| Foundations | OpenAI / Anthropic / Fowler / LangChain / HumanLayer 等立论文 |
| Context, Memory & Working State | 上下文预算、CLAUDE.md、condensensation |
| Constraints, Guardrails & Safe Autonomy | 沙箱、MCP、注入防护、质量在环 |
| Specs, Agent Files & Workflow | AGENTS.md、Spec Kit、12-Factor Agents |
| Evals & Observability | Agent evals、OTel GenAI、trace grading |
| Benchmarks | Terminal-Bench、SWE-bench、OSWorld、Harbor…（比模型更比 harness） |
| Runtimes & Reference Implementations | SWE-agent、deepagents、Ralph、Harbor、Harness Evolver… |

## 对本仓库特别有用的入口（优先读）

已在学习路径中的：

- OpenAI Harness Engineering  
- Anthropic long-running agents + **S04** long-running apps  
- WalkingLabs learn-harness-engineering（S01）  

建议后续按需从 awesome 抽进 `sources/` 的：

- Thoughtworks / Fowler：Harness Engineering（控制论 / 熵 / GC）  
- LangChain：Anatomy of an Agent Harness；framework vs runtime vs harness  
- HumanLayer：Skill Issue；12 Factor Agents  
- Ralph Wiggum loop（最小 `while` 循环 harness）  
- Meta-Harness 相关实现：Harness Evolver  

## 使用方式

不整表抄进本仓库。需要某条线时：从本列表挑 1–3 篇 → 新建 `SNN-*.md` 摘要 → 挂回 `00-map.md`。

## 对我仓库的动作

- [x] 记为总索引 S05  
- [ ] README「主要资料」增加 awesome 链接  
- [ ] 从 Foundations 补 OpenAI 原文摘要（若尚未单列）  
