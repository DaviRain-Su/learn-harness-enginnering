# S12 · LangChain：Harness 解剖 + Deep Agents 提分实验

- **链接**：  
  - Anatomy：https://blog.langchain.com/the-anatomy-of-an-agent-harness/  
  - Improving：https://blog.langchain.com/improving-deep-agents-with-harness-engineering/  
- **类型**：定义文 + 基准实验报告  
- **层**：L2 运行时部件 · L1 可证实验  
- **摘要日期**：2026-07-25

## 一句话

**If you're not the model, you're the harness.** 固定模型只改 harness，Terminal-Bench 2.0 从 52.8% → 66.5%（约 Top30 → Top5）。

---

## A. Anatomy：Harness 是什么

模型开箱不能：持久存状态、执行代码、安全行动、跨会话记忆、对抗 context rot、长时自治。Harness 补这些。

### 核心部件（工作反向：想要什么行为 → 设计什么 harness）

| 需求 | Harness 手段 |
| --- | --- |
| 持久存储 / 卸上下文 | 文件系统抽象与 fs 工具 |
| 不预置每个工具也能解题 | Bash + 写代码执行 |
| 安全行动与验证 | Sandbox、默认工具链（git/测试/浏览器） |
| 持续学习 | Memory & search |
| 抗 context rot | Compaction、tool output offload、Skills 渐进披露 |
| 长时自治 | 文件系统+git 账本、**Ralph Loop**、规划+自验证 |

未来：模型训练与 harness 共演化；但**任务最优 harness ≠ 训练时 harness**（同 Opus 在不同 harness 分差大）。

---

## B. Improving Deep Agents：怎么改才涨分

**设定**：固定 `gpt-5.2-codex`；旋钮压到 System Prompt / Tools / Middleware；用 Harbor + LangSmith traces；Trace Analyzer Skill 做「对错误 boosting」。

### 真正起作用的改动

1. **Build & Self-Verify** — 模型不自然进入 build-verify；提示规划→构建（含测）→对照**任务规格**验证→修复；`PreCompletionChecklistMiddleware` 拦截退出前强制验证（类 Ralph）。  
2. **环境上下文投递** — `LocalContextMiddleware` 注入目录/工具；教「可测代码」与路径契约；时间预算警告。  
   > Harness 工程师的目的：准备并投递上下文，使 agent 能自治完成工作。  
3. **跳出 doom loop** — `LoopDetectionMiddleware`：同文件编辑 N 次后注入「考虑换思路」。  
4. **推理算力三明治** — 规划与终验用更高 reasoning，中段可降；全程 xhigh 反而因超时变差。

### 实践原则（文末）

1. 替 agent 做 context engineering  
2. 强推自验证  
3. Trace 作改进信号  
4. 短期绕过今日模型缺陷，预期日后可拆  
5. **按模型裁剪 harness**（同一套对 Claude 未必最优）

## 对我仓库的动作

- [x] 挂 L2 部件图 + 「只改 harness 涨分」证据  
- [ ] `concepts/04` 对照 Anatomy 部件  
- [ ] E01 记录是否强制 verify-before-exit  
