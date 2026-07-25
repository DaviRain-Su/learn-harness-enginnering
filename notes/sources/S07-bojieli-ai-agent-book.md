# S07 · bojieli/ai-agent-book《深入理解 AI Agent》

- **链接**：https://github.com/bojieli/ai-agent-book
- **在线读**：https://bojieli.github.io/ai-agent-book/
- **类型**：开源中文书 + 92 配套实验（70+ 可独立运行）
- **层**：跨 L1–L3 的系统教材（通用 Agent，含 Coding Agent 专章）
- **摘要日期**：2026-07-25
- **公式**：`Agent = LLM + 上下文 + 工具`；工程视角 `Agent = Model + Harness`

## 一句话

用十章把 Agent 从原理讲到生产：把 Harness 定义为上下文 + 工具 + **约束 / 验证 / 纠正**，并明确「模型越强，Harness 越重要；模型内化一层，Harness 卸一层」。

## 与本仓库公式对齐

本书工程展开：

```text
Agent = LLM + [上下文 + 工具 + 约束 + 验证 + 纠正]
      = Model + Harness
```

演进叙事（层层包含）：

```text
软件工程 → 提示工程 → 上下文工程 → Harness 工程 → Loop 工程
```

立场对「苦涩的教训」：**方向认同，节奏务实**——模型会慢慢吃掉 Harness，但工程时间尺度上仍要在能力前沿兜底。

## 十章地图（挂本仓层级）

| 章 | 主题 | 挂哪 |
| --- | --- | --- |
| 1 | 基础；Harness 定义与五功能 | 总览 / 术语 |
| 2 | 上下文工程（KV Cache、Skills、压缩） | L1–L2 上下文 |
| 3 | 用户记忆与知识库（RAG / 图谱） | 扩展：记忆 |
| 4 | 工具与 MCP | L1 工具面 |
| 5 | **Coding Agent 与代码生成** | **主路径 L1–L2** |
| 6 | Agent 评估（环境、指标、显著性） | 验证 / eval |
| 7 | 模型后训练（SFT / RL） | 扩展：权重侧（非主路径） |
| 8 | 持续进化（轨迹 → 知识/指令/程序/参数） | **L3 自我改进邻域** |
| 9 | 多模态与实时（语音 / GUI / 机器人） | 扩展 |
| 10 | 多 Agent 协作 | L2 多代理 |

难度：1–2 入门 → 3–4 进阶 → 5–6 高级 → 7–8 专家 → 9–10 应用。

## Harness 五功能（第 1 章）

围绕上下文与工具的保障：

1. **上下文** — 模型能看见什么  
2. **工具** — 模型能做什么  
3. **约束** — 能做 / 不能做的边界  
4. **验证** — 做得对不对  
5. **纠正** — 错了怎么补救  

例：Claude Code 里大部分 harness 代码是约束/验证/纠正，而非裸工具本身。  
LangChain Terminal Bench 2.0：52.8%→66.5% **只改 harness 不换模型**——与本仓 S01/S04 同证。

## 对本仓库的用法

- **不要整书镜像**；当「系统教材索引」：需要某主题时读对应章 + 可选跑其实验。  
- **优先跟读**：第 1 章（术语钉钉子）→ 第 5 章（Coding Agent）→ 第 2 / 6 / 8 章按需。  
- 第 7 章后训练：扩展阅读即可，本仓实验仍落在 harness / 验证侧。  
- 可与 S03（Weng RSI）、S04（做评分离）交叉：第 8 章谈轨迹驱动更新制品。

## 获取

- 正文：`book/chapter1.md` … `chapter10.md`  
- PDF/EPUB：[Releases latest](https://github.com/bojieli/ai-agent-book/releases)  
- 学习建议：`docs/zh-CN/LEARNING.md`  
- License：Apache-2.0  

## 对我仓库的动作

- [x] 挂为系统教材 S07  
- [ ] 写 `concepts/01` 时引用其「约束/验证/纠正」三分法，与五层防御对照表  
- [ ] Coding 深读：第 5 章 → 对照 Book1（S02）与 WalkingLabs（S01）  
- [ ] 需要可跑 demo 时从 `chapter5/` 挑实验，不复制进本仓  
