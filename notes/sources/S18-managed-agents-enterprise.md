# S18 · Anthropic Managed Agents + Red Hat 企业 Harness

- **链接**：
  - Managed Agents：https://www.anthropic.com/engineering/managed-agents
  - Red Hat：https://developers.redhat.com/articles/2026/04/07/harness-engineering-structured-workflows-ai-assisted-development
  - Medium 综述：https://medium.com/@visrow/harness-engineering-for-ai-agents-in-2026-114fcb8edf9e
  - AI Advances 综述：https://ai.gopubby.com/harness-engineering-what-every-ai-engineer-needs-to-know-in-2026-0ab649e5686a
- **类型**：工程实践 + 企业视角
- **层**：L1–L2（企业落地）
- **摘要日期**：2026-07-25

## 一句话

Anthropic 提出 **Managed Agents** 架构（大脑与手解耦），Red Hat 强调 **结构化上下文 + MCP 集成真实数据**——企业 harness 的核心是「结构进，结构出」。

---

## A. Anthropic · Managed Agents（2026-04）

### 核心思想：解耦 Brain 与 Hands

传统 agent = 模型 + 工具 + 权限揉在一起。Managed Agents 拆开：

| 层 | 职责 | 例子 |
| --- | --- | --- |
| **Brain** | 推理、规划、决策 | Claude 模型 |
| **Hands** | 执行、工具调用、环境交互 | MCP servers、sandbox、browser |
| **Interface** | 用户交互、审批、反馈 | Slack、Web UI、API |

好处：Brain 可换（不同模型/版本），Hands 可独立升级/审计，Interface 可多通道。

### 其他要点

- **Evals 去神秘化**：不要追求完美 eval，先有能捕获回归的简单 eval
- **写有效工具**：工具设计比 prompt 工程更重要——工具是 agent 的「感知器官」
- **超越权限提示词**：自然语言权限提示不可靠，结构化权限（allowlist / denylist / 角色）更安全

---

## B. Red Hat · 结构化工作流（2026-04）

### 核心论点

企业 AI 辅助开发的关键不是「更聪明的模型」，而是 **结构化上下文 + 结构化输出**。

### 具体做法

1. **MCP 集成真实数据**：CI 状态、生产日志、监控指标、工单系统——agent 需要实时数据才能做正确决策
2. **结构进，结构出**：输入用结构化格式（JSON schema、Markdown 模板），输出也要求结构化（验证通过/失败、变更清单）
3. **渐进披露**：从简短的 AGENTS.md 开始，指向深层文档，避免一次性上下文过载
4. **确定性优先**：能用 linter/typecheck/test 解决的问题，不用 LLM 判断

### 企业 Harness 成熟度阶梯

| 级别 | 特征 |
| --- | --- |
| Solo | 个人 AGENTS.md + 基本 hooks |
| Team | 共享规则、CI 集成、代码评审 agent |
| Org | 标准化 harness 模板、权限治理、观测平台、持续改进循环 |

---

## C. 2026 综述补充

### 三层 Harness 架构（Medium/Visrow）

1. **Information / Senses** — 上下文、记忆、搜索、MCP 工具
2. **Execution / Safe Workspace** — 沙箱、权限、文件系统、git
3. **Feedback / Immune System** — 测试、lint、review agent、观测

### 企业护城河

- 无模型锁定（可换底层模型）
- 确定性可靠（不依赖模型随机性）
- 持续本地学习（失败 → 永久修 harness）

---

## 对我仓库的动作

- [x] 挂为企业落地视角补充
- [ ] `concepts/` 可增 `09-enterprise-harness-maturity.md`
- [ ] 对照 S08 OpenAI 现场，看企业 vs 个人实践的差异
