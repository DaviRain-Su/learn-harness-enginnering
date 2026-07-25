# S06 · deusyu/harness-engineering（学习档案）

- **链接**：https://github.com/deusyu/harness-engineering
- **类型**：中文深度学习仓库（概念 → 思考 → 实践 → 翻译作品）
- **层**：L1 实践为主，兼 L2/L3 资料库
- **摘要日期**：2026-07-25
- **起点原文**：OpenAI Harness Engineering（agent-first / Codex）

## 一句话

把 OpenAI 范式拆成可学路径：工程师产出从「代码」变成「约束系统」；仓库本身用渐进式披露当 harness 示范。

## 范式对照

```text
传统：人类写代码 → 机器执行
Harness：人类设计约束 → 智能体写代码 → 机器执行
```

口号：**人类掌舵，智能体执行。**

## 六大核心概念（Phase 1）

| # | 概念 | 要点 |
| --- | --- | --- |
| 1 | **仓库即记录系统** | 不在仓库里的，对 agent 不存在 |
| 2 | **地图而非手册** | AGENTS.md ~100 行入口；巨型指令三死因：占上下文 / 难维护 / 不可机械验证 |
| 3 | **机械化执行** | lint + 结构测试守护不变量；错误信息内嵌修复指令 |
| 4 | **智能体可读性** | 偏「无聊」稳定技术；worktree 可启动 |
| 5 | **吞吐量改变合并理念** | 纠错成本低、等待成本高；短 PR 生命周期 |
| 6 | **熵管理 = 垃圾回收** | agent 会复现坏模式；黄金规则 + 后台扫偏差 |

另有 Fowler 控制论扩展、Symphony「约束即产品」等延伸笔记。

## 仓库结构（可借鉴）

```text
concepts/   → 概念
thinking/   → 独立质疑
practice/   → 小实验（含 Ralph Demo）
feedback/   → 踩坑
works/      → 翻译与原创（含 Weng RSI、Fowler、Anthropic 等）
references/ → 61+ 篇深度摘要索引
```

子目录各自 `AGENTS.md` = 渐进式披露的自我指涉。

## 关键数据点（OpenAI 故事复述）

3→7 人 · 5 个月 · ~100 万行 · ~1500 PR · 人均日 3.5 PR · 单次运行常 6h+。

## 与本仓库关系

- **同构**：都是「学习 Harness」的笔记仓；可互为对照，不必复制其 Phase 体系。  
- **可借**：六大概念 ↔ 我们的五层防御 / SoR / DoD；`works/` 里的中译可当 S03 等的平行读本。  
- **差异**：本仓更短路径（L1→L2→L3 + 自有实验）；deusyu 更重翻译档案与 references 广度。

## 对我仓库的动作

- [x] 挂为平行学习档案 S06  
- [ ] 写 `concepts/02-repo-as-system-of-record.md` 时对照其 concept 01  
- [ ] 需要中译全文时优先链到其 `works/`，本仓只留自己的摘要与洞见  
