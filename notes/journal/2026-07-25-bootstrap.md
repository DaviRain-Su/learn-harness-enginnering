# 2026-07-25 · 建仓与三份起点资料

## 做了什么

- 确认范围：Code Agent 为主，兼容更广 Agent；产出 = 笔记 + 实验；语言 = 中文。
- 建仓库骨架：`README` / `AGENTS.md` / `notes/*` / `experiments/`。
- 收录三份起点资料并写摘要：
  - S01 WalkingLabs 课程（L1）
  - S02 Harness Books · Claude Code（L2）
  - S03 Weng Self-Improvement（L3）

## 当前判断

1. **先 L1 后 L2 后 L3**：不会修失败，谈自我改进容易空转。
2. 最小杠杆仍是 **AGENTS.md + 显式 DoD/验证命令**；Book1 提醒这些背后其实是完整运行时器官。
3. Weng 文把「优化对象阶梯」说清楚了：提示词 → 上下文 → 工作流 → harness 代码 → 优化器；弱模型上递归改 harness 可能负提升。

## 同日追加资料

- **S04–S07**：Anthropic apps · awesome · deusyu · bojieli 教材
- **S08–S13**（搜索补全一手）：OpenAI · Hashimoto · Fowler · Anthropic 长时前作 · LangChain · Ralph/Osmani/Ronacher Loop 专题

## 下一步

1. 精读顺序走完 S09→S08→S11→S04→S10→S12→S13，边读边勾 `sources/` 里的动作清单。
2. 起草 `concepts/01`（五层防御 × Guides/Sensors）与 `concepts/02`（仓库即 SoR）。
3. 开实验 `01-baseline-vs-minimal-harness`。
4. 可选：从 S05 抽 HumanLayer（12-factor / Skill Issue）作 S14。
