# S14 · pi-book：Agent 运行时设计决策

- **链接**：https://zhanghandong.github.io/pi-book/（开篇 https://zhanghandong.github.io/pi-book/ch01-prologue.html）
- **对象**：pi（`@mariozechner/pi-*` / earendil-works pi-mono）— **agent 运行时**，不是 LLM 调用库
- **类型**：设计决策书（每章一个「为什么」+ 取舍）
- **层**：L2 运行时内层（Inner Harness / Agent Loop）
- **摘要日期**：2026-07-25
- **交互导览（本仓）**：[site/pi/](../../site/pi/) — 逐步打开源码路径、第一课 loop；本地 `cd site && python3 -m http.server 8765` → http://127.0.0.1:8765/pi/

## 一句话

pi 回答的不是「怎么调 LLM」，而是「调完之后怎么办」——需要一个持续运转的 **运行循环（agentLoop）**。

## 与调用库的分野

| | 调用库（LangChain / Vercel AI SDK） | pi Runtime |
| --- | --- | --- |
| 核心问题 | 怎么调模型 | 工具返回后：续跑？重试？用户插入？窗口满？超时？排序？ |
| 控制流 | 开发者图 / 单次调用 | **LLM 驱动的 while 循环** |
| 定位 | call layer | runtime |

对比 CrewAI：pi **明确不内建 sub-agents**——单 agent + 强工具集，至少在 coding 域优先。

## 洋葱四层

```text
L4 产品壳（CLI / Slack / Web / RPC）
L3 pi-coding-agent（会话树、compact、prompt 装配、Extension/Skill）
L2 pi-agent-core（agentLoop、工具管道、Agent 状态）
L1 pi-ai（provider 统一、事件流、消息变换）
```

依赖只向内。关键点：

- **agentLoop 无状态**：消息/工具/配置全由调用方传入 → 可复用  
- **Compaction / Prompt 装配 / Skill=Markdown** 在产品内核层  
- 运行时 vs 框架：给控制权，换理解成本  

## 推荐阅读路径（书内）

- 快扫：第 1–3 + 30–32  
- 设计：顺读跳过代码  
- 实现：顺读 + file:line  

## 挂到本仓地图

- 对应我们课里的 **Agent loop / Inner harness**（L12）  
- 不替代外 harness（AGENTS.md、DoD、验证）——那是 Outer；本书是厂商/运行时怎么长循环  

## 对我仓库的动作

- [x] 收为 S14  
- [ ] 选修课 L15 指向「读完本仓课程后再进 pi-book」  
