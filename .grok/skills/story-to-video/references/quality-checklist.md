# Story-to-Video v2 QA Checklist

## 1. Audio First

- [ ] `audio/audio-brief.json` 存在，且明确 `audio_required`
- [ ] 用户已试听并批准具体音色样本，而不只是文字描述
- [ ] 音色样本绑定 path、SHA-256、provider、voice 与 preview/production 阶段
- [ ] Preview TTS 与 production voice provider 明确区分；Batch 使用的 provider/voice 与获批 production 样本一致
- [ ] 旁白、对白、SFX、音乐均进入 cue sheet 且类型标注正确
- [ ] narration 为视频模型 + 无人物空镜整段生成的连续 voiceover，不写进角色画面提示词，不逐镜分段
- [ ] dialogue 才写进对应镜头提示词，并注明角色与台词
- [ ] 系统 TTS 仅作临时占位，未进入 review/final 版本
- [ ] 字幕时间码来自最终声音/编辑时间线，不来自固定 6 秒网格
- [ ] 音频素材来源与授权状态已记录

## 2. Style Lock

- [ ] 风格允许用户自由描述，不被硬编码为单一类别
- [ ] 项目只有一个批准的 `style_profile`
- [ ] Master Style Frame 只负责媒介、渲染、色彩与光线
- [ ] Master Style Frame 已绑定 version 和 SHA-256
- [ ] 未出现未经批准的 3D、真人、2D 或其他媒介切换
- [ ] 风格改动已使 Reference、Storyboard、Pilot、Batch、Final gate 失效

## 3. Reference Pack

- [ ] Style、Identity、Scene Root、Wardrobe、Prop 分开保存
- [ ] 没有用一张群像同时充当多个人物身份和整个背景
- [ ] 每个 reference 有 id、type、version、SHA-256、source、license 与 approval
- [ ] 每个镜头声明自己消费的 reference id/version/hash
- [ ] 每镜恰好 required 一个 Master Style、一个匹配地点的 Scene Root，并为每个出场角色 required 一个 Identity
- [ ] Scene Root 固定背景几何、空间关系、时间和主光方向
- [ ] Hero Prop 的形状、颜色和归属已锁定

## 4. Storyboard 与时间线

- [ ] 每镜只有一个叙事节拍和一个主要动作
- [ ] `generation.duration_seconds` 只能为 6 或 10
- [ ] `source_in < source_out <= generation duration`
- [ ] `timeline_duration = timeline_end - timeline_start`
- [ ] 当前 renderer 只允许 playback rate = 1.0；其他倍速在 Batch 前被拒绝
- [ ] 转场 overlap 与相邻镜头时间线一致，没有空洞或三镜意外重叠
- [ ] 总时间来自最大 `timeline_end`，不是简单相加生成时长
- [ ] 跨链/跨场景有明确过渡设计：xfade 叠化、match cut 或过渡镜，无无理由硬切
- [ ] 有声 animatic 只批准顺序、构图、节奏和 audio timing

## 5. Approval Integrity

- [ ] 每个 gate 的批准绑定 artifact path/version/SHA-256
- [ ] 批准记录包含 decision、审批者与时间；执行 Agent 未在无用户确认时自批
- [ ] `local_unsigned` 只作为漂移检测；高对抗项目使用外部只读或签名审批
- [ ] rejected/revoked 记录未被误当 approved
- [ ] Artifact hash 改变后旧批准失效
- [ ] Storyboard/Batch report 的 production-plan fingerprint 与当前 shotlist 一致
- [ ] 上游 Style/Reference/Audio/Timeline 改动已失效所有相关后代

## 6. Video Capability Preflight

- [ ] 视频工作流只调用官方 `/imagine-video`，不暴露或重复实现其内部视频工具
- [ ] `/imagine-video` 没有越权重写 approved shot plan、Style 或 References
- [ ] Workflow receipt 记录输入分镜图、描述、目标时长/分辨率与输出
- [ ] duration 为 6/10，resolution 为 480p/720p
- [ ] `max_concurrency = 1`
- [ ] 能力测试只发一个已批准的 6 秒 Pilot 请求
- [ ] Preflight report 绑定唯一 succeeded fingerprint、输入首帧和真实输出 clip 的 path/SHA-256
- [ ] Fingerprint 由 tool + image SHA + normalized prompt + duration + resolution 确定性计算
- [ ] ZDR `output.upload_url` 等非重试 blocker 会立即停止 batch
- [ ] 429 会暂停队列并记录 resume cursor
- [ ] timeout/transport unknown outcome 不会自动重试
- [ ] 相同 request fingerprint 默认不会重复生成或重复计费

## 7. Shot Chaining Pilot

- [ ] 先完成连续性风险最高的三镜 Pilot
- [ ] `continue` 镜头的 predecessor 和 source end frame 可追溯
- [ ] Tail frame 由 `extract_tail.py` 提取，manifest 绑定 source clip/timestamp/file hash/pixel hash，并可重放
- [ ] `continue` 的 `/imagine-video` workflow receipt 绑定 predecessor tail、approved storyboard、全部 references、描述与输出 hash
- [ ] Tail-frame chaining 明确标注为非原生 continuation
- [ ] 每条 chain 只有 2–4 镜；超过后从 Scene Root reset
- [ ] 祖先重做后，所有后代标记 invalidated
- [ ] Pilot report 恰好绑定连续三镜的 generation receipt、first frame、real clip、tail extraction manifest，且与 shotlist 一致
- [ ] Pilot 人工检查身份、背景几何、道具归属、屏幕方向、动作衔接与声音节奏

## 8. Real Clip Mechanical QA

- [ ] 每镜有唯一 succeeded API request 与 generation receipt，输入首帧、prompt、参数和输出 clip hash 一致
- [ ] 视频请求 sequence/timestamp 不重叠，符合 single-flight
- [ ] 文件存在且 SHA-256 与 lineage 一致
- [ ] 可完整解码
- [ ] 分辨率、codec、pixel format、fps/timebase 符合项目
- [ ] 实际生成时长在容差内
- [ ] 编辑区间合法
- [ ] 无意外黑帧、过长重复帧、缺片或损坏
- [ ] Animatic 路径未写入 `artifacts.real_clip`

## 9. Human Visual QA

- [ ] 角色身份、年龄、脸、体型与 Identity Reference 一致
- [ ] 视觉媒介与 Style Profile 一致
- [ ] 背景空间与 Scene Root 一致
- [ ] Wardrobe 和 Hero Prop 跨镜连续
- [ ] 动作、眼线、轴线、进出方向和镜间衔接合理
- [ ] 人脸、手、肢体、服装和道具没有不可接受的漂移
- [ ] 没有意外文字、水印或超出内容尺度的表现

## 10. Audio Mechanical QA

- [ ] `final_requires_audio=true` 时 final 存在非静音 audio stream
- [ ] sample rate、channels、codec 符合项目
- [ ] A/V 时长差在容差内
- [ ] 没有整段意外静音或削波
- [ ] Audio Render Manifest 完整绑定 cue/时间/gain/filter graph，validator 重放后 PCM 一致
- [ ] Integrated loudness 与 true peak 在项目容差内
- [ ] 字幕轨或 sidecar 文件存在且时间范围合法

## 11. Human Audio QA

- [ ] 旁白/对白可懂，术语和人名发音正确
- [ ] 音色符合批准样本，跨句稳定
- [ ] 音乐和 SFX 不遮盖语言
- [ ] 情绪、停顿、节奏与叙事相符
- [ ] 字幕与最终语言音轨同步
- [ ] Preview voice 没有被误称为 production voice

## 12. Final Gate

- [ ] 所有 required references 当前有效且授权可用
- [ ] 所有真实 clips 与 edited clips 存在
- [ ] Animatic approval 没有越权批准真实动作或最终视觉
- [ ] Mechanical report 固定检查集合完整，Final validator 会再次执行黑帧/冻结扫描
- [ ] Human report 绑定 final/audio/clip/reference/voice sample，且来自用户实际观看与试听
- [ ] Mechanical QA 与 Human Visual/Audio QA 均通过
- [ ] Final 文件同时有 video/audio stream，并可完整播放
- [ ] `shotlist.json` 与磁盘产物一致
- [ ] Render Manifest 绑定全部 approved cue、production provider/voice 和获批音色样本
- [ ] 交付报告明确 preview、blocked 与 publishable 产物
