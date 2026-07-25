# S11 · Anthropic：Effective harnesses for long-running agents

- **链接**：https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents
- **类型**：长时 coding harness 设计（S04 的前作）
- **层**：L1 实践 + L2 会话交接
- **摘要日期**：2026-07-25
- **代码示例**：https://github.com/anthropics/claude-quickstarts/tree/main/autonomous-coding

## 一句话

跨多上下文窗口的核心难题是「换班无记忆」；解法是 **initializer agent** 一次铺环境 + **coding agent** 每会话只推进一步并留下干净交接物。

## 两个失败模式

1. **一次想做太多** → 上下文中途耗尽，半成品无文档，下一会话只能猜。Compaction 不够。  
2. **后期过早宣告完成** → 看到已有进展就说「做完了」。

目标：干净状态 = 可合入 main 的代码（无大 bug、有序、有文档）。

## 双 Agent 结构

| 角色 | 职责 |
| --- | --- |
| **Initializer**（仅首会话） | `init.sh`、`claude-progress.txt`、初始 git commit、**feature list JSON**（大量可测条目，初始 `passes: false`） |
| **Coding**（之后每会话） | 读进度与 git → 跑基本 E2E 冒烟 → **一次只做一个 feature** → 测完才改 passes → commit + 写进度 |

JSON 优于 Markdown：模型更少乱改/删测。强措辞禁止为「通过」而删改测试。

## 测试

未显式要求时，模型常写完代码甚至跑 unit/`curl` 就标完成，却没做**真人路径 E2E**。  
给浏览器自动化（如 Puppeteer MCP）并要求像用户一样测，效果显著；仍受视觉/工具盲区限制（如原生 alert）。

## 会话启动清单（摘要）

1. `pwd`  
2. 读 git log + progress  
3. 读 feature list，选最高优先级未完成项  
4. 跑 `init.sh` / 冒烟，先修坏再开新功能  

## 失败模式对照表（文中）

| 问题 | Initializer | Coding |
| --- | --- | --- |
| 过早宣告整项目完成 | 建 feature list | 每会话读列表、只做一项 |
| 留下烂摊子 | 初 git + progress | 会话起读日志并冒烟；末 commit+进度 |
| 未测就标通过 | 建列表 | 仔细自测后才改 passes |
| 不知如何跑 app | 写 `init.sh` | 会话起读并跑 |

## 开放问题（文中）

单通用 coding agent vs 多专岗（测/QA/清理）；从全栈 web 推广到科研/金融等。

## 与 S04 关系

S11 = 奠基（initializer、feature list、handoff）。  
S04 = 升级（Planner/Generator/Evaluator、sprint contract、随模型拆脚手架）。

## 对我仓库的动作

- [x] 挂为长时 harness 基础篇  
- [ ] `concepts/03-definition-of-done.md` 对照 feature list JSON  
- [ ] E01 可借鉴「冒烟后再开新功能」  
