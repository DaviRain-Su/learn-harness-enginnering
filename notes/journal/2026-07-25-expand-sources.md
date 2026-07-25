# 2026-07-25 · 扩充资料库：S17 Loop Engineering、S18 企业 Harness、反模式清单

## 做了什么

### 新增资料摘要

- **S17** `sources/S17-loop-engineering-vs-harness.md` — Loop Engineering vs Harness Engineering 概念辨析 + Stacking Loops 四层模型（Agent Loop → Verification → Event-Driven → Hill-Climbing）。来源：MindStudio、LangChain、Cobus Greyling 等。
- **S18** `sources/S18-managed-agents-enterprise.md` — Anthropic Managed Agents（Brain/Hands/Interface 解耦）+ Red Hat 企业结构化工作流 + 企业 Harness 成熟度阶梯（Solo→Team→Org）。

### 新增概念笔记

- **`concepts/10-anti-patterns.md`** — 12 条 Harness 反模式，每条含表现、后果、正确做法。末尾附五层防御 × 反模式对照表。

### 更新

- `00-map.md`：新增 6 个术语、2 个资料挂载点、2 条要点、反模式笔记标记为完成
- `README.md` 进度表：新增 3 行
- `sources/README.md` 索引：新增 S17、S18

## 搜索中发现但未收录的

- NxCode 完整指南（SSRF 拦截，内容已知）
- Addy Osmani 博客（SSRF 拦截，但核心观点已通过 S13 覆盖）
- ai-boost/awesome-harness-engineering（另一个 awesome 列表，与 S05 重叠）
- ONES.com 文章（内容较泛，未单独收录）

## 下一步

1. 精读顺序走完 S09→S08→S11→S04→S10→S12→S13，边读边勾 sources/ 里的动作清单
2. 起草 concepts/01（五层防御 × Guides/Sensors）
3. 开实验 01-baseline-vs-minimal-harness
