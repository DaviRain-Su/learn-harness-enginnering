# S10 · Fowler / Thoughtworks：Harness engineering for coding agent users

- **链接（同文）**：  
  - https://martinfowler.com/articles/harness-engineering.html  
  - https://martinfowler.com/articles/exploring-gen-ai/harness-engineering.html  
- **作者**：Birgitta Böckeler 等（Martin Fowler 站点）
- **类型**：概念框架（控制论 / 外 harness）
- **层**：L1–L2 概念钉钉子
- **摘要日期**：2026-07-25

## 一句话

对 coding agent 用户而言，**外 harness** = Guides（前馈）+ Sensors（反馈）；目标是一次做对概率↑、自纠到人类眼前的问题↓。

## Bounded context

```text
Model ⊂ 厂商内置 harness ⊂ 用户外 harness
```

内置：system prompt、检索、编排等。用户可建：**outer harness** 针对本仓库/本团队。

## Guides vs Sensors

| | Guides（feedforward） | Sensors（feedback） |
| --- | --- | --- |
| 时机 | 行动前塑造 | 行动后观察并自纠 |
| 例子 | AGENTS.md、Skills、how-to、LSP、脚本 | lint、结构测试、日志、浏览器、review agent |

再分 **Computational**（确定性、快：测试/lint/类型）vs **Inferential**（语义/LLM as judge：贵、非确定）。

理想：**计算型 sensor 可每改必跑**；推理型按成本放在更右（集成后/流水线）。

## Steering loop

人的工作是**迭代 harness**：同类问题多次出现 → 加强前馈/反馈。也可用 agent 帮写结构测试、从模式草稿规则、脚手架自定义 linter。

**Keep quality left**：越早越便宜；生命周期上分配快检 vs 贵检；另有**持续漂移/健康 sensor**（死代码、覆盖率质量、SLO 退化）。

## 三类 regulation

1. **Maintainability** — 内部质量；现成工具最多；计算型可靠抓结构问题；语义问题部分靠 LLM；规格不清则任何 sensor 救不了正确性。  
2. **Architecture fitness** — Fitness Functions：性能要求 + 性能测试；可观测约定等。  
3. **Behaviour** — 功能行为仍是大象：前馈规格 + 绿测/覆盖/变异 + 人工测；对 AI 生成测试的信任不足，approved fixtures 等局部有效。

## Harnessability

并非每个代码库同样「可套马具」：强类型、清晰模块边界、好框架 → 更易建控制。Greenfield 可从第一天烘焙；Legacy 最需要 harness 却最难建。

展望：**harness templates** — 企业服务拓扑附带 guides+sensors 捆包。

## 对我仓库的动作

- [x] 挂进概念地图（Guides/Sensors、三类 regulation）  
- [ ] `concepts/01`：五层防御 ↔ Guides/Sensors 对照表  
- [ ] `concepts/06`：Behaviour harness 的开放问题  
