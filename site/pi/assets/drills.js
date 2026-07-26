/**
 * Question-driven drills for modules 01–13.
 * Types: mcq | multi | order
 * Goal: predict first, then unlock code evidence.
 */
window.PI_DRILLS = {
  loop: {
    scenario:
      "用户说：把 a.ts 里的 foo 改成 bar。模型先 read，再 edit，再口头确认完成。",
    goal: "先猜：这次 run 里有几个 turn？tool 结果写到哪里？失败时会发生什么？",
    unlockAfter: 2,
    items: [
      {
        id: "turns",
        type: "mcq",
        prompt: "上面场景最少需要几个 turn？（turn = 一次调模型 + 本轮 tools）",
        options: [
          { id: "a", text: "1 个 turn：一次模型调用就读完、改完、答完", correct: false },
          { id: "b", text: "2 个 turn：第一轮工具，第二轮答", correct: false },
          {
            id: "c",
            text: "至少 3 个 turn：read → edit → 最终文字回答（每轮工具后会再开一轮）",
            correct: true,
          },
          { id: "d", text: "0 个 turn：工具不占用 turn", correct: false },
        ],
        explain:
          "有 toolCall 就会执行并回灌，然后自动再开 turn。read 一轮、edit 一轮、最后无 tool 的回答一轮，至少 3。",
      },
      {
        id: "order",
        type: "order",
        prompt: "排出「有 tool」时的正确事件/消息顺序（点选项按顺序入队）：",
        items: [
          { id: "asst", text: "assistant 含 toolCall" },
          { id: "exec", text: "tool 执行（start/end）" },
          { id: "result", text: "toolResult 写入 transcript" },
          { id: "next", text: "自动下一 turn / 再调模型" },
        ],
        correct: ["asst", "exec", "result", "next"],
        explain:
          "模型只提议；harness 执行；结果必须进账本，下一轮模型才看得到。",
      },
      {
        id: "error",
        type: "mcq",
        prompt: "Provider 流式中途 error/aborted 时，好 harness 应该怎样？",
        options: [
          { id: "a", text: "直接 throw，UI 卡在 streaming 也没关系", correct: false },
          {
            id: "b",
            text: "尽量补齐 turn_end / agent_end，用 stopReason 标失败",
            correct: true,
          },
          { id: "c", text: "假装成功，写一条空 assistant", correct: false },
          { id: "d", text: "只记 log，不改消息序列", correct: false },
        ],
        explain:
          "失败也是生命周期的一部分。完整事件序列比「程序没崩」更重要。",
      },
    ],
  },

  tools: {
    scenario:
      "模型在同一 assistant 里提出 read 一个不存在的路径，以及 bash 跑测试。",
    goal: "谁执行工具？失败怎么回灌？parallel 下顺序会怎样？",
    unlockAfter: 2,
    items: [
      {
        id: "who",
        type: "mcq",
        prompt: "谁真正改磁盘 / 跑 shell？",
        options: [
          { id: "a", text: "模型在生成 token 时就执行了", correct: false },
          { id: "b", text: "Harness：校验 →（可选 hook）→ 执行 → toolResult", correct: true },
          { id: "c", text: "TUI 渲染层代劳", correct: false },
          { id: "d", text: "Session 存储层", correct: false },
        ],
        explain: "toolCall 是意图；执行语义是 harness 的核心职责。",
      },
      {
        id: "fail",
        type: "mcq",
        prompt: "read 失败（路径不存在）后，模型下一轮为什么还能「知道」？",
        options: [
          { id: "a", text: "因为 stderr 会自动进 system prompt", correct: false },
          {
            id: "b",
            text: "因为产生了 toolResult（含错误）并写进 transcript",
            correct: true,
          },
          { id: "c", text: "因为 UI 红字会传给模型", correct: false },
          { id: "d", text: "失败就停止，模型不会再被调用", correct: false },
        ],
        explain: "成功或失败都必须变成 toolResult；不能静默丢弃。",
      },
      {
        id: "parallel",
        type: "mcq",
        prompt: "parallel 执行时，哪条更正确？",
        options: [
          {
            id: "a",
            text: "execution_end 顺序可以按完成先后；写入 transcript 仍应按源顺序",
            correct: true,
          },
          { id: "b", text: "完成谁先写谁，模型上下文顺序无所谓", correct: false },
          { id: "c", text: "parallel 时不能有 hook", correct: false },
          { id: "d", text: "任一失败就丢弃整批已成功结果", correct: false },
        ],
        explain: "并发的是执行；账本顺序仍应对齐 assistant 里的 toolCall 顺序。",
      },
    ],
  },

  messages: {
    scenario:
      "Session 里有一条 UI 通知自定义消息，还有真正的 user/assistant/toolResult。",
    goal: "模型请求里应该看到什么？两道闸门各干什么？",
    unlockAfter: 2,
    items: [
      {
        id: "roles",
        type: "mcq",
        prompt: "进 Provider 的消息通常应是？",
        options: [
          { id: "a", text: "Session 里每一条 entry 原样 dump", correct: false },
          {
            id: "b",
            text: "经 transform / convert 后的 user · assistant · toolResult（及等价物）",
            correct: true,
          },
          { id: "c", text: "只有 system 和 user", correct: false },
          { id: "d", text: "只有最后一条 user", correct: false },
        ],
        explain: "应用账本可以丰富；模型上下文必须干净、可投影。",
      },
      {
        id: "gates",
        type: "order",
        prompt: "调模型前两道闸门的正确顺序：",
        items: [
          { id: "t", text: "transformContext（剪裁/注入，仍是 AgentMessage）" },
          { id: "c", text: "convertToLlm（过滤 UI-only，变成 LLM Message）" },
          { id: "s", text: "stream / complete 调用 Provider" },
        ],
        correct: ["t", "c", "s"],
        explain: "先整理应用消息，再转换成厂商协议消息，最后才请求。",
      },
      {
        id: "ui",
        type: "mcq",
        prompt: "UI-only 通知进模型请求会怎样？",
        options: [
          { id: "a", text: "模型更聪明，因为信息更多", correct: false },
          {
            id: "b",
            text: "污染上下文、浪费 token，还可能让模型误解协议",
            correct: true,
          },
          { id: "c", text: "自动变成 toolResult", correct: false },
          { id: "d", text: "只影响 TUI，不影响请求", correct: false },
        ],
        explain: "convertToLlm 必须滤掉或改写；闸门失败应安全降级，不要 throw 死 loop。",
      },
    ],
  },

  session: {
    scenario: "用户 fork 到新分支聊了两轮，又切回旧 leaf。",
    goal: "会话是树还是数组？buildContext 从哪来？",
    unlockAfter: 2,
    items: [
      {
        id: "tree",
        type: "mcq",
        prompt: "Pi harness Session 的核心语义是？",
        options: [
          { id: "a", text: "扁平消息数组 + 覆盖写", correct: false },
          {
            id: "b",
            text: "entry 树 + leaf 指针；buildContext 沿 leaf 回溯（可遇 compaction）",
            correct: true,
          },
          { id: "c", text: "只存最后一轮", correct: false },
          { id: "d", text: "只存 SQLite 物化视图", correct: false },
        ],
        explain: "可分支、可恢复靠的是树语义；存储后端可换。",
      },
      {
        id: "switch",
        type: "mcq",
        prompt: "切回旧 leaf 后，下一次 buildContext 应包含？",
        options: [
          { id: "a", text: "两个分支全部消息混在一起", correct: false },
          {
            id: "b",
            text: "当前 leaf 路径上的 entry（含投影），不含另一支未合并历史",
            correct: true,
          },
          { id: "c", text: "只有 system", correct: false },
          { id: "d", text: "只有新分支", correct: false },
        ],
        explain: "context 来自路径 + 投影，不是全表 dump。",
      },
      {
        id: "backend",
        type: "mcq",
        prompt: "Memory / JSONL / SQLite 三者关系？",
        options: [
          { id: "a", text: "三种不同 Session 语义", correct: false },
          {
            id: "b",
            text: "同一 Session 语义的不同存储后端",
            correct: true,
          },
          { id: "c", text: "只有 SQLite 能 branch", correct: false },
          { id: "d", text: "JSONL 不能持久化 leaf", correct: false },
        ],
        explain: "学的时候先钉 Session API，再选后端。",
      },
    ],
  },

  compaction: {
    scenario: "长任务 token 逼近窗口，需要压缩旧历史。",
    goal: "压什么？摘要放哪？压完 context 怎么重建？",
    unlockAfter: 2,
    items: [
      {
        id: "what",
        type: "mcq",
        prompt: "压缩更像是？",
        options: [
          { id: "a", text: "删除磁盘上的会话文件", correct: false },
          {
            id: "b",
            text: "用 summary entry（或投影）替换旧 turn，保留最近工作集",
            correct: true,
          },
          { id: "c", text: "只清 UI 显示", correct: false },
          { id: "d", text: "换一个更大模型", correct: false },
        ],
        explain: "耐久历史仍在；给模型的是投影后的视图。",
      },
      {
        id: "legal",
        type: "mcq",
        prompt: "裁剪起点不能是？",
        options: [
          { id: "a", text: "完整 user 消息", correct: false },
          { id: "b", text: "完整 assistant（含其 tool 配对）边界", correct: false },
          {
            id: "c",
            text: "孤立的 toolResult（没有对应的 assistant toolCall）",
            correct: true,
          },
          { id: "d", text: "compaction summary", correct: false },
        ],
        explain: "非法边界会让模型上下文协议坏掉。",
      },
      {
        id: "need",
        type: "multi",
        prompt: "压缩后仍要改同一文件，摘要里至少该保留哪些？（多选）",
        options: [
          { id: "a", text: "任务目标与约束", correct: true },
          { id: "b", text: "已改文件与关键决策", correct: true },
          { id: "c", text: "完整 bash 输出全文", correct: false },
          { id: "d", text: "当前失败点 / 下一步", correct: true },
        ],
        explain: "摘要要可行动，不是日志归档。",
      },
    ],
  },

  harness: {
    scenario: "turn 进行中用户切换 model；同时有人想 navigateTree。",
    goal: "AgentHarness 比裸 loop 多解决什么？",
    unlockAfter: 2,
    items: [
      {
        id: "why",
        type: "mcq",
        prompt: "为什么还要 AgentHarness 层？",
        options: [
          { id: "a", text: "只为了多一个类名", correct: false },
          {
            id: "b",
            text: "编排 session、turn snapshot、phase/busy、排队写入，避免搅乱 in-flight",
            correct: true,
          },
          { id: "c", text: "替代 Provider", correct: false },
          { id: "d", text: "只服务 TUI", correct: false },
        ],
        explain: "产品与扩展应调 harness API，而不是直接搅 loop 内部。",
      },
      {
        id: "snapshot",
        type: "mcq",
        prompt: "turn 中途 /model 切换，当前 stream 用哪个 model？",
        options: [
          { id: "a", text: "立刻换成新 model", correct: false },
          {
            id: "b",
            text: "当前 turn 仍用 snapshot；新 model 影响下一轮",
            correct: true,
          },
          { id: "c", text: "两个 model 并行", correct: false },
          { id: "d", text: "报错并丢弃当前 turn", correct: false },
        ],
        explain: "setter 改 config，snapshot 冻结本轮。",
      },
      {
        id: "busy",
        type: "mcq",
        prompt: "busy/turn 中 navigateTree 通常应？",
        options: [
          { id: "a", text: "直接改 leaf", correct: false },
          {
            id: "b",
            text: "fail-closed 或按文档只允许白名单操作",
            correct: true,
          },
          { id: "c", text: "静默忽略", correct: false },
          { id: "d", text: "自动 abort 再改", correct: false },
        ],
        explain: "结构操作与 in-flight turn 的边界要显式。",
      },
    ],
  },

  control: {
    scenario: "bash 还在跑时用户输入「停」；另一场景是干到一半改口「别删，改方案」。",
    goal: "区分 cancel、steering、follow-up。",
    unlockAfter: 2,
    items: [
      {
        id: "kinds",
        type: "mcq",
        prompt: "「干中途改方向」对应？",
        options: [
          { id: "a", text: "cancel", correct: false },
          { id: "b", text: "steering（tools 后、下一 LLM 前注入）", correct: true },
          { id: "c", text: "follow-up（本该结束时再开）", correct: false },
          { id: "d", text: "compaction", correct: false },
        ],
        explain: "steering ≠ cancel ≠ follow-up。三种时机不同。",
      },
      {
        id: "follow",
        type: "mcq",
        prompt: "follow-up 何时 drain？",
        options: [
          { id: "a", text: "每个 token 后", correct: false },
          { id: "b", text: "tool 半截执行中", correct: false },
          {
            id: "c",
            text: "agent 本该停止时（无更多 tool / steering）",
            correct: true,
          },
          { id: "d", text: "session 打开时", correct: false },
        ],
        explain: "Pi 用外层 while 处理 follow-up。",
      },
      {
        id: "cancel",
        type: "mcq",
        prompt: "cancel 的好语义是？",
        options: [
          { id: "a", text: "进程 kill -9，不写终态", correct: false },
          {
            id: "b",
            text: "有明确终态事件；未跑完的 tool 也应有 cancelled 结果策略",
            correct: true,
          },
          { id: "c", text: "只停 UI 动画", correct: false },
          { id: "d", text: "删除本轮全部消息", correct: false },
        ],
        explain: "交互式 agent 必须能停，且账本可恢复。",
      },
    ],
  },

  resources: {
    scenario: "只加一个 SKILL.md，想让模型学会 code review 流程。",
    goal: "被动资源有什么权限？诱导出的 tool 还要不要策略？",
    unlockAfter: 2,
    items: [
      {
        id: "passive",
        type: "mcq",
        prompt: "Skill 加载器应？",
        options: [
          { id: "a", text: "执行 SKILL.md 里的 shell 脚本", correct: false },
          {
            id: "b",
            text: "只发现/摘要/按需读文；不获得额外执行特权",
            correct: true,
          },
          { id: "c", text: "自动 registerTool", correct: false },
          { id: "d", text: "绕过 workspace jail", correct: false },
        ],
        explain: "E1 被动资源 ROI 高，但内容仍可诱导 tool——权限在 tool 链。",
      },
      {
        id: "when",
        type: "mcq",
        prompt: "system prompt / skills 变更应影响？",
        options: [
          { id: "a", text: "正在飞行的 HTTP 请求体", correct: false },
          { id: "b", text: "下一 turn snapshot", correct: true },
          { id: "c", text: "历史 session 全部重写", correct: false },
          { id: "d", text: "evals 旧结果", correct: false },
        ],
        explain: "与 harness snapshot 一致：本轮稳定，下轮再生效。",
      },
      {
        id: "vs",
        type: "mcq",
        prompt: "何时用 Skill，何时用 registerTool？",
        options: [
          {
            id: "a",
            text: "Skill：流程/知识说明；registerTool：要真实新能力入口",
            correct: true,
          },
          { id: "b", text: "永远只用 Skill", correct: false },
          { id: "c", text: "永远只用 tool", correct: false },
          { id: "d", text: "两者等价", correct: false },
        ],
        explain: "扩展面不同：说明 vs 可调用契约。",
      },
    ],
  },

  model: {
    scenario: "loop 要接 OpenAI 兼容与 Anthropic 两家。",
    goal: "loop 应依赖什么端口？失败如何编码？",
    unlockAfter: 2,
    items: [
      {
        id: "port",
        type: "mcq",
        prompt: "agent-loop 应对模型面依赖？",
        options: [
          { id: "a", text: "直接 fetch 各家 HTTP", correct: false },
          {
            id: "b",
            text: "统一 StreamFn / Provider 契约（消息 + tools + cancel）",
            correct: true,
          },
          { id: "c", text: "TUI 的 render 函数", correct: false },
          { id: "d", text: "SQLite", correct: false },
        ],
        explain: "Provider 是可替换引擎；loop 是心脏。",
      },
      {
        id: "fail",
        type: "mcq",
        prompt: "模型调用失败更好的做法？",
        options: [
          { id: "a", text: "随便 throw 打断事件序列", correct: false },
          {
            id: "b",
            text: "编码进消息/终态（stopReason error），尽量保持序列完整",
            correct: true,
          },
          { id: "c", text: "静默重试无限次", correct: false },
          { id: "d", text: "切换到本地假模型不告诉用户", correct: false },
        ],
        explain: "可观测、可恢复优先于「程序继续」。",
      },
      {
        id: "auth",
        type: "mcq",
        prompt: "长工具阶段后 token 可能过期，鉴权应？",
        options: [
          { id: "a", text: "只在 process 启动解析一次", correct: false },
          { id: "b", text: "每请求解析/可刷新", correct: true },
          { id: "c", text: "写进 session JSONL", correct: false },
          { id: "d", text: "放 system prompt", correct: false },
        ],
        explain: "getApiKey 一类钩子存在的原因。",
      },
    ],
  },

  product: {
    scenario: "同一套 agent 要给：终端对话、CI 脚本、IDE 嵌入。",
    goal: "模式改的是壳还是 loop 真值？",
    unlockAfter: 2,
    items: [
      {
        id: "modes",
        type: "mcq",
        prompt: "interactive / print·JSON / RPC / SDK 应？",
        options: [
          { id: "a", text: "各写一套 loop", correct: false },
          {
            id: "b",
            text: "共用 kernel 语义，只换输入输出与生命周期所有者",
            correct: true,
          },
          { id: "c", text: "只有 interactive 能跑 tool", correct: false },
          { id: "d", text: "SDK 不能持久化", correct: false },
        ],
        explain: "模式不改变 tool/loop 真值语义。",
      },
      {
        id: "ci",
        type: "mcq",
        prompt: "CI 里跑 agent 更合适？",
        options: [
          { id: "a", text: "interactive TUI", correct: false },
          {
            id: "b",
            text: "print / JSON / headless：可脚本、可断言退出码与输出",
            correct: true,
          },
          { id: "c", text: "任意模式都一样", correct: false },
          { id: "d", text: "必须 RPC", correct: false },
        ],
        explain: "自动化优先结构化输出与确定退出码。",
      },
      {
        id: "tui",
        type: "mcq",
        prompt: "TUI 在架构上是？",
        options: [
          { id: "a", text: "kernel", correct: false },
          { id: "b", text: "壳：渲染事件，不拥有真值", correct: true },
          { id: "c", text: "存储层", correct: false },
          { id: "d", text: "Provider", correct: false },
        ],
        explain: "先选入口，再谈差分渲染细节。",
      },
    ],
  },

  extensions: {
    scenario: "想给用户加「危险 bash 需确认」能力。",
    goal: "学功能面还是 jiti 加载器？Zig 怎么映射？",
    unlockAfter: 2,
    items: [
      {
        id: "what",
        type: "mcq",
        prompt: "学 Pi 扩展时优先学？",
        options: [
          { id: "a", text: "jiti 如何编译 TS", correct: false },
          {
            id: "b",
            text: "能注册什么：tool / command / hook / UI / session entry",
            correct: true,
          },
          { id: "c", text: "npm 市场协议", correct: false },
          { id: "d", text: "所有示例游戏", correct: false },
        ],
        explain: "加载机制是 TS 红利；能力面才是可迁移语义。",
      },
      {
        id: "map",
        type: "order",
        prompt: "Zig 友好载体从易到难/从可信到可分发：",
        items: [
          { id: "e0", text: "E0 静态组合（同进程可信）" },
          { id: "e1", text: "E1 被动资源 Skill/模板" },
          { id: "e2", text: "E2 子进程协议" },
          { id: "e3", text: "E3 WASM + 能力边界" },
        ],
        correct: ["e0", "e1", "e2", "e3"],
        explain: "不抄稳定 .so ABI，也不为像 Pi 而嵌 JS VM。",
      },
      {
        id: "trust",
        type: "mcq",
        prompt: "扩展默认权限？",
        options: [
          { id: "a", text: "沙箱 guest，无害", correct: false },
          {
            id: "b",
            text: "通常与主程序同权 → 只从信任路径加载",
            correct: true,
          },
          { id: "c", text: "只能读不能写", correct: false },
          { id: "d", text: "不能发网络", correct: false },
        ],
        explain: "未信任来源 = RCE 面。",
      },
    ],
  },

  safety: {
    scenario: "模型被诱导执行 rm -rf 与读取 .env。",
    goal: "默认威胁模型是什么？防线在哪？",
    unlockAfter: 2,
    items: [
      {
        id: "default",
        type: "mcq",
        prompt: "默认 coding agent 权限？",
        options: [
          { id: "a", text: "强沙箱 guest", correct: false },
          {
            id: "b",
            text: "通常与启动用户同权——必须诚实，不能假装有细粒度权限系统",
            correct: true,
          },
          { id: "c", text: "只读", correct: false },
          { id: "d", text: "无网络无 shell", correct: false },
        ],
        explain: "安全靠边界与隔离产品选择，不靠口号。",
      },
      {
        id: "chain",
        type: "order",
        prompt: "Zag 式固定安全链（执行前）更合理的顺序：",
        items: [
          { id: "p", text: "ToolPolicy 权限" },
          { id: "j", text: "Jail 路径 containment" },
          { id: "s", text: "ShellPolicy 命令策略" },
          { id: "x", text: "execute handler" },
        ],
        correct: ["p", "j", "s", "x"],
        explain: "策略 fail-closed；handler 是最后一步。",
      },
      {
        id: "iso",
        type: "mcq",
        prompt: "Gondolin / Docker / OpenShell 解决的是？",
        options: [
          { id: "a", text: "模型推理速度", correct: false },
          {
            id: "b",
            text: "执行隔离与爆炸半径——产品级选择，不是 loop 插件 alone",
            correct: true,
          },
          { id: "c", text: "会话压缩", correct: false },
          { id: "d", text: "TUI 主题", correct: false },
        ],
        explain: "隔离是部署形态；loop 仍要诚实。",
      },
    ],
  },

  evals: {
    scenario: "你改了 tool 回灌逻辑，担心行为回归。",
    goal: "evals 的 pi-harness 是什么？测什么？",
    unlockAfter: 2,
    items: [
      {
        id: "what",
        type: "mcq",
        prompt: "packages/evals 的 pi-harness 是？",
        options: [
          { id: "a", text: "运行时 AgentHarness 内核", correct: false },
          {
            id: "b",
            text: "评测夹具：临时 workspace + 真 session 跑行为题",
            correct: true,
          },
          { id: "c", text: "TUI", correct: false },
          { id: "d", text: "Provider 目录生成器", correct: false },
        ],
        explain: "口语都叫 harness，层不一样。",
      },
      {
        id: "assert",
        type: "mcq",
        prompt: "行为题应优先断言？",
        options: [
          { id: "a", text: "log 里出现过 tool_call 字符串", correct: false },
          {
            id: "b",
            text: "用户可见结果：最终回答 / 文件状态 / 用量等",
            correct: true,
          },
          { id: "c", text: "CPU 温度", correct: false },
          { id: "d", text: "是否用了某家私有 API 字段名", correct: false },
        ],
        explain: "改 harness 要有可重复回归，不是手测感觉。",
      },
      {
        id: "model",
        type: "mcq",
        prompt: "为什么 eval 要求显式 provider/model？",
        options: [
          { id: "a", text: "好看", correct: false },
          {
            id: "b",
            text: "禁止静默 fallback，保证可比与可复现",
            correct: true,
          },
          { id: "c", text: "节省费用", correct: false },
          { id: "d", text: "绕过鉴权", correct: false },
        ],
        explain: "没有 key 时只读代码与题面，不硬跑。",
      },
    ],
  },
};
