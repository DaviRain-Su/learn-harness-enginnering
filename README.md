# Learn Harness Engineering

用这个仓库记录 **Harness Engineering** 学习：以 Code Agent 为主，兼容更广的 Agent 系统工程。

> **Agent = Model + Harness**  
> Harness = 模型之外一切让 Agent 可靠工作的东西：tools / context / feedback / guardrails / observability。

## 学习目标

1. 能用「五层防御」诊断 Agent 失败，而不是先怪模型。
2. 能在真实仓库里搭最小可用 harness（规则、状态、验证、观测）。
3. 理解 coding agent 运行时结构（loop / 权限 / 上下文 / 恢复 / 多代理验证）。
4. 能读懂自我改进 harness 的研究脉络（ACE → Meta-Harness → Self-Harness 等）。

## 范围与产出

| 项 | 约定 |
| --- | --- |
| 范围 | **主路径**：Code Agent harness；**扩展**：通用 Agent 系统工程 |
| 产出 | 中文笔记 + 可跑实验 |
| 语言 | 默认中文 |

## 仓库结构

```text
.
├── README.md              # 本文件：目标与进度
├── AGENTS.md              # 给 AI 助手的仓库约定
├── notes/
│   ├── 00-map.md          # 概念地图与术语
│   ├── concepts/          # 原理笔记（按主题）
│   ├── sources/           # 资料摘要与索引
│   └── journal/           # 按日期的学习日志
├── site/                  # 本地学习站（Harness Lab）
│   ├── index.html         # 主站
│   └── pi/                # 学 Pi 仓库：逐步导览 + 第一课 loop
├── experiments/           # 动手小实验
└── ...
```

### 本地学习站

```bash
cd site && python3 -m http.server 8765
```

- 主站：http://127.0.0.1:8765/
- **学 Pi 仓库**：http://127.0.0.1:8765/pi/（对照源码 `/Users/davirian/orca/pi`）

## 建议学习路径

```text
S09 → S08 → S11 → S04 → S10 → S12 → S13
    → 实践课 S01 / 运行时 S02 / 教材 S07 / RSI S03
```

（原 WalkingLabs → Book1 → Weng 仍可作为落地顺序；一手立论优先走上面这条。）

## 进度总览

| 模块 | 状态 | 笔记 / 实验 |
| --- | --- | --- |
| 概念地图与术语 | 进行中 | [notes/00-map.md](notes/00-map.md) |
| 资料索引（S01–S18） | 进行中 | [notes/sources/](notes/sources/) |
| 五层防御 / 最小 harness | 待开始 | `notes/concepts/` · `experiments/01-*` |
| Claude Code 运行时结构 | 待开始 | `notes/concepts/` |
| Harness 自我改进（RSI） | 待开始 | `notes/concepts/` |
| Harness 反模式清单 | 初版完成 | [notes/concepts/10-anti-patterns.md](notes/concepts/10-anti-patterns.md) |
| Loop Engineering 专题 | 初版完成 | [notes/sources/S17-loop-engineering-vs-harness.md](notes/sources/S17-loop-engineering-vs-harness.md) |
| 企业 Harness 落地 | 初版完成 | [notes/sources/S18-managed-agents-enterprise.md](notes/sources/S18-managed-agents-enterprise.md) |
| Story-to-video Skill v2 | 44 项 Harness 回归通过；已接入 `/imagine-video`，待真实三镜 Pilot | [Skill](.grok/skills/story-to-video/SKILL.md) · [复盘](notes/journal/2026-07-25-story-to-video-skill-retro.md) |
| 学 Pi 仓库（交互导览） | 已接入主站 | [site/pi/](site/pi/) · [S14](notes/sources/S14-pi-book.md) |

## 主要资料

**核心一手（建议先读）**

- [Hashimoto · My AI Adoption Journey](https://mitchellh.com/writing/my-ai-adoption-journey)（S09）
- [OpenAI · Harness engineering](https://openai.com/index/harness-engineering/)（S08）
- [Anthropic · Long-running agents](https://www.anthropic.com/engineering/effective-harnesses-for-long-running-agents)（S11）→ [Long-running apps](https://www.anthropic.com/engineering/harness-design-long-running-apps)（S04）
- [Fowler · Harness for coding agents](https://martinfowler.com/articles/harness-engineering.html)（S10）
- [LangChain · Deep Agents harness](https://blog.langchain.com/improving-deep-agents-with-harness-engineering/)（S12）
- [Ralph](https://ghuntley.com/ralph/) · [Osmani Loop](https://addyosmani.com/blog/loop-engineering/) · [Ronacher Coming Loop](https://lucumr.pocoo.org/2026/6/23/the-coming-loop/)（S13）

**L2 运行时深挖（课后再读）**

- [grok-build-wiki](https://linearuncle.github.io/grok-build-wiki/#/)（S16 易读）
- [Grok Build 源码书](https://zhanghandong.github.io/grok-build/)（S15）
- [pi-book](https://zhanghandong.github.io/pi-book/)（S14）

**课程 / 书 / 档案**

- [WalkingLabs](https://walkinglabs.github.io/learn-harness-engineering/zh/)（S01）· [Harness Books](https://harness-books.agentway.dev/book1-claude-code/preface.html)（S02）· [Weng RSI](https://pandatalk8.com/blog/harness-engineering-self-improvement/document)（S03）
- [Awesome](https://github.com/walkinglabs/awesome-harness-engineering)（S05）· [deusyu](https://github.com/deusyu/harness-engineering)（S06）· [bojieli 教材](https://github.com/bojieli/ai-agent-book)（S07）

完整摘要表见 [notes/sources/README.md](notes/sources/README.md)。

## 本地学习站

交互站点在 [`site/`](site/)（纯静态，可离线）。

**主路径：交互课程**（不必先啃长文）→ 测验解锁 → 再跑 E01 → 卡点查资料库。

```bash
node site/generate.mjs          # 笔记有更新时
cd site && python3 -m http.server 8765
```

打开 http://127.0.0.1:8765/  

课纲说明：[notes/curriculum/README.md](notes/curriculum/README.md) · 站点说明：[site/README.md](site/README.md)

## 怎么用这个仓库

1. **优先**在学习站走完交互课程 M0–M4（约 2–3 小时，含测验）。
2. 跑 `experiments/01-*` 做最小对照。
3. 需要深挖时再读 `notes/sources/S0x`；**运行时解剖**走 S16→S15→S14（选修课 L15）。
4. 洞见写入 `notes/journal/` 与 `notes/concepts/`。
5. 改笔记后跑 `node site/generate.mjs`；改课纲直接编辑 `site/assets/curriculum.js`。
