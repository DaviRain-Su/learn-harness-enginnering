# 交互课程说明

学习站默认入口是 **交互课程**（`site/assets/curriculum.js`），把 S01–S13 蒸馏成由浅入深的 15 课。

## 怎么学

```text
M0 换脑子     → 别急着换模型；Agent = Model + Harness
M1 最小可用   → 五层防御、DoD、地图式 AGENTS.md
M2 长时不翻车 → 两种死法、Initializer、验证缺口
M3 质量与角色 → Guides/Sensors、做评分离、熵=GC
M4 外环与进阶 → Agent loop vs Harness loop；毕业行动清单
              → L14 选修 RSI 阶梯
M5 运行时深挖 → L15：S16 Wiki → S15 Grok 书 → S14 pi-book
```

每课：**带走 3 点 + 精炼正文 + 必过测验**。答对才解锁下一课。

然后：跑 `experiments/01-baseline-vs-minimal-harness`，卡住再查资料库原文摘要。

## 设计原则

1. **课程是语法，资料库是字典** — 不要求先通读 OpenAI/Anthropic 长文。  
2. **测验考判断力** — 归因、DoD、角色分离，而非背论文名。  
3. **强制序** — 避免跳到 Meta-Harness 却不会写 AGENTS.md。  
4. **实验闭环** — M1 后就应能设计 E01 对照。

## 改课纲

编辑 `site/assets/curriculum.js`，刷新浏览器即可（无需 generate）。
