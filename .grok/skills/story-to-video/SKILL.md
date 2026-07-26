---
name: story-to-video
description: >-
  将故事、小说章节、剧本或剧情梗概改编为有声、多镜头、风格锁定且可追溯的视频项目：先锁定音色与编辑时间线，再审批 Style Profile、独立 Reference Pack 和 Storyboard，通过三镜 Shot-Chaining Pilot 后才串行生成真实视频并混音交付。Use when the user asks“把故事或小说做成视频”“生成有声长视频”“统一角色和画风”“连续分镜视频”，or runs /story-to-video.
---

# Story to Video v2

把长文本变成一条**有声音、风格统一、镜头可衔接、状态可恢复**的视频制作流水线。不要把整部小说变成一个提示词，也不要把静帧推拉 animatic 冒充真实生成视频。

## 不可妥协的原则

1. **Audio first**：v2 production final 必须有音轨，`final_requires_audio` 固定为 `true`。先批准音色和声音节奏，再决定镜头剪辑时长；默片需求应建立单独的非 production 变体，不能绕过本 Skill 的 Final gate。
2. **多风格能力，单项目锁定**：用户可以描述 3D 国漫、真人电影感、二维动画、水墨或任意其他风格；一部片只能批准一个 `style_profile`。改变媒介风格必须新建版本或分支项目。
3. **生成时长 ≠ 剪辑时长**：`/imagine-video` 生成短镜头，但成片可以从素材中使用 1.8、3.2、7.0 秒等任意合法区间。
4. **先 Pilot，后批量**：Style、Reference Pack、Storyboard、API preflight 和三镜连续性 Pilot 未通过，不得批量生成。
5. **局部 Shot Chaining**：连续镜头把“前镜真实视频尾帧 + 已批准的后镜分镜说明”交给 `/imagine-video` 作为下一镜输入；每链 2–4 镜后用 `/imagine` 的 Scene Root 分镜重置。它不是原生 continuation。
6. **旁白不进角色画面提示词**：narration 由视频模型用**无人物空镜**整段生成（一章/一段一次读完），抽出音轨铺到剪辑时间线上；逐镜分段生成会导致语气断裂，写进角色画面提示词会导致人物动嘴。只有 **dialogue**（人物该开口的台词）才写进对应镜头的提示词，并注明角色与文本。系统 TTS（如 macOS `say`）只允许临时占位，不得进入 review 版本。
7. **过渡是设计出来的**：链内同场景用像素级尾帧续接或动作匹配（match cut）；跨场景/跨链在剪辑期用 xfade/叠化或插入过渡镜；禁止无理由硬切。
8. **视频调用单飞**：`/imagine-video` 每次只执行一个镜头。429 后暂停；unknown outcome 与非重试 blocker 不自动重跑。
9. **审批绑定产物版本**：批准必须绑定 artifact 的 path、version 和 SHA-256。上游变化后，下游批准失效。
10. **Animatic 仅用于审批**：有声 animatic 可批准节奏、构图、旁白位置；不能批准真实动作、人物运动一致性、真实转场或最终混音。
11. **机械 QA 不等于内容 QA**：解码成功不能证明角色、风格、背景、声音和叙事正确。
12. **Agent 不得自批**：只有用户明确确认后才能写 `approved`。当前 `local_unsigned` receipt 用于发现意外漂移，不抵御拥有项目写权限的恶意执行者；高对抗场景必须改用外部只读或签名审批存储。
13. **Cue 类型决定生成路径**：`narration` 进连续 voiceover 轨；`dialogue` 进对应镜头的生成提示词（对口型）；`sfx`/`music` 后期混入。拆解文本时就必须标注 cue 类型。

## 实际 CLI 能力边界

当前制作只依赖两个 Grok CLI 功能：

- `/imagine <description>`：由文字生成 Style、Reference 或分镜图片。
- `/imagine-video <description>`：由图片或文字描述规划短镜头、生成源图片并输出视频。

它们不提供 provider-signed generation receipt、seed 或原生 continuation。因此：

- 不能声称结果可确定复现，也不能把本地 workflow receipt 冒充 provider 签名证明。
- Tail-frame chaining 只能提高局部连续性；受控提取可证明 tail 来源，但视觉一致性仍需人工观看。
- 如果 `/imagine-video` workflow 返回基础设施错误，记录 `blocked_infrastructure` 并停止；提示词重试无效。

## 首选 CLI 执行适配器

Grok CLI 官方提供 `/imagine-video <description>`：它接受图片或文字描述，规划短镜头、生成源图片并输出视频。`story-to-video` 不再重复发明这层编排：

1. 本 Skill 负责故事改编、Audio/Style/Reference、approved shot plan 和三镜 Pilot 约束。
2. 首选把**已批准的三镜 Pilot 包**交给 `/imagine-video`；不得允许它悄悄改变镜头顺序、媒介、角色或背景。
3. `/imagine` 生成 Master Style、References 与已批准分镜图；`/imagine-video` 接收这些图片或文字镜头说明并输出短视频。
4. generation receipt 只记录 `/imagine-video` workflow 的输入分镜图、描述、目标时长/分辨率和输出，不暴露其内部实现。
5. 如果 workflow 未返回源图片或无法建立 receipt/lineage，只能标记 preview，不能进入 Pilot/Final gate。

## 项目目录

```text
video-projects/<slug>/
├── source/
├── brief.md
├── treatment.md
├── story-bible.md
├── style-profile.json
├── reference-pack/
│   ├── manifest.json
│   ├── style/master-style-frame.*
│   ├── characters/<character-id>/identity.*
│   ├── locations/<location-id>/scene-root.*
│   ├── wardrobes/<wardrobe-id>.*
│   └── props/<prop-id>.*
├── audio/
│   ├── audio-brief.json
│   ├── voice-samples/
│   ├── voice/
│   ├── sfx/
│   ├── music/
│   └── mix/
├── shotlist.json
├── storyboard/
├── frames/
├── clips/
├── chains/<chain-id>/
├── animatic/
├── qa/
│   ├── generation/<shot-id>.json
│   ├── image-edit/<shot-id>.json
│   ├── pilot-report.json
│   ├── final-mechanical.json
│   └── final-human.json
└── final/
```

`shotlist.json` 是制作状态的 System of Record；聊天内容不是。

## Gate 顺序

```text
audio → style → reference_pack → storyboard
      → capability → pilot → batch → final
```

每个 gate 使用：`pending | approved/passed | rejected | revoked | blocked`。创意审批必须记录 artifact path/version/hash、审批者和时间。Storyboard 与 Batch 还必须记录规范化 `production_plan_fingerprint`：只包含项目设置、时间线、提示词、references、audio cues、chain 计划与已批准首帧，不包含会在生成时变化的运行状态。任何依赖产物或计划变化都会使后续 gate 失效。

## Phase 1 · 范围与改编

1. 确认源文本、改编范围、目标受众、目标时长和交付用途。
2. 长篇先选一个章节、场景、预告片主线或短片闭环，不直接承诺完整小说。
3. 创建 `brief.md`、`treatment.md`、`story-bible.md`。
4. 把内心独白改成可听的旁白或可见的动作，但不要把全部设定塞进旁白。
5. 记录素材来源、授权范围和真人肖像/同意状态；未知授权不得进入公开或商业 final。

## Phase 2 · Audio First

复制 `references/audio-brief-template.json` 为 `audio/audio-brief.json`。

1. 用户描述旁白/角色音色；Skill 可给候选，但不得硬编码一种声音。
2. 选 2–3 句代表文本，先生成短音色样本并让用户批准。每个样本必须记录 path、SHA-256、provider、voice 和 `preview | production` 阶段；批准项必须精确引用其中一个样本。
3. macOS 本地预览可用：

```bash
python3 .grok/skills/story-to-video/scripts/make_voice_sample.py \
  --voice Tingting \
  --rate 175 \
  --text "示例旁白" \
  --output video-projects/<slug>/audio/voice-samples/sample.wav
```

4. `/usr/bin/say` 只能标注为 preview TTS，不得冒充商业级最终配音。Batch 前必须重新批准与 production provider/voice 完全一致的 production 样本。
5. 创建旁白、对白、SFX、音乐 cue sheet；记录每个 cue 的时间、资产、版本、SHA-256 和状态。**narration 用视频模型 + 无人物空镜整段生成一条 voiceover**（文本太长时分段尽量少且按自然语义边界切），按句子标注时间码；dialogue cue 按镜头归属，生成时写进对应镜头的提示词；系统 TTS 仅作临时占位。
6. 生成 rough voice 后测量真实长度，再决定镜头时间线。字幕时间码来自最终音频/时间线，不来自固定 6 秒网格。
7. 默认混音目标：48kHz stereo、约 -16 LUFS、true peak ≤ -1.5 dBTP；项目可覆盖。

**Audio gate 未批准时，只能继续概念设计，不能批准最终时间线。**

## Phase 3 · Style Profile

复制 `references/style-profile-template.json` 为 `style-profile.json`。

1. 接受用户自由描述的任何视觉风格；可提供风格候选，但不限制为固定类别。
2. 把用户描述结构化为：媒介、渲染层级、材质、人物比例、色彩、光线、镜头语言、特效强度和 `forbidden_drift`。
3. 用同一个中性测试场景生成 2–3 个 Style Candidate。
4. 用户只批准其中一个 Master Style Frame。
5. 批准后写入 path/version/SHA-256。任何媒介级变化（例如 3D → 真人）都使 Style、Reference、Storyboard、Pilot、Batch 和 Final gate 失效。

**Master Style Frame 只锁风格，不同时承担角色身份或空间布局。**

## Phase 4 · 独立 Reference Pack

复制 `references/reference-pack-template.json` 为 `reference-pack/manifest.json`。

每类参考职责必须分开：

| 类型 | 负责 |
| --- | --- |
| `style` | 媒介、渲染、色彩、光线、镜头语言 |
| `identity` | 人脸、年龄、体型、关键身份特征 |
| `scene_root` | 背景几何、空间布局、时间与主光方向 |
| `wardrobe` | 服装、配饰与状态变化 |
| `prop` / `hero_prop` | 道具形状、颜色、所有者 |

禁止用一张群像同时承担多个人物身份、整个背景和所有道具。每个 reference 记录版本、SHA-256、来源、授权、批准状态与被哪些镜头消费。

优先级：Style 控制表现媒介；Identity 保留身份结构；Scene Root 保留空间；Wardrobe 和 Prop 不能覆盖前述约束。每个镜头必须且只能 required 一个 Master Style、一个匹配 `location_id` 的 Scene Root，并为镜中每个 `character_id` required 一个独立 Identity reference。

## Phase 5 · Audio-driven Storyboard

复制 `references/shotlist-template.json` 为 `shotlist.json`。

每个镜头至少记录：

- `generation.duration_seconds`：只能 6 或 10。
- `edit.source_in_seconds` / `source_out_seconds`。
- `edit.timeline_start_seconds` / `timeline_end_seconds` / `timeline_duration_seconds`。
- `edit.playback_rate`；当前真实 renderer 只支持 `1.0`，其他值会阻止 Batch，而不是被静默忽略。
- `transition_in.type` 与 overlap。
- 使用的 reference id/version/hash。
- narration/dialogue/SFX/music cue ids。
- `chain.mode`：`reset | continue | cutaway`。
- first-frame、real clip、tail frame、animatic 的独立产物状态。

镜头实际时长服从声音、动作和剪辑节奏，不均分总时长。Storyboard 首帧完成后用代码排 contact sheet，用户批准构图、顺序和有声时间线。批准结果写入 `qa/storyboard-approval.json`：绑定全部首帧、Audio/Style/Reference gate artifact 和 `production_plan_fingerprint`；批准后改提示词、镜头顺序、时间线、reference 或 chain 都必须重审。

运行结构校验：

```bash
python3 .grok/skills/story-to-video/scripts/validate_project.py \
  video-projects/<slug> --mode storyboard
```

## Phase 6 · Capability Preflight

任何正式视频调用前：

1. 复制 `references/video-api-preflight-template.json` 为 `qa/video-api-preflight.json`，确认 `workflow_command=/imagine-video`，并校验文字/图片输入、镜头规划、源图生成、视频输出和成本授权。
2. 确保队列空闲、`max_concurrency = 1`。
3. 对请求构造 fingerprint：tool + image SHA-256 + normalized prompt + duration + resolution。
4. 相同 fingerprint 已成功、运行中、排队或 unknown outcome 时，默认阻止重复调用。
5. 通过 `/imagine-video` 用一张已批准 Pilot 首帧做**一次** 6 秒能力测试；report 同时记录编排层和底层 request fingerprint、输入首帧 path/hash 与真实输出 clip path/hash。
6. ZDR 400 等非重试错误：写入 blocker 并停止。
7. 429：暂停队列并持久化 `resume_cursor`，不得并发重试。
8. timeout/transport 后结果不明：标记 `unknown_outcome`，人工决定是否接受重复成本。

Capability gate 未 passed 时，真实视频 batch 必须保持 blocked。

## Phase 7 · 三镜 Shot-Chaining Pilot

选择同一场景里连续性风险最高的 3 镜，而不是先做整片。

1. 从 Master Style + Scene Root + 独立角色/道具 refs 生成 Pilot A 首帧。
2. 首帧人工 QA 后，串行生成 A 的真实视频。
3. 在选定剪辑点附近用受控脚本提取稳定尾帧：

```bash
python3 .grok/skills/story-to-video/scripts/extract_tail.py \
  video-projects/<slug> <shot-id> --timestamp <seconds>
```

脚本写入 source clip hash、帧时间戳、tail 文件 hash 与像素 hash；Pilot/Final validator 会从 source clip 重提取并比较像素。

4. 人工检查尾帧不是黑帧、运动模糊或身份崩坏。
5. 把尾帧、B 的 approved storyboard description 与 Style/Identity/Scene Root/Wardrobe/Prop 约束交给 `/imagine-video`。每个 `continue` 镜头的 workflow receipt 必须绑定 predecessor tail、全部 references、描述、fingerprint 和输出。
6. 对 B、C 重复。每条链最多 2–4 镜，然后 `reset`。
7. 复制 `references/pilot-report-template.json` 为 `qa/pilot-report.json`。Pilot 必须人工批准：风格、身份、背景几何、道具归属、屏幕方向、动作衔接和声音节奏；report 恰好绑定三镜的 first frame、real clip、tail frame 及两条连续性关系。

`continue` 用尾帧；`reset` 从 Scene Root 重建；`cutaway` 用环境/道具插镜缓冲漂移。

## Phase 8 · 串行生成

Pilot 批准后才能批准 Batch gate。Batch approval 写入 `qa/batch-approval.json`，绑定当前 production-plan fingerprint 以及 Storyboard、Capability、Pilot 三个 artifact；任一依赖变化都必须重审。

- 每次只运行一个 `/imagine-video` 镜头任务；请求记录 sequence、started/completed time，区间不得重叠。
- 每镜成功后写 generation receipt：绑定 production-plan fingerprint、唯一请求 fingerprint、首帧、prompt、6/10 秒参数和输出 clip hash；无 receipt 的视频不能成为 `real_clip`。
- 成功后立即复制产物、计算 SHA-256、更新 lineage、提取尾帧并 QA。
- 前镜被重做时，所有以其尾帧为祖先的后镜标记 `invalidated`，不得沿用旧批准。
- 失败只影响当前镜及其后代，不重做无关场景。
- 不把 tail-frame chaining 描述为 native continuation。

## Phase 9 · 编辑与混音

1. 按 `edit` 区间裁切真实素材；不要直接全长相加。
2. **链间过渡**：同链连续镜头可 hard cut；跨链/跨场景默认 0.3–0.5s `xfade` 叠化或 match cut，剪辑参数写入 `edit.transition_in`。当前 `render_timeline.py` 只实现 hard cut，含叠化的时间线需先用 FFmpeg 手工构建并记录——renderer 支持前不得把这种时间线标成可自动复现。
3. 旁白 voiceover 整段铺轨，dialogue 已在各镜音轨内则保留，SFX/music 按 cue sheet 混入，最后做 loudness normalization。

```bash
python3 .grok/skills/story-to-video/scripts/mix_audio.py \
  video-projects/<slug>
```

它写入 `audio/mix/final.wav` 与可重放的 `audio/mix/render-manifest.json`。禁止用任意合格响度音轨替换。
4. 然后渲染真实时间线：

```bash
python3 .grok/skills/story-to-video/scripts/render_timeline.py \
  video-projects/<slug>
```

Renderer 会实际裁切每个 real clip、生成 `edited/` 素材、mux 音频，并写出包含所有输入/输出 SHA-256 的 `final/render-manifest.json`。Manifest 还必须绑定全部 approved cue，以及 production provider/voice 和获批音色样本；任一项漂移都会阻止 Final。

5. 低层 `stitch_clips.py` 只做兼容素材拼接；其 `--normalize` 会移除音频，禁止把该输出直接当作 final。

## Phase 10 · QA 与 Final Gate

先运行机械检查：

```bash
python3 .grok/skills/story-to-video/scripts/inspect_final.py \
  video-projects/<slug> --checked-by <reviewer>
```

它会实际测量并写入 hash-bound `qa/final-mechanical.json`：

- 完整解码、分辨率、fps/timebase、时长。
- 非静音 audio stream、48kHz/声道、A/V 时长差。
- 实际 integrated loudness 与 true peak（不是 JSON 自填值）。
- 黑帧/长冻结扫描。
- Render Manifest、real clips、edited clips 与 audio mix 的 lineage。

### Human QA

- 一个项目只有一种批准过的视觉媒介。
- 角色身份、年龄、服装、背景几何、光线、道具归属连续。
- 动作完成、屏幕方向和镜间连接合理。
- 旁白/对白可懂，音色与批准样本一致，音乐和 SFX 不盖住语言。
- 字幕与最终音频同步。

Mechanical pass 不能自动产生 Human approval。用户实际观看、试听后，才可复制 `references/final-human-report-template.json` 为 `qa/final-human.json`，绑定 final、audio mix、全部 real clips、consumed references 与获批音色样本；不得由执行 Agent 自行填写通过。随后再把 Final gate 绑定到最终视频 hash，并运行：

```bash
python3 .grok/skills/story-to-video/scripts/validate_project.py \
  video-projects/<slug> --mode final
```

Final validator 会重新探测媒体、重新测量响度与黑帧/冻结、重放 approved cues 的音频混合、核对 generation/tail/image-edit/render receipts，以及绑定 clip/reference/voice 的 Human report。PASS 表示本地声明、文件与用户 attestation 一致；没有 provider 签名时，不声称具备对抗恶意改写的来源证明。

## Animatic 边界

只有用户明确批准时，才可生成 animatic。它可以验证：镜头顺序、构图、粗略节奏、旁白进入点、音乐 cue 和字幕草案。

它不能验证：真实人物动作、脸/手运动稳定性、真实转场、最终视觉 fidelity、最终配音或最终混音。

Animatic 必须写入 `artifacts.animatic_clip`，永远不能写入 `artifacts.real_clip`，也不能满足 Final gate。

## 恢复与交付

交付报告必须列明：

- 当前通过和阻塞的 gate。
- Real video、animatic、audio preview、final 的独立路径和状态。
- 使用的 Style Profile、Reference Pack 和 Voice Provider 版本。
- 哪些产物是 preview，哪些具备发布条件。
- 第一项可恢复任务与 `resume_cursor`。

不得仅因为 FFmpeg 成功退出就宣称视频完成。
