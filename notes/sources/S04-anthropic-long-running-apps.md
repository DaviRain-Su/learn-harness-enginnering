# S04 · Anthropic：Harness design for long-running apps

- **链接**：https://www.anthropic.com/engineering/harness-design-long-running-apps
- **作者**：Prithvi Rajasekaran（Anthropic Labs）
- **类型**：工程实验报告（长时自治应用开发）
- **层**：L1 实践 + L2 多代理运行时
- **摘要日期**：2026-07-25
- **关联**：前作 [Effective harnesses for long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)；WalkingLabs L01 对照实验出处

## 一句话

用 GAN 启发的 **Planner / Generator / Evaluator** 三角色，把主观质量变成可打分标准，并在长时全栈构建里用独立 QA 压过「自我背书」。

## 两个顽固失败模式

1. **长任务失焦**：上下文填满后连贯性下降；部分模型有 **context anxiety**（预感窗口将满就草草收尾）。  
   - **Context reset**（清窗 + 结构化交接）≠ **compaction**（同会话摘要续跑）。焦虑强时 reset 更关键。  
   - Opus 4.5+ 焦虑减弱后，作者可去掉 reset，改靠 SDK 自动 compaction。
2. **自我评价偏松**：对自己产出过度夸奖；主观任务尤甚。即使有可验证结果，判断也常差。  
   - **做的人 ≠ 评的人**：单独调「挑剔的 evaluator」比让 generator 自我批评更容易。

## 前端实验：主观 → 可打分

四准则（偏重前两项）：**Design quality / Originality / Craft / Functionality**。  
Evaluator 用 Playwright MCP 真点页面再打分；5–15 轮迭代；标准措辞会塑造审美（如 “museum quality”）。  
洞见：中途迭代有时比最终轮更好；复杂度会随反馈上升。

## 全栈架构（V1）

| 角色 | 职责 |
| --- | --- |
| **Planner** | 1–4 句提示 → 完整产品 spec；野心大、偏产品与高层设计，**少写细粒度实现**（防错误级联） |
| **Generator** | 按 sprint 一次一 feature；自检后交 QA；有 git |
| **Evaluator** | Playwright 点应用；按合同准则 + 产品深度/功能/视觉/代码质量打分；任一硬阈值不达标 → sprint 失败 |

**Sprint contract**：开工前 generator 与 evaluator 协商「完成长什么样、怎么测」——桥接高层 user story 与可测实现。通信靠**文件交接**。

对照（复古游戏编辑器，同句 prompt）：

| | Solo | Full harness |
| --- | --- | --- |
| 时长 / 成本 | 20 min / $9 | 6 hr / $200 |
| 结果 | 核心玩法坏 | 可玩；evaluator 抓到具体可修 bug |

## 简化原则（V2，Opus 4.6）

> 每个 harness 组件都编码了「模型自己做不到」的假设；模型变强后要 **逐件拆除**，找仍承重的部分。

- 去掉 sprint 分解；evaluator 改为回合末尾若干轮。  
- **Evaluator 不是固定开关**：任务在模型可靠边界外才值成本。  
- Planner 仍防 under-scope；QA 仍抓 stub / 表面功能。

DAW 例子：约 4h / $125；多轮 Build↔QA 后核心编排/混音可用，但听感类反馈受「模型听不见」限制。

## 带走的原则

1. 读真实轨迹，按轨迹调 harness。  
2. 复杂任务可分解 + 专岗 agent。  
3. **新模型落地 → 重审 harness**：拆掉不再承重的脚手架，加上新能力边界上的结构。  
4. 有趣的 harness 组合空间不随模型变强而缩小，而是**边界外移**。

## 对我仓库的动作

- [x] 挂到地图（验证分离、sprint contract、context reset vs compact）  
- [ ] 写入 `concepts/06-verification-vs-self-endorsement.md`  
- [ ] E01 对照设计可引用本文 Solo vs Full 表作「预期量级」参考（非复制成本）  
