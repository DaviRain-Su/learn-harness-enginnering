# S01 · WalkingLabs：Learn Harness Engineering

- **链接**：https://walkinglabs.github.io/learn-harness-engineering/zh/
- **类型**：中文课程（讲义 + 项目 + 模板）
- **层**：L1 工程落地
- **摘要日期**：2026-07-25

## 一句话

同一模型换 harness，结果可以从「不可靠」跳到「可靠」——失败时先修 harness，再换模型。

## 结构

- **讲义** L01–L13：从「能力 ≠ 可靠」到 loop engineering、观测、干净收尾  
- **项目**：如 P01 提示词 vs 规则驱动对比  
- **资料库**：`AGENTS.md`、`feature_list.json` 等模板  

## 核心机制（课程主张）

- 用规则与边界约束行为  
- 跨会话保持上下文连续性  
- 防止过早宣告完成  
- 用完整流水线测试验证工作  
- 运行过程可观测、可调试  

## L01 要点（已读）

失败模式常见五种：需求模糊、隐性约定、环境缺口、缺验证、跨会话丢状态。

**五层防御**：任务规范 / 上下文供给 / 执行环境 / 验证反馈 / 状态管理。

**投入产出比最高的第一步**：仓库根目录 `AGENTS.md` + 显式验证命令 + 完成定义。

对照故事：Anthropic 同 prompt 同 Opus——裸跑 vs planner/generator/evaluator harness，结果质变；OpenAI 三工程师 agent-first 百万行实验印证「缺的是可执行能力块」。

## 讲义目录（跟进用）

1. 模型能力强 ≠ 执行可靠  
2. Harness 到底是什么  
3. 仓库必须成为 System of Record  
4. 为什么一个巨型指令文件会失败  
5. 长任务为何丢掉连续性  
6. 为什么初始化需要独立阶段  
7. 为何越权又做不完  
8. Feature list 为何是 harness 原语  
9. 为何过早宣告胜利  
10. 端到端测试如何改变结果  
11. 可观测性为何属于 harness  
12. 每个会话必须留下干净状态  
13. Loop Engineering  

## 对我仓库的动作

- [x] 挂到概念地图 L1  
- [ ] 跟读 L02–L03，写 `concepts/01`、`02`  
- [ ] 做 `experiments/01-baseline-vs-minimal-harness`  
