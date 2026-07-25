# S17 · Loop Engineering vs Harness Engineering + Stacking Loops

- **链接**：
  - Loop vs Harness：https://www.mindstudio.ai/blog/loop-engineering-vs-harness-engineering
  - Stacking Loops：https://www.langchain.com/blog/the-art-of-loop-engineering
  - Loop Engineering 总论：https://cobusgreyling.medium.com/loop-engineering-62926dd6991c
  - 2026 is Agent Harnesses：https://aakashgupta.medium.com/2025-was-agents-2026-is-agent-harnesses-heres-why-that-changes-everything-073e9877655e
- **类型**：概念辨析 + 工程模式
- **层**：L2 运行时（Loop Engineering 专题）
- **摘要日期**：2026-07-25

## 一句话

**Harness Engineering** 设计 agent 的「环境与约束」；**Loop Engineering** 设计 agent 的「迭代节奏与完成判定」。两者互补，生产系统两者都要。

---

## Harness Engineering vs Loop Engineering

| | Harness Engineering | Loop Engineering |
| --- | --- | --- |
| 回答 | Agent 在哪跑？能碰什么？怎么恢复？怎么观测？ | 每轮做什么？什么时候触发下一轮？什么算做完？ |
| 对象 | 环境、工具、记忆、沙箱、权限、hooks | 循环节奏、完成条件、验证、编排 |
| 比喻 | 舞台与安全网 | 剧本与节拍器 |

**关系**：好 loop + 烂 harness → 生产环境崩（超时、上下文溢出、无观测）。好 harness + 烂 loop → agent 空转、过早停、死循环。先搭核心 loop，再加固 harness，再迭代。

---

## Stacking Loops（LangChain 模式）

多层循环叠加，外层控制内层：

### 1. Agent Loop（核心）
模型 + 工具循环：reason → act → observe → repeat until done。最基本的 ReAct 式。

### 2. Verification Loop
用 grader（确定性测试或 LLM-as-judge）包裹 agent loop。失败时带反馈重试。提高质量，代价是延迟和 token。

### 3. Event-Driven Loop
Webhook / cron / Slack 触发 agent 运行。把 agent 变成常驻系统组件（"heartbeat"）。

### 4. Hill-Climbing / Self-Improvement Loop
生产 trace 喂给分析 agent → 重写 harness 配置（prompt、工具、grader）。可扩展到 RL 微调或 memory/skills 更新。人类审核通常把关。

**人类监督可插入每一层**：批准敏感工具、充当 grader、审核 harness 更新。

---

## 2026 年趋势：从 Agent 到 Harness

> 2025 was the year of agents; 2026 is the year of agent harnesses.

模型商品化后，竞争优势来自 harness：
- 无模型锁定（可换底层模型）
- 确定性可靠（不依赖模型随机性）
- 持续本地学习（失败 → 永久修 harness）

**Manus 重写 harness 多次；LangChain 多次重构 Deep Research——harness 质量是持久护城河。**

---

## 设计原则

1. **从行为反向设计**：想要什么行为 / 要修什么失败 → 选对应 harness 原语
2. **最小必要干预**：只对不可逆/安全问题加约束。Vercel 砍掉 80% 工具后效果更好
3. **快速失败 + 恢复路径**：尽早检测，提供重试/升级路径，绝不静默失败
4. **前馈 + 反馈**：Guides（预防）+ Sensors（纠正），质量左移
5. **全量仪表化**：trace 是 hill-climbing loop 的黄金信号
6. **在生产中迭代**：先跑通一个端到端有价值任务，再加固

---

## 对我仓库的动作

- [x] 挂为 Loop Engineering 专题补充
- [ ] `concepts/08-agent-loop-vs-harness-loop.md` 可合并 S13 + S17
- [ ] E01 可记录「是否有多层 loop」作为对照变量
