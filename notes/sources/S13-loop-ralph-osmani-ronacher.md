# S13 · Loop 专题：Ralph · Osmani · Ronacher

- **类型**：外环（harness loop）专题合集  
- **层**：L2 之上（Loop Engineering）；含审慎反对意见  
- **摘要日期**：2026-07-25

| 篇 | 链接 |
| --- | --- |
| Geoffrey Huntley · Ralph | https://ghuntley.com/ralph/ |
| Addy Osmani · Agent Harness Engineering | https://addyosmani.com/blog/agent-harness-engineering/ |
| Addy Osmani · Loop Engineering | https://addyosmani.com/blog/loop-engineering/ |
| Armin Ronacher · The Coming Loop | https://lucumr.pocoo.org/2026/6/23/the-coming-loop/ |

## 一句话

**Agent loop**（模型↔工具）之内，还有 **harness loop**（队列/钩子决定「是否真做完」）；Ralph 是最粗暴有效的外环原型，Osmani 把它产品化叙述，Ronacher 提醒：外环会放大烂品味与理解力流失。

---

## 1. Ralph（Huntley）

模式：把 coding agent 放进 `while` 环；**每轮一项**；状态靠文件系统（prompt.md、todo、测试），不靠超长对话。

要点：

- 一 item / loop；用「干净上下文 + 落盘状态」延长有效工作  
- Phase：生成 → **backpressure**（测试/规范压回去）  
- 测试要在当下捕获；禁止作弊式「改测让绿」  
- 醒来可能面对烂仓——「AI 造成的问题可用另一串 prompt 解」是乐观说法，需纪律  
- OpenAI S08 明确其 PR 闭环「effectively Ralph」

---

## 2. Osmani · Harness Engineering

口号：**好 harness + 中模型 > 烂 harness + 强模型。**

与 S12 Anatomy 同构：文件系统/git、bash、sandbox、memory、抗 rot、Ralph、规划与自验证、Planner/Generator/Evaluator、hooks、AGENTS.md。

**Ratchet**：每次失误变成规则（呼应 Hashimoto S09）。

**Harness 不缩小，只外移**（呼应 S04/S07）。引出 **HaaS**：从补全 API → 运行时 API（Agent SDK）。

---

## 3. Osmani · Loop Engineering

> Loop engineering = 取代「你自己去 prompt agent」——你设计那个系统。

五块积木（大意）：

1. **Automations** — 心跳：定时/事件派活  
2. **Worktrees** — 并行不互踩  
3. **Skills** — 少重复解释项目  
4. **Plugins / MCP connectors** — 碰真实工具（issue/DB/Slack）  
5. **Sub-agents** — maker 与 checker 分离  

仍须人：品味、架构、责任边界。**Build the loop. Stay the engineer.**  
注意 token 成本方差极大。

---

## 4. Ronacher · The Coming Loop（必要冷水）

区分：

- **Agent loop**：工具调用直到模型说 done  
- **Harness loop**：模型说 done 之后，外环决定是否续跑/换会话/换机器  

作者对「深爱代码」场景外环体验不佳：模型偏防御、弱不变量、局部打补丁；外环会**放大**这些。适用域：移植、性能探索、安扫、短命实验——可验证变换或不必长寿的产物。

压力：攻击者/报障者已在 loop → 维护者难以完全 opt-out（curl 故事）。风险：依赖机器维护、理解力外包、代码变「有机体」。

结论：不是「是否会 loop」，而是**如何不让渡判断、如何保留可监督架构**。

---

## 对本仓的位置

```text
L1 修失败（S01/S08/S09/S11）
  → L2 运行时（S02/S12）
  → Loop / 外环（S13）
  → L3 自我改进（S03）
```

读 S13 时务必带上 Ronacher，避免把 Ralph 当成唯一正确宗教。

## 对我仓库的动作

- [x] 挂 Loop 专题  
- [ ] 日后实验可试最小 Ralph；结果写入 journal，对照 Ronacher 适用域  
- [ ] `concepts/` 可增 `08-agent-loop-vs-harness-loop.md`  
