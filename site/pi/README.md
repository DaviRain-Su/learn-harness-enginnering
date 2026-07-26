# 学 Pi 仓库（交互教程）

Harness Lab 子站：按 13 个功能模块学习 Agent Harness，并对照 Pi 与 Zag 的真实实现。

源码对照：Pi `/Users/davirian/orca/pi`；Zag `/Users/davirian/orca/zag`。页面中的源码节选带路径、行号和快照提交。

## 启动

在 **learn-harness-enginner** 仓库：

```bash
cd site
python3 -m http.server 8765
```

- 主站：http://127.0.0.1:8765/
- 本导览：http://127.0.0.1:8765/pi/

或从主站左侧 **「学 Pi 仓库」** 进入。

不要用 `file://` 直接打开。

## 内容

| 页 | 说明 |
|----|------|
| 概览 | 全仓组件、Storage/SQLite、Harness 与评测边界 |
| 原理 | 通用 Agent Harness 心智模型与 Zig E0–E3 映射 |
| 怎么学 | 问题驱动、功能优先的学习方法 |
| 课程地图 | 01–13：Loop、Tools、Messages、Session、Compaction、Harness、Control、Resources、Provider、Product、Extensions、Safety、Evals |
| Loop 文件导览 | 模块 01 的源码打开顺序与动画 |
| 功能章节 | **三层**：L1 概念（问答/动画/伪代码）→ L2 Pi 实现 → L3 Zag 迁移 |
| 笔记 | 模板与模块过关句 |

问答在 `assets/drills.js`，代码层在 `assets/codebook.js`，正文在 `assets/tutorials.js`，01 动画在 `assets/diagrams.js`。

进度：`localStorage` 键 `pi-learn-progress-v1`。

相关笔记：[S14 pi-book](../../notes/sources/S14-pi-book.md)。
