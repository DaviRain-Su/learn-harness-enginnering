# S08 · OpenAI：Harness engineering（Codex agent-first）

- **链接**：https://openai.com/index/harness-engineering/
- **作者**：Ryan Lopopolo（OpenAI）
- **日期**：2026-02-11
- **类型**：一线现场报告
- **层**：L1 实践（范式源头之一）
- **摘要日期**：2026-07-25

## 一句话

**Humans steer. Agents execute.** — 工程师不再写代码，而是设计环境、意图与反馈回路，让 Codex 在空仓库上五个月写出约百万行、~1500 PR。

## 关键数字

| 项 | 值 |
| --- | --- |
| 约束 | 0 行手写业务/基建代码 |
| 时长 | ~5 个月（2025-08 起） |
| 规模 | ~1M LOC · ~1500 PR |
| 吞吐 | 人均约 3.5 PR/天（扩到 7 人后仍增） |
| 单次运行 | 常 6h+（人类睡眠时间） |

## 工程师角色重定义

失败时几乎从不「再试一次更努力」，而是问：**缺什么能力，如何对 agent 既可读又可强制？**

人主要通过 prompt 派活；PR 闭环是 **Ralph 式环**：自审 → 请求本地/云端 agent 评审 → 迭代直到 agent 评审满意。人类 review 可选，多数评审 agent-to-agent。

## 应用可读性（legibility）

吞吐上去后人的 QA 成瓶颈 → 让 UI/日志/指标对 Codex **直接可读**：

- 每 git worktree 可启动独立 app 实例  
- Chrome DevTools Protocol + DOM/截图/导航 skills  
- 按 worktree 临时可观测栈（LogQL / PromQL）  

于是「启动 <800ms」「关键旅程 span <2s」类目标可变可测。

## 仓库即 System of Record

大一统 `AGENTS.md` 失败四因：占上下文、过载变无效、立即腐烂、难机械校验。

改为：**~100 行 AGENTS.md = 目录页**，权威知识在结构化 `docs/`（design-docs、exec-plans、product-specs、QUALITY_SCORE…）。

## 其他要点

- **架构与品味**：分层依赖 + 自定义 lint（错误信息内嵌修复指令）  
- **吞吐改变合并哲学**：纠错成本低、等待成本高  
- **熵与垃圾回收**：agent 会复制坏模式 → 黄金规则 + 后台扫偏差 / 质量分 / 重构 PR  
- 仍在学：环境、反馈环、控制系统的设计是最难的部分  

## 对我仓库的动作

- [x] 挂为 L1 范式源头  
- [ ] `concepts/02` 对照「地图而非手册」  
- [ ] `concepts/01` 对照机械化执行与诊断循环  
