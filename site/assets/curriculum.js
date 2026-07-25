/* Interactive curriculum — distilled from S01–S13. No need to read originals first. */
window.HE_CURRICULUM = {
  title: "Harness Engineering 交互课",
  tagline: "不先啃长文：先建立判断力，再按需回查资料库",
  modules: [
    {
      id: "M0",
      name: "开场：换脑子",
      goal: "搞清「该怪模型还是怪 harness」",
      color: "#4a7a72",
    },
    {
      id: "M1",
      name: "最小可用 Harness",
      goal: "能在自己仓库里搭第一层防护",
      color: "#5a7294",
    },
    {
      id: "M2",
      name: "长时任务不翻车",
      goal: "跨会话仍能推进，且不草草收工",
      color: "#7a6e94",
    },
    {
      id: "M3",
      name: "质量与角色",
      goal: "用前馈/反馈与做评分离管住产出",
      color: "#9a6b4a",
    },
    {
      id: "M4",
      name: "外环与进阶",
      goal: "理解 loop，知道何时拆脚手架、何时再读原文",
      color: "#9a8450",
    },
    {
      id: "M5",
      name: "运行时深挖（选修）",
      goal: "Inner harness：pi / Grok Build 怎么长循环",
      color: "#6e7680",
    },
  ],
  lessons: [
    {
      id: "L00",
      module: "M0",
      title: "别急着换更贵的模型",
      minutes: 8,
      takeaways: [
        "同一模型，换 harness，结果可以从「不可靠」跳到「可靠」",
        "失败时优先假设：环境/规则/验证有结构性缺陷",
        "工程师的工作正在变成：设计约束与反馈，而不是手写每一行",
      ],
      body: `## 故事（压缩版）

Anthropic 做过对照：同一句 prompt、同一个 Opus——**裸跑** 20 分钟花小钱，游戏核心跑不起来；配上 planner / generator / evaluator 的 harness，几小时花更多钱，但产品可用。

OpenAI 三人团队五个月、约百万行、~1500 PR：**人手不写业务代码**，只设计环境和反馈，让 Codex 执行。

## 你要带走的态度

遇到 agent「又犯傻」时，默认问句改成：

> **缺了什么能力？怎样写成 agent 既读得懂、又能被机器强制执行的东西？**

而不是：「再换一个更聪明的模型试试。」

模型当然重要；但在 2026 的工程现实里，**差距常常在 harness**。`,
      quiz: {
        type: "single",
        q: "Agent 把功能写完了但测试挂了、还引入新 bug。你的第一反应应该是？",
        options: [
          "立刻换更贵的模型",
          "把同样任务再 prompt 三遍碰运气",
          "归因到 harness 某层（规范/上下文/环境/验证/状态），修那一层再重跑",
          "认定 coding agent 不适合生产",
        ],
        answer: 2,
        explain:
          "诊断循环：执行 → 失败 → 定位层 → 修 harness → 再执行。换模型是成本最高且经常打错靶的选项。",
      },
    },
    {
      id: "L01",
      module: "M0",
      title: "公式：Agent = Model + Harness",
      minutes: 10,
      takeaways: [
        "Model = 推理；Harness = 模型之外的一切",
        "口诀：Prompt 决定怎么说话；Harness 决定怎么做事",
        "Harness ≈ 上下文 + 工具 + 约束 + 验证 + 纠正",
      ],
      body: `## 一张图记在心里

\`\`\`text
                    ┌─────────────────────────┐
   你设计的 Outer   │  AGENTS.md / lint / 测试 │
   Harness          │  hooks / 权限 / 交接文件  │
                    └───────────┬─────────────┘
                                │
                    ┌───────────▼─────────────┐
   厂商 Inner       │  query loop / 工具 / compact│
   Harness          │  沙箱 / 子 agent …        │
                    └───────────┬─────────────┘
                                │
                    ┌───────────▼─────────────┐
                    │         Model           │
                    └─────────────────────────┘
\`\`\`

你改不了模型权重，也很难改厂商内置 loop；**你能稳定投资的是外 harness**：仓库规则、验证命令、进度文件、评审角色。

## 演进一句话

软件工程 → 提示工程 → 上下文工程 → **Harness 工程** → Loop 工程  

层层包含：每一层扩大「工程师该操心的范围」。当模型差距变小，**竞争力外移到 harness**。`,
      quiz: {
        type: "single",
        q: "下面哪一项最属于「Harness」，而不是「Model」？",
        options: [
          "模型预训练学到的 Python 语法",
          "仓库里的 AGENTS.md + pytest 命令 + 禁止未测就合并的 hook",
          "模型参数量从 70B 升到更大",
          "温度 temperature=0.2",
        ],
        answer: 1,
        explain:
          "规则文件、验证、钩子都是模型外的约束与反馈。Temperature 是推理采样参数，更靠近模型调用配置，但也常被 harness 固定下来——本题最佳答案仍是仓库级工程设施。",
      },
    },
    {
      id: "L02",
      module: "M1",
      title: "五层防御：失败归因表",
      minutes: 12,
      takeaways: [
        "失败归因到五层之一，禁止笼统说「模型不行」",
        "五层：任务规范 / 上下文 / 执行环境 / 验证反馈 / 状态管理",
        "同一层反复失败 = harness 缺陷信号",
      ],
      body: `## 随身表

| 层 | 典型症状 | 你怎么修 |
| --- | --- | --- |
| **1 任务规范** | 瞎猜需求、做了别的功能 | 写清范围 + **可命令验证的完成标准** |
| **2 上下文供给** | 用错框架版本、无视团队约定 | 把约定写进仓库（地图式入口），别只活在 Slack |
| **3 执行环境** | 半天在装依赖、权限不够 | 修好 README/脚本/沙箱，别让 agent 烧窗口在环境上 |
| **4 验证反馈** | 「我觉得做完了」但一跑就挂 | 测试/lint/类型检查/E2E **进入完成定义** |
| **5 状态管理** | 新会话重头探索、半成品无交接 | 进度文件、git、干净收尾 |

## 诊断循环（请背）

执行 → 观察失败 → **定位到层** → 修补该层 → 再执行  

几轮下来，你的 harness 变强，agent「突然变聪明」——其实是环境变了。`,
      quiz: {
        type: "scenario",
        q: "Agent 声称用户搜索 API 做完了。你一跑：端点 500；日志显示用了 SQLAlchemy 1.x，而项目全是 2.0。主要归因哪一层？",
        options: [
          "1 任务规范（没说要搜索）",
          "2 上下文供给（技术栈约定不可见）",
          "3 执行环境（Python 没装好）",
          "5 状态管理（跨会话丢了）",
        ],
        answer: 1,
        explain:
          "约定只在人脑子里/旧 Slack 里 → 上下文供给失败。同时验证层也薄弱（没有跑测就宣称完成），但根因首先是隐性约定未写入仓库。",
      },
    },
    {
      id: "L03",
      module: "M1",
      title: "完成定义（DoD）：别让 agent 自己编「做完了」",
      minutes: 10,
      takeaways: [
        "没有显式 DoD，agent 会发明一个对自己友好的「完成」",
        "DoD 必须是可命令验证的条件列表",
        "验证缺口 = 自称完成 − 独立验证通过",
      ],
      body: `## 坏 vs 好

**坏：**「加个搜索功能。」

**好：**

\`\`\`text
完成标准：
- 新增 GET /api/search?q=
- 默认分页 20，返回含高亮片段
- pytest tests/api/search* 全绿
- mypy --strict 通过
\`\`\`

## 为什么这比「写更好的 prompt」更狠

DoD 把「对不对」从模型的自我感觉，变成**外部可重复的检查**。  
这就是后文「Sensors / Evaluator」的种子：先有可测的完成，才谈得上自动化裁判。

## 小练习（心里做）

把你最近一次交给 agent 的任务，改写成 3–5 条可敲命令验证的 DoD。若写不出来——任务本身还没想清楚。`,
      quiz: {
        type: "single",
        q: "哪一项最像合格的 DoD？",
        options: [
          "代码要优雅、符合最佳实践",
          "尽量覆盖边界情况",
          "\`npm test && npm run lint\` 退出码为 0，且 UI 关键流用例按 steps.md 手工点通",
          "完成后告诉我一声",
        ],
        answer: 2,
        explain: "可执行、可重复、可独立于 agent 自我感觉。前两项太虚；最后一项零验证。",
      },
    },
    {
      id: "L04",
      module: "M1",
      title: "AGENTS.md：地图，不是百科全书",
      minutes: 12,
      takeaways: [
        "巨型指令文件会：占上下文、无法维护、无法机械校验",
        "约 100 行入口 + 指向 docs/ 深层真相",
        "不在仓库里的东西，对 agent 等于不存在（SoR）",
      ],
      body: `## 仓库即 System of Record

Slack、脑内约定、过期 Google Doc → agent 看不见。  
**要生效的规范必须版本化进仓库。**

## 地图结构（抄作业）

\`\`\`text
AGENTS.md          ← 短：怎么 dig、验证命令、禁忌、深链
docs/
  ARCHITECTURE.md
  design-docs/
  product-specs/
  …
\`\`\`

AGENTS.md 里写：

1. 技术栈与版本（防猜错）
2. **一条**默认验证命令
3. 「改 X 前先读 Y」的指针
4. 明确禁止（例如：禁止为让测试绿而删断言）

## Hashimoto 习惯

Agent 每犯一次错 → **永久**写进 AGENTS.md 或写成脚本工具。  
文件里每一行最好都能追溯到一次真实失败。`,
      quiz: {
        type: "single",
        q: "OpenAI 团队为什么放弃「一个巨大的 AGENTS.md」？",
        options: [
          "因为模型读不懂长文件",
          "上下文挤占、规则互相淹没、立刻腐烂、难以机械校验",
          "AGENTS.md 已被淘汰，应只用 CLAUDE.md",
          "法律不允许长文件",
        ],
        answer: 1,
        explain: "四大死因：稀缺上下文、过载变无效、腐烂、难验证。解决办法是目录页 + 结构化 docs。",
      },
    },
    {
      id: "L05",
      module: "M1",
      title: "关卡：给你一次完整诊断",
      minutes: 10,
      takeaways: [
        "能把混杂症状拆到层",
        "能提出「最小 harness 补丁」而不空谈",
      ],
      body: `## 情景

中等 FastAPI 项目。你说：「在 /api/v2/users 下加偏好设置端点。」

Agent 结果：

- 花了很多轮在\`ls\`/\`find\` 探索结构  
- 写出的错误处理风格与仓库不一致  
- 宣称完成；你一跑：运行时错误  
- 第二天新会话又从头探索  

下面测验会考你：主因层 + 最小补丁组合。`,
      quiz: {
        type: "single",
        q: "最小有效补丁组合是？",
        options: [
          "只换 Claude Opus 最新版",
          "AGENTS.md（架构+版本）+ 显式验证命令 + 三条 DoD；并要求会话结束写进度备注",
          "把整本公司 Wiki 贴进 prompt",
          "禁止 agent 使用 shell",
        ],
        answer: 1,
        explain:
          "同时打到上下文(2)、验证(4)、状态(5)。这正是 WalkingLabs / 本仓 E01 的「最小 harness」假设。",
      },
    },
    {
      id: "L06",
      module: "M2",
      title: "长时任务的两种死法",
      minutes: 10,
      takeaways: [
        "死法 A：一次想做完 → 上下文中途耗尽 → 半成品",
        "死法 B：看到有进展 → 过早宣告整项目完成",
        "解药：增量 + 外部进度账本（feature list）",
      ],
      body: `## 换班隐喻

每个新会话像新来的工程师：**不记得上一班**。  
只靠 compaction（摘要续跑）往往不够——摘要会丢关键细节，有的模型还有 **context anxiety**（预感窗口将满就草草收尾）。

## 两剂药

1. **Incremental**：一次只做一个可测功能  
2. **External ledger**：JSON feature list（初始全 \`passes: false\`），只允许改 passes，禁止删测条  

会话结束留下：**git commit + 进度文件**，状态要「像能合进 main」。`,
      quiz: {
        type: "single",
        q: "Agent 做了一半支付流程，上下文满了。下一会话最好怎么开始？",
        options: [
          "直接说「继续」并假设它记得一切",
          "读 progress + git log + feature list，先冒烟再选下一项未完成功能",
          "新开一个更大上下文的模型从头重写",
          "删掉半成品以免干扰",
        ],
        answer: 1,
        explain: "Anthropic 长时 harness 的标准起手：定位 → 冒烟修坏 → 再增量。",
      },
    },
    {
      id: "L07",
      module: "M2",
      title: "Initializer + Coding：两种角色",
      minutes: 10,
      takeaways: [
        "首会话用 Initializer 铺轨道，其后用 Coding 推一步",
        "init.sh / progress / feature list / 初始 commit 是交接件",
        "JSON 进度比 Markdown 更不易被模型乱动",
      ],
      body: `## 分工

| 角色 | 何时 | 产出 |
| --- | --- | --- |
| **Initializer** | 仅第一次 | \`init.sh\`、\`feature_list.json\`、\`progress.txt\`、基线 commit |
| **Coding** | 之后每次 | 读账本 → 冒烟 → 做一项 → 测过才改 passes → commit + 写进度 |

## 设计直觉

Initializer 把「整张地图」钉在磁盘上；Coding 只负责**走一步并保持营地整洁**。  
人也可以扮演 Initializer：你手写 feature list，再让 agent 当 Coding。`,
      quiz: {
        type: "single",
        q: "为什么 feature list 常用 JSON 且禁止删除条目？",
        options: [
          "JSON 比 Markdown 更省 token",
          "降低模型「为了看起来完成而删掉难点」的作弊空间",
          "JSON 能被浏览器直接打开玩",
          "Anthropic API 只接受 JSON",
        ],
        answer: 1,
        explain: "账本完整性 > 格式偏好。删条目 = 伪造进度。",
      },
    },
    {
      id: "L08",
      module: "M2",
      title: "验证：单元绿了 ≠ 人能用",
      minutes: 10,
      takeaways: [
        "模型常：写码 + 偶发 curl/单测 → 标完成；E2E 用人路径才暴露真相",
        "浏览器/自动化工具是 harness 的传感器",
        "「验证缺口」要专门测量",
      ],
      body: `## 现象

Agent 对「自己的代码看起来对」过度自信。  
没有**像真人点一遍**的要求时，核心功能坏了也能理直气壮说 done。

## 做法

- DoD 里写明：启动服务 + 关键路径（或 Playwright 脚本）  
- 会话开始先跑冒烟，**坏了先修再开新功能**  
- 统计：5 个任务里有几次「自称完成但独立验证失败」→ 你的验证缺口  

后面模块会把「自评偏松」升级成：**换一个专门挑剔的 Evaluator**。`,
      quiz: {
        type: "single",
        q: "降低验证缺口，最有效的一步是？",
        options: [
          "在 prompt 里写「请务必认真」",
          "把可执行验证（测试/E2E）写进 DoD，并在退出前强制跑",
          "提高 temperature 增加创造力",
          "每次人工 code review 替代一切自动化",
        ],
        answer: 1,
        explain: "LangChain 提分实验也强调：模型不自然进入 build-verify，需要提示 + middleware 拦截退出前验证。",
      },
    },
    {
      id: "L09",
      module: "M3",
      title: "Guides 与 Sensors：前馈 / 反馈",
      minutes: 12,
      takeaways: [
        "Guides：行动前塑造（规则、Skills、示例）",
        "Sensors：行动后纠偏（lint、测试、review agent）",
        "计算型 sensor 宜每改必跑；推理型（LLM judge）按成本右移",
      ],
      body: `## Fowler 外 harness 目标

1. 提高「一次做对」的概率（Guides）  
2. 在人看见之前尽量自纠（Sensors）  

## 两类执行

| | Computational | Inferential |
| --- | --- | --- |
| 本质 | 确定性、快 | 语义判断、贵、非确定 |
| 例 | eslint、类型检查、ArchUnit | AGENTS 约定、AI review |

**Keep quality left：**便宜检查尽量靠前；贵检查放集成后。  
另有「健康传感器」扫长期漂移（死代码、坏模式复制）——即熵的垃圾回收。`,
      quiz: {
        type: "single",
        q: "自定义 linter 报错且内嵌「请改为调用 X API」——这主要是？",
        options: [
          "纯 Guides，没有反馈",
          "Computational Sensor，且错误信息对 LLM 友好（正向 prompt injection）",
          "只能给人看，对 agent 无效",
          "属于模型微调",
        ],
        answer: 1,
        explain: "机械反馈 + 可执行修复指令，是 OpenAI「机械化执行」的精髓。",
      },
    },
    {
      id: "L10",
      module: "M3",
      title: "做的人 ≠ 评的人",
      minutes: 12,
      takeaways: [
        "自评偏松是默认；独立 Evaluator 更好调教",
        "Sprint contract：开工前谈妥「何谓完成、如何测」",
        "Evaluator 不是永远开着——任务在模型能力边界外才值成本",
      ],
      body: `## GAN 直觉

Generator 生成；Evaluator 按**可打分准则**找茬；反馈回去再迭代。  
主观设计可用准则（原创性、工艺…）；软件则用合同条款 + Playwright 真点。

## Sprint contract

规格故意留在高层时，用合同桥接「用户故事 → 可测行为」。  
双方谈拢再写码——减少返工与假完成。

## 随模型拆脚手架

Opus 变强后可去掉过细的 sprint 切分；但 **Planner（防 under-scope）** 与 **边界外的 QA** 往往仍值钱。  
原则：**每个组件编码了「模型自己做不到」的假设——假设过期就拆掉。**`,
      quiz: {
        type: "single",
        q: "新模型发布后，对现有 harness 正确态度是？",
        options: [
          "原样冻结，永远不改",
          "全部推倒重写",
          "逐件拆除不再承重的部分，并在新能力边界上补结构",
          "只改系统提示里的模型名字",
        ],
        answer: 2,
        explain: "Anthropic long-running apps 的核心运维智慧：边界外移，组合空间不消失。",
      },
    },
    {
      id: "L11",
      module: "M3",
      title: "吞吐、合并哲学与熵",
      minutes: 10,
      takeaways: [
        "Agent 吞吐高时：等待成本 > 纠错成本 → 短 PR、快合并",
        "Agent 会复制仓库里的坏模式 → 需要 GC（黄金规则 + 扫描）",
        "可读性：偏「无聊稳定」技术、worktree 可启动、日志对 agent 可读",
      ],
      body: `## 合并哲学转向

人写代码时「多等一会审」常划算；  
agent 狂推 PR 时，**卡住等待**往往更贵——用强自动化评审 +  mechanized gates，人类抽查。

## 熵 = 高息贷款

不治理，坏模式会被复制放大。对策：

- 黄金规则进仓库  
- 质量分 / 后台扫描 / 重构 PR  
- lint 守边界  

## 应用可读性

让 agent 能自己开 UI、查日志、跑指标（每 worktree 一套），人的 QA 瓶颈才能下移。`,
      quiz: {
        type: "single",
        q: "「熵管理 / 垃圾回收」在 harness 语境主要指？",
        options: [
          "给 Python 开 GC 调优",
          "防止并清理 agent 复制扩散的坏模式与文档腐烂",
          "删除所有旧 git 历史",
          "压缩模型权重",
        ],
        answer: 1,
        explain: "OpenAI / Fowler：把漂移当成系统问题来扫，而不是道德谴责。",
      },
    },
    {
      id: "L12",
      module: "M4",
      title: "两种 Loop：别混了",
      minutes: 12,
      takeaways: [
        "Agent loop：模型↔工具直到自己说 done",
        "Harness loop：外环决定是否真做完（续跑/换会话/换机器）",
        "Ralph = 最粗暴有效的外环原型：while + 磁盘状态 + 每轮一项",
      ],
      body: `## 对照

| | Agent loop | Harness loop |
| --- | --- | --- |
| 谁驱动 | 模型 | 脚本/hooks/编排器 |
| 结束信号 | 模型说完成 | 测试绿 / 清单清空 / 契约通过 |
| 风险 | 假完成 | 放大烂品味、成本失控、理解外包 |

## Ralph 精髓（可记）

每轮**干净上下文** + 只做一项 + 状态在文件里 + 测试当 backpressure。  
OpenAI 的 agent-to-agent 评审环也被描述为 Ralph 变体。

## Ronacher 冷水（必读态度）

外环很强，但会放大「局部打补丁、弱不变量」。  
适合：移植、扫描、短命实验、可机械验证的变换。  
**深爱且需长期理解的核心代码**——保持人在判断链上。`,
      quiz: {
        type: "single",
        q: "模型已经输出「我做完了」，但测试仍红，外环又塞回同一任务——这是？",
        options: [
          "Agent loop 内部的正常一步",
          "Harness loop：不采信模型的 done，用外部信号续跑",
          "非法操作",
          "只有 RL 训练才做得到",
        ],
        answer: 1,
        explain: "外环的存在意义就是：完成权不交给模型的自我感觉。",
      },
    },
    {
      id: "L13",
      module: "M4",
      title: "毕业关：你的行动清单",
      minutes: 15,
      takeaways: [
        "先落地最小 harness，再谈多代理与外环",
        "用本仓实验 E01 验证「有无 harness」差距",
        "原文资料库变成「按需深挖」，不再是唯一入口",
      ],
      body: `## 建议你本周就做的 5 件事

1. **选一个真实小仓库**，写 ~80 行地图式 \`AGENTS.md\` + 一条验证命令  
2. **把一个真实任务改成 DoD**（3–5 条可跑命令）  
3. **跑一次对照**：无 harness vs 有 harness（本仓 E01）  
4. **建一个 \`progress.md\` 或 JSON 清单**，强制一次一项  
5. **记诊断日志**：失败 → 五层之一 → 补丁  

## 何时再去读原文？

| 你卡住的点 | 去哪 |
| --- | --- |
| 仓库规范 / 机械化 | S08 OpenAI、S09 Hashimoto |
| 长时交接 | S11 → S04 |
| Guides/Sensors 理论 | S10 Fowler |
| 只改 harness 涨分证据 | S12 LangChain |
| 外环哲学与警惕 | S13 |
| 系统教材补洞 | S07 第 1/5 章 |
| RSI 自我改进 | S03（选修） |

## 最后一句

> **你不需要先读完所有资料才能开始。**  
> 你需要的是可执行的判断力；资料库是字典，课程是语法。`,
      quiz: {
        type: "single",
        q: "学完本课，最符合「由浅入深」的下一步是？",
        options: [
          "立刻实现 Meta-Harness 论文",
          "先跑 E01 最小对照，再按卡点回查资料库",
          "同时开 10 个 Ralph 环 24 小时",
          "放弃手工规范，全交给模型自觉",
        ],
        answer: 1,
        explain: "课程设计的闭环：互动课建立判断 → 实验证实 → 原文按需。跳过实验直接上研究栈，容易空转。",
      },
    },
    {
      id: "L14",
      module: "M4",
      title: "选修：自我改进阶梯一张图",
      minutes: 8,
      optional: true,
      takeaways: [
        "优化对象：提示 → 上下文 → 工作流 → harness 代码 → 优化器",
        "弱模型上递归改 harness 可能负提升",
        "可编辑表面之外必须有权限与安全",
      ],
      body: `## 阶梯（Weng）

\`\`\`text
提示词
  → 结构化上下文（ACE playbook）
  → 工作流搜索（ADAS / AFlow）
  → 改 harness 代码（Meta-Harness / Self-Harness）
  → 改「改进器」本身（STOP）
\`\`\`

## 务实立场

方向上，模型会慢慢「吃掉」部分 harness；  
节奏上，**今天模型做不稳的，仍要 harness 兜住**。  
等你 M0–M3 的肌肉记忆有了，再读 S03 不迟。`,
      quiz: {
        type: "single",
        q: "STOP 实验的警示是？",
        options: [
          "所有模型都能靠递归改进 harness 变强",
          "强模型上可能提升，弱模型上递归结构反而可能变差",
          "必须禁止一切 harness",
          "只对图像模型成立",
        ],
        answer: 1,
        explain: "Harness 放大能力，不能替代能力。",
      },
    },
    {
      id: "L15",
      module: "M5",
      title: "选修：运行时解剖轨道（pi / Grok）",
      minutes: 12,
      optional: true,
      takeaways: [
        "Outer harness（本课 M1–M3）≠ Inner runtime（厂商/开源 agent 怎么跑 loop）",
        "pi-book：运行时设计决策；Grok Wiki：易读全景；Grok 书：file:line 深挖",
        "先建立外 harness 判断力，再读源码解剖，否则容易只看热闹",
      ],
      body: `## 别人已经整理好的「第二课堂」

社区把 **agent 运行时 / 终端 coding agent** 做成了可读的书与 Wiki——正好补上本仓课程较少展开的 **Inner harness**：

| ID | 资源 | 适合 |
| --- | --- | --- |
| **S16** | [grok-build-wiki](https://linearuncle.github.io/grok-build-wiki/#/) | 大白话 + 图，先建立画面 |
| **S15** | [Grok Build 源码书](https://zhanghandong.github.io/grok-build/) | 生产级全栈 + codex 对照 + file:line |
| **S14** | [pi-book](https://zhanghandong.github.io/pi-book/) | 「runtime ≠ 调用库」、无状态 agentLoop、洋葱分层 |

## 怎么接在本课后面

\`\`\`text
本仓 M0–M4（外 harness 判断力）
    → L12 分清 Agent loop / Harness loop
    → S16 读览（架构三层、一轮对话、compaction）
    → S15 第 3 章 Actor（锚点）→ 按角色选 A/B/C/D 路径
    → S14 对照：pi 为何 loop 无状态、为何可不内建 sub-agent
\`\`\`

## 别搞混的两层

| Outer（你仓库侧） | Inner（产品/runtime） |
| --- | --- |
| AGENTS.md、DoD、lint、feature list | agentLoop、compact、工具管道、TUI |
| 本仓交互课主战场 | S14–S16 主战场 |

两边都是 harness；**你每天能改的多半是 Outer**。读 Inner 是为了：知道厂商已经兜住什么、你的外环还该补什么。`,
      quiz: {
        type: "single",
        q: "读完本仓课程后，想快速看懂「一轮对话在 Grok Build 里怎么流」，优先打开？",
        options: [
          "直接啃 Meta-Harness 论文",
          "S16 Wiki 的架构/一轮对话页，再按需进 S15",
          "只背 AGENTS.md 模板",
          "先 fine-tune 自己的模型",
        ],
        answer: 1,
        explain: "Wiki 是易读入口；源码书提供可核对的深度；都排在外 harness 课之后。",
      },
    },
  ],
};
