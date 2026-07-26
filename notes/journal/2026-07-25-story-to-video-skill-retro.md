# 2026-07-25 · Story-to-video Skill 失败复盘与 v2 重构

## 结论

首版 `story-to-video` 产出的 60 秒 animatic 被用户拒绝。问题不是“再写细一点提示词”，而是 Harness 架构错误：**默认允许无声、用自由文本代替 Style Lock、把 6/10 秒生成长度当剪辑长度、独立生成首帧且没有 Shot Chaining、又把静帧推拉降级产物放得太接近 final。**

## 用户看到的失败

1. 整片无声音、无音色。
2. 背景和视觉媒介不统一，真人感与二维感突兀切换。
3. 镜头生成与衔接逻辑不成立；应该先锁分镜，再逐镜生成真实视频并处理前后状态。

## 五层防御归因

| 层 | 缺口 |
| --- | --- |
| 任务规范 | DoD 允许 `audio_status=not_included`；animatic 与 final 边界不够硬 |
| 上下文供给 | “2.5D”自由文本不等于 Style Profile；群像 reference 混合身份/背景/道具 |
| 执行环境 | Video API 在 ZDR 下要求未暴露的 `output.upload_url`；并发调用触发 429 |
| 验证反馈 | 只验证 FFmpeg 解码、时长和 codec，没有人工视觉/音频 gate |
| 状态管理 | 审批不绑定 artifact hash；没有 reference lineage、tail-frame chain 和后代失效 |

## v2 结构

```text
Audio/Voice approval
→ audio-driven edit timeline
→ user-defined Style Profile + Master Style Frame
→ 独立 Identity / Scene Root / Wardrobe / Prop Reference Pack
→ 有声 Storyboard approval
→ 单次 Video capability preflight
→ 3 镜 Shot-Chaining Pilot
→ 串行真实视频生成（max concurrency = 1）
→ 可变时长剪辑与混音
→ Mechanical QA + Human AV QA
```

关键修正：

- 风格可以由作者自由描述，但一部片只锁一个版本；媒介切换会使后续 gate 失效。
- `generation.duration_seconds ∈ {6,10}` 与 `edit/timeline duration` 分离。
- 连续镜头采用真实视频尾帧 → `image_edit` → 下一镜首帧；每 2–4 镜从 Scene Root 重置。
- Animatic 只批准节奏、构图和声音时机，永远不能批准真实动作或 final。
- 视频请求使用 fingerprint、single-flight queue、ZDR blocker、429 pause 与 unknown-outcome 人工 reconcile。
- `/usr/bin/say` 只作本地音色预览；production voice、音乐和 SFX 必须记录 provider 与授权。

## 机械化产物

- 重写 `.grok/skills/story-to-video/SKILL.md`
- 新增 Style / Reference Pack / Audio Brief / Shotlist v2 模板
- 新增 `validate_project.py`：时间线、gate/hash、reference、API 状态、animatic 边界、真实 AV 与 lineage 校验
- 新增 Storyboard / Capability / Pilot / Batch 结构化报告；Storyboard 与 Batch 用 production-plan fingerprint 防止审批后偷改分镜
- 音色样本绑定 path/hash/provider/voice/stage；Batch 与 Final 必须沿用获批 production 音色
- 官方 `/imagine-video` 设为唯一视频工作流：接受文字/图片、生成源图并输出短视频；Skill 继续掌控已批准分镜、Style、Reference 与 receipts
- 每镜 generation receipt 只记录 `/imagine-video` workflow 的输入分镜图、描述、目标时长/分辨率与输出；single-flight 请求时间区间不得重叠
- `extract_tail.py` 记录 source clip/timestamp/file hash/pixel hash，validator 会重提取像素；`continue` 由 `/imagine-video` workflow receipt 绑定 tail、分镜说明、references 与输出
- `mix_audio.py` 按 approved cue/time/gain 渲染 48kHz stereo mix；Final 会重放 mixer 并比较 PCM，合格响度的任意替换音轨也不能通过
- 新增 `render_timeline.py` 与 `inspect_final.py`：真实素材裁切、音频 mux、响度/峰值、A/V 同步、黑帧/冻结和 render lineage 实测
- Mechanical report 使用固定完整检查集合；Human report 绑定 final/audio/clip/reference/voice sample
- 新增 `make_voice_sample.py`
- `make_animatic.py` 改为读取 v2 可变时间线，并在项目要求音频时拒绝无声输出
- `stitch_clips.py` 在标准化有音轨素材时要求显式 `--drop-audio`
- 44 个正负例测试通过；其中包含三段 6 秒合成测试素材 → 受控 cue mix → 4.5 秒有声时间线 → mechanical inspector → Final validator 的本地 E2E。该 E2E 验证 Harness，不冒充 Imagine 真实 Pilot
- 独立 verifier 两轮审计：Round 1 找到 audio/tail/generation/approval 信任边界绕过；修复后 Round 2 在声明的 `local_unsigned`、非恶意本地写入模型内 **PASS**，无 Blocker/High/Medium

## 开放问题

- 当前 Grok Video 工具仍被 ZDR `output.upload_url` 能力缺口阻塞，真实三镜 Pilot 尚不能执行。
- Tail-frame chaining 不是原生 continuation；provenance 能证明文件链路，视觉一致性仍需人工观看。
- 当前审批 receipt 为 `local_unsigned`，能发现意外漂移但不抵御拥有项目写权限的恶意执行者；高对抗环境需外部只读或签名审批。
- 当前工具不提供 provider-signed generation receipt，本地 generation receipt 不能冒充服务端来源证明。
- Production TTS、音乐与 SFX provider 及授权策略尚待项目级选择。
- 旧《残剑入夜》素材保留为反例，不直接迁移进 v2 Reference Pack。
