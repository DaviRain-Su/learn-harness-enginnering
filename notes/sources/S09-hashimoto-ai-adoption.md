# S09 · Mitchell Hashimoto：My AI Adoption Journey

- **链接**：https://mitchellh.com/writing/my-ai-adoption-journey
- **作者**：Mitchell Hashimoto（HashiCorp / Ghostty）
- **日期**：约 2026-02-05
- **类型**：个人采纳路径（术语源头）
- **层**：L1 实践哲学
- **摘要日期**：2026-07-25

## 一句话

**Harness engineering** 的原定义：每当 agent 犯错，就花时间工程化一种解法，使它**再也犯不了同样的错**。

## 六步采纳

| Step | 名称 | 要点 |
| --- | --- | --- |
| 1 | Drop the Chatbot | 离开网页聊天，进入能读写/执行的 agent |
| 2 | Reproduce Your Own Work | 自己先做一遍，再用 agent 复现，建立校准感 |
| 3 | End-of-Day Agents | 用日末/空档派长时间任务，制造 warm start |
| 4 | Outsource the Slam Dunks | 高把握例行活外包；**关掉 agent 桌面通知**——人控制何时打断 |
| 5 | **Engineer the Harness** | 见下 |
| 6 | Always Have an Agent Running | 目标是常有一个在跑；不为一跑而跑；暂不想多 agent |

## Step 5 两种手段

1. **更好的隐式提示（AGENTS.md）** — 简单反复错：改规则文件。Ghostty 的 `src/inspector/AGENTS.md` 几乎每行对应一次坏行为。  
2. **真正编程的工具** — 截图脚本、过滤测试等，并在 AGENTS.md 里告知存在。

核心动作：看到 Bad Thing → 永久预防；或让 agent 能自动验证 Good Thing。

## 立场

- 手工艺人视角：为爱建造，不推销 AI 必然论。  
- 单 agent 平衡：深度手写乐趣 vs 照看「又蠢又神秘地能干活」的机器人。  
- 挑战在于：**持续产出高质量可委派任务**——即使没有 AI 也重要。

## 与本仓关系

- 与 S08 同月合流：Hashimoto 命名习惯，OpenAI 给出现场规模。  
- 「错误 → 永久修进 harness」= 诊断循环的个人版极简表述。  

## 对我仓库的动作

- [x] 挂为术语源头  
- [ ] E01 / journal：每次失败记「写入哪条 AGENTS.md 或哪条脚本」  
