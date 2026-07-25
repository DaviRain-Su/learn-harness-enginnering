# S02 · Harness Books · Book1：Claude Code 设计指南

- **链接**：https://harness-books.agentway.dev/book1-claude-code/preface.html
- **类型**：基于 Claude Code 的工程原则书（非源码转载）
- **层**：L2 运行时解剖
- **摘要日期**：2026-07-25

## 一句话

模型是 Agent 里最会说话、也最不稳定的部件；Harness 是模型进入工程环境的前提。

## 立场（序言）

> Prompt 决定它怎么说话，Harness 决定它怎么做事。

没有约束的能力只会扩大事故半径：终端、文件系统、Git 都有真实后果。

## Claude Code 体现的工程克制（序言归纳）

| 不假定… | 因此设计… |
| --- | --- |
| 模型持续正确 | query loop 管状态 |
| 工具调用天然安全 | 权限与调度 |
| 上下文越多越好 | memory / CLAUDE.md / compact / session memory |
| 错误是偶发 | prompt too long、截断、中断、hook 回环的恢复路径 |
| 多代理 = 更强 | synthesis 与 verification 拆开，避免自我背书 |

## 章节地图

1. 为什么需要 Harness Engineering  
2. Prompt 不是人格，是控制平面  
3. Query Loop：代理系统的心跳  
4. 工具、权限与中断  
5. 上下文治理：Memory、CLAUDE.md、Compact  
6. 错误与恢复  
7. 多代理与验证  
8. 团队落地  
9. 十条原则  
- 附录：检查清单 / 图示 / 源码地图  

若只先抓总判断 → 第 9 章。

## 可沉淀的一般原则（序言列出）

- 错误路径要按主路径设计  
- 验证必须进入完成定义  
- 权限是系统器官，不是附属功能  
- 上下文是资源，不是垃圾桶  
- 多代理靠角色分离，不靠人海战术  
- 团队制度比个人技巧重要  

## 边界

本书不附 Claude Code 源码全文；提炼设计原则与运行机制。另有 Book2 对比卷（站点索引可见）。

## 对我仓库的动作

- [x] 挂到概念地图 L2  
- [ ] 读完第 1–3 章 → `concepts/04-query-loop-and-control-plane.md`  
- [ ] 读完第 5、7 章 → `concepts/05`、`06`  
