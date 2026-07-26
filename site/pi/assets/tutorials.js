/**
 * Full tutorials for modules 02–13 (01 Loop stays in app.js + diagrams).
 * Each entry: sections[{ h, html }], invariants[], exercises[], readOrder[]
 */
window.PI_TUTORIALS = {
  tools: {
    status: "done",
    intro: "模型只「提议」tool；harness 负责校验参数、执行、把结果写回 transcript。执行语义错，再强的模型也修不好仓库。",
    sections: [
      {
        h: "原理：谁提议、谁执行",
        html: `
<p>LLM 输出里的 <code>toolCall</code> 只是<strong>意图</strong>。真正改磁盘、跑 shell 的是 harness：</p>
<pre class="event-tree">assistant message
  content: [ text?, toolCall{ name, args, id }, … ]
        │
        ▼
  validate args（schema）
        │
        ▼
  beforeToolCall?  → block → 伪 toolResult(error)
        │ allow
        ▼
  execute(tool)  →  tool_execution_start / update / end
        │
        ▼
  afterToolCall?  → 可改 content / isError / terminate
        │
        ▼
  toolResult message → push transcript → 下一 turn</pre>
<p><strong>不变量：</strong>成功或失败都必须变成 <code>toolResult</code> 进账本；不能静默丢弃。</p>`,
      },
      {
        h: "事件：tool 这一段长什么样",
        html: `
<pre class="event-tree">message_end        { assistant 含 toolCall }
tool_execution_start  { toolCallId, toolName, args }
tool_execution_update { partial… }     // 可选，bash 流式输出
tool_execution_end    { toolCallId, result, isError? }
message_start/end     { toolResult }
turn_end              { toolResults: [...] }</pre>
<p>UI 用 <code>tool_execution_*</code> 画进度；模型下一轮只吃 <code>toolResult</code> 消息。</p>`,
      },
      {
        h: "parallel vs sequential",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>模式</th><th>行为</th><th>注意</th></tr></thead>
<tbody>
<tr><td><code>parallel</code>（默认）</td><td>preflight 顺序校验 → 允许的 tool 并发执行</td><td><code>tool_execution_end</code> 按完成顺序；<strong>写入 transcript 仍按 assistant 源顺序</strong></td></tr>
<tr><td><code>sequential</code></td><td>一个跑完再下一个</td><td>有副作用、依赖顺序时更安全</td></tr>
</tbody></table></div>
<p>任一 tool 标了 <code>executionMode: "sequential"</code>，整批可退回顺序执行。读代码时搜 <code>executeToolCalls</code>。</p>`,
      },
      {
        h: "钩子与失败",
        html: `
<ul>
<li><strong>beforeToolCall</strong>：参数校验之后、执行之前。返回 <code>{ block: true, reason }</code> → 不执行，发 error 形 toolResult。</li>
<li><strong>afterToolCall</strong>：执行完可改 content / isError / terminate。</li>
<li><strong>terminate</strong>：仅当本批<strong>每一个</strong> finalized result 都 terminate=true 才跳过自动下一轮 LLM。</li>
<li><strong>stopReason === "length"</strong>：输出被截断，tool 参数可能残缺 → 整批 fail，不执行。</li>
</ul>
<p>失败语义：<code>isError</code> + 文本进模型；不要吞掉异常导致模型以为成功。</p>`,
      },
      {
        h: "ExecutionEnv 与默认四件套",
        html: `
<p>AgentHarness 层工具（read/write/edit/bash）应经 <strong>ExecutionEnv</strong> 摸 OS，而不是工具里直接 <code>fs</code> 乱跑——便于测试、沙箱替换。</p>
<div class="table-wrap"><table>
<thead><tr><th>工具</th><th>语义要点</th></tr></thead>
<tbody>
<tr><td>read</td><td>路径、范围、大文件截断；可选图像处理</td></tr>
<tr><td>write</td><td>创建/覆盖；与 edit 的职责边界</td></tr>
<tr><td>edit</td><td>基于旧文本匹配的补丁；失败要可诊断</td></tr>
<tr><td>bash</td><td>cwd、env、超时、输出截断；危险命令靠 hook/策略</td></tr>
</tbody></table></div>
<p>产品层 coding-agent 还有 grep/find 等；先懂四件套契约再扩。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li><code>packages/agent/src/agent-loop.ts</code> — 搜 executeToolCalls / failToolCalls</li>
<li><code>packages/agent/src/harness/tools/</code> — read write edit bash</li>
<li><code>packages/coding-agent/src/core/tools/</code> — 产品工具（第二遍）</li>
</ol>`,
      },
    ],
    invariants: [
      "模型提议，harness 执行",
      "每次 call 最终都有 toolResult（成功或错误）",
      "结果进 transcript 后再调下一轮模型",
      "block / validate fail 也要结构化回灌",
    ],
    exercises: [
      { t: "A", d: "故意让 read 一个不存在的路径：事件序列与模型下一轮是否看到 error？" },
      { t: "B", d: "对比 parallel 下两个 bash 的 execution_end 顺序与 toolResult 消息顺序是否可能不同。" },
    ],
  },

  messages: {
    status: "done",
    intro: "账本里可以有 UI/自定义消息；模型只能吃 user / assistant / toolResult。两道闸门防止脏 context。",
    sections: [
      {
        h: "原理：两套消息",
        html: `
<pre class="event-tree">AgentMessage[]          // 应用账本：可含 notification、custom…
        │
        ▼ transformContext     // 可选：剪枝、注入外部上下文
AgentMessage[]
        │
        ▼ convertToLlm         // 必须：过滤/转换成 LLM Message
Message[]  (user|assistant|toolResult)
        │
        ▼ stream / complete
      LLM</pre>
<p>UI 通知可以 append 进 session 给人看，但<strong>进模型前必须滤掉或改写成 user 文本</strong>。</p>`,
      },
      {
        h: "流式 partial",
        html: `
<p>assistant 流式开始时，partial 消息常会先 push 进 context，再被 update 替换。结束时用 final message 钉死。</p>
<p>含义：中途取消时，账本里可能已有半截 assistant——恢复/重试策略要定义清楚（Pi 用 stopReason aborted/error）。</p>`,
      },
      {
        h: "自定义类型",
        html: `
<p>声明合并可扩展 AgentMessage。convertToLlm 里：</p>
<ul>
<li>能映射 → 变成 user/assistant/toolResult</li>
<li>不能映射 → 返回空数组滤掉</li>
</ul>
<p>契约：convertToLlm / transformContext <strong>不要 throw</strong>，否则低层 loop 事件序列会断。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>agent README · Message Flow</li>
<li><code>streamAssistantResponse</code> 内 transform + convert</li>
<li><code>types.ts</code> AgentMessage / convertToLlm 注释</li>
</ol>`,
      },
    ],
    invariants: [
      "LLM 只见三种 role（及厂商等价物）",
      "闸门失败要安全降级，不抛死 loop",
      "UI-only 永不泄漏进 provider 请求",
    ],
    exercises: [
      { t: "A", d: "若 session 里插入一条「系统广播」自定义消息，画出它如何被 convert 掉或改写。" },
      { t: "B", d: "transformContext 在 compaction 前后各应做什么？" },
    ],
  },

  session: {
    status: "done",
    intro: "会话是树，不是扁平数组。leaf 指向当前分支末端；存储后端可换，语义不变。",
    sections: [
      {
        h: "原理：树，不是 list",
        html: `
<pre class="event-tree">        root
       /    \\
   msg A    msg A'     ← 分支 / fork
     |        |
   msg B    msg B'
     |
   leaf ●</pre>
<p>每次 append 挂在当前 leaf 下；branch/navigate 改 leaf。重开 session 必须能从存储重建 leaf 与整棵活跃路径。</p>
<p><code>buildContext</code>：沿 leaf 回溯（考虑 compaction 切点）→ 得到给模型的消息序列。</p>`,
      },
      {
        h: "三层 API",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>层</th><th>职责</th></tr></thead>
<tbody>
<tr><td><code>Session</code></td><td>领域：append、leaf、buildContext、统计</td></tr>
<tr><td><code>SessionStorage</code></td><td>持久化 entry 的读写契约</td></tr>
<tr><td><code>SessionRepo</code></td><td>create / open / list 会话</td></tr>
</tbody></table></div>`,
      },
      {
        h: "三种后端",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>后端</th><th>路径</th><th>场景</th></tr></thead>
<tbody>
<tr><td>Memory</td><td>harness/session/memory-*</td><td>测试、临时</td></tr>
<tr><td>JSONL</td><td>jsonl-storage / jsonl-repo</td><td>单文件追加，人类可读</td></tr>
<tr><td>SQLite</td><td>packages/storage/sqlite-node</td><td>查询、物化视图、多会话库</td></tr>
</tbody></table></div>
<p><strong>SQLite 组件：</strong>SqliteSessionRepo、SqliteSessionStorage、sessions / session-entries / branch-entries / sequences / materialized、migrations、node:sqlite adapter（WAL）。</p>
<p><strong>产品层：</strong>coding-agent 的 <code>SessionManager</code> 是另一套会话文件树（长期 JSONL 路径），与 harness Session 并存演进——读时别当成同一个类。</p>`,
      },
      {
        h: "Durable 原则",
        html: `
<p>工具实现、hook 闭包、OAuth 运行时<strong>不能</strong>完整序列化。可耐久的是：session entry 树 + 可序列化配置（如 active tool 名）。恢复 = 重绑运行时依赖 + 从 session 重建。</p>
<p>读 <code>docs/durable-harness.md</code>。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li><code>harness/session/session.ts</code></li>
<li>memory / jsonl storage + repo</li>
<li><code>packages/storage/sqlite-node/src/sqlite/</code></li>
<li>coding-agent <code>session-manager.ts</code> · docs/session-format.md</li>
</ol>`,
      },
    ],
    invariants: [
      "leaf 变更要可持久化重建",
      "context 来自树路径 + compaction 投影，不是「全表 dump」",
      "后端可换，Session 语义不变",
    ],
    exercises: [
      { t: "A", d: "用户 fork 后在新分支聊两轮，再切回旧 leaf：buildContext 应含哪些节点？" },
      { t: "B", d: "SQLite 的 materialized 视图解决什么查询问题？" },
    ],
  },

  compaction: {
    status: "done",
    intro: "上下文窗口有限。压缩 = 丢掉或摘要旧 turn，同时让模型仍「记得」任务状态。",
    sections: [
      {
        h: "原理：何时压、压什么",
        html: `
<p>触发：token 估计超阈值、或 shouldCompact / 用户命令。对象通常是「旧 turn」，保留最近工作集。</p>
<pre class="event-tree">[ 很早的 turns ][ 中间 ][ 最近 turns + 当前 ]
        │
        ▼ compact
[ summary entry ][ 最近 turns + 当前 ]
        │
        ▼ buildContext
  给模型的消息序列（summary 投影成 assistant/user 摘要消息）</pre>`,
      },
      {
        h: "和分支摘要",
        html: `
<p>Branch summarization：切换/折叠分支时把一支历史收成摘要 entry，避免整枝进 context。</p>
<p>摘要本身也是 session entry——可审计、可再压。</p>`,
      },
      {
        h: "和 turn snapshot",
        html: `
<p>压缩常发生在 turn 边界（或独立 compaction phase）。进行中的 provider 请求不应被半截 rewrite 搅乱——与 AgentHarness 的 phase/busy 一致。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li><code>harness/compaction/*</code></li>
<li>coding-agent <code>docs/compaction.md</code> · <code>core/compaction/*</code></li>
</ol>`,
      },
    ],
    invariants: [
      "压完 buildContext 仍一致、可重开",
      "摘要进树，不是只改内存",
      "失败不能弄丢 leaf 指向的工作区真相",
    ],
    exercises: [
      { t: "A", d: "设计 shouldCompact 的两个输入信号（token、turn 数）。" },
      { t: "B", d: "压缩后模型仍要改同一个文件：摘要里至少要保留什么？" },
    ],
  },

  harness: {
    status: "done",
    intro: "AgentHarness = loop 之上的编排：会话、配置快照、busy/phase、持久化队列。产品与扩展应调 harness API，而不是直接搅 loop 内部。",
    sections: [
      {
        h: "原理：为什么还要一层",
        html: `
<p>裸 loop 够 demo；产品要：</p>
<ul>
<li>改 model 不影响正在飞的请求</li>
<li>busy 时拒绝危险结构操作</li>
<li>session 写入顺序确定</li>
<li>hook 不重入死锁</li>
</ul>
<p>这些是 <strong>AgentHarness</strong> 的职责。读 <code>docs/agent-harness.md</code>。</p>`,
      },
      {
        h: "四类状态",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>类别</th><th>含义</th></tr></thead>
<tbody>
<tr><td>Harness config</td><td>最新配置（model、tools、resources…）；getter 看这个</td></tr>
<tr><td>Turn snapshot</td><td>本轮 LLM 实际用的冻结视图</td></tr>
<tr><td>Session</td><td>已提交的耐久 entry</td></tr>
<tr><td>Pending writes</td><td>busy 时排队的写入，之后 flush</td></tr>
</tbody></table></div>
<p><strong>关键：</strong>setter 立刻改 config，但只影响<strong>下一轮</strong> snapshot。</p>`,
      },
      {
        h: "phase / busy",
        html: `
<pre class="event-tree">phase: idle | turn | compaction | branch_summary | retry …</pre>
<p>结构操作（prompt、compact、navigateTree…）通常要求 idle。turn 中允许的操作见文档白名单。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li><code>harness/agent-harness.ts</code></li>
<li><code>docs/agent-harness.md</code> · <code>durable-harness.md</code></li>
<li>hooks.md · observability.md</li>
</ol>`,
      },
    ],
    invariants: [
      "in-flight turn 不被 config setter 原地改写",
      "busy 时结构操作 fail-closed 或按文档排队",
      "session 写入顺序可重建",
    ],
    exercises: [
      { t: "A", d: "turn 中途 /model 切换：当前 stream 与下一 turn 各用哪个 model？" },
      { t: "B", d: "hook 里 waitForIdle 为什么可能死锁？文档建议什么替代？" },
    ],
  },

  control: {
    status: "done",
    intro: "交互式 agent 必须能停、能改口、能排队。三类控制：cancel、steering、follow-up。",
    sections: [
      {
        h: "Cancel",
        html: `
<p><code>AbortSignal</code> 贯穿 stream 与 tool 执行。中止后：</p>
<ul>
<li>assistant 常以 stopReason <code>aborted</code> 结束</li>
<li>尽量走完 turn_end / agent_end，避免 UI 卡在 streaming</li>
</ul>`,
      },
      {
        h: "Steering vs Follow-up",
        html: `
<div class="table-wrap"><table>
<thead><tr><th></th><th>Steering</th><th>Follow-up</th></tr></thead>
<tbody>
<tr><td>时机</td><td>本 turn tools 跑完后、下一 LLM 前</td><td>agent 本该停时</td></tr>
<tr><td>用途</td><td>干中途改方向：「别删，改方案」</td><td>干完再接：「然后跑测试」</td></tr>
<tr><td>API</td><td>getSteeringMessages</td><td>getFollowUpMessages</td></tr>
</tbody></table></div>
<p>队列模式：all / one-at-a-time。读 runLoop 双 while。</p>`,
      },
      {
        h: "shouldStopAfterTurn",
        html: `
<p>turn 正常结束后请求优雅停（例如要 compact）。不 abort 当前 stream，不取消已跑 tool。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>agent-loop runLoop 内外 while</li>
<li>Agent 类队列 API</li>
<li>agent-harness 控制面</li>
</ol>`,
      },
    ],
    invariants: [
      "cancel 有明确终态事件",
      "steering 不跳过已请求的 tool 执行（Pi 语义）",
      "follow-up 不在工具半截插入",
    ],
    exercises: [
      { t: "A", d: "用户在 bash 跑测时输入「停」：cancel 落在哪一层？" },
      { t: "B", d: "排队两条 follow-up，one-at-a-time 下会怎样？" },
    ],
  },

  resources: {
    status: "done",
    intro: "Skill / Prompt 模板 / system prompt = 低代码扩展面。Zig 等语言优先做这一层。",
    sections: [
      {
        h: "Skill",
        html: `
<p>发现 <code>SKILL.md</code> → 系统提示里摘要 → 模型 on-demand 读全文 → 按说明调用工具。</p>
<p>被动资源：加载器<strong>不执行</strong> skill 里的代码；但 skill 可能诱导 bash——仍走工具权限。</p>`,
      },
      {
        h: "Prompt template",
        html: `
<p>斜杠命令展开成确定性 prompt（替换变量，通常非递归）。适合固定工作流。</p>`,
      },
      {
        h: "System prompt 与 snapshot",
        html: `
<p>system prompt 可以是字符串或每 turn 调用的 provider。进入 turn snapshot 时解析一次，保证本轮稳定。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>harness/skills.ts · prompt-templates · system-prompt</li>
<li>coding-agent docs/skills.md · prompt-templates.md</li>
</ol>`,
      },
    ],
    invariants: [
      "被动资源无 loader 执行特权",
      "诱导出的 tool 仍走权限与 jail",
      "资源变更进下一 snapshot，不改当前请求",
    ],
    exercises: [
      { t: "A", d: "设计一个「只加 SKILL.md」的 code-review 能力，不写扩展代码。" },
      { t: "B", d: "skill 与 registerTool 扩展各适合什么？" },
    ],
  },

  model: {
    status: "done",
    intro: "模型面把各家 API 收成统一 stream/tool 接口。Harness 心脏是 loop；provider 是可替换引擎。",
    sections: [
      {
        h: "原理：StreamFn 契约",
        html: `
<p>Agent loop 依赖 <code>StreamFn</code>：给 model + context + options，返回事件流。失败应编码进 stream（stopReason error），而不是随便 throw 打断事件序列。</p>`,
      },
      {
        h: "Provider 与目录",
        html: `
<p>pi-ai：providers 工厂 + 模型表（tool-capable）。动态目录（OpenRouter 等）与静态 generated 表并存。</p>
<p><strong>学习策略：</strong>先钉死一家 provider 跑通 loop，再扩第二家。不要一次读 30 个 adapter。</p>`,
      },
      {
        h: "Auth",
        html: `
<p>环境变量、交互存的 key、OAuth token。长工具阶段 token 可能过期 → <code>getApiKey</code> 每请求解析。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>packages/ai/README.md 总览</li>
<li>选 anthropic 或 openai_compat 一条路径跟到底</li>
<li>auth/* · credential-store</li>
</ol>`,
      },
    ],
    invariants: [
      "loop 只依赖 StreamFn，不依赖某家 HTTP 细节",
      "失败进入消息终态，尽量保持事件完整",
      "鉴权可刷新，不绑死 turn 开始时的过期 token",
    ],
    exercises: [
      { t: "A", d: "画出 loop → StreamFn → SSE → message_update 的边界。" },
      { t: "B", d: "为何 agent 测应用 faux provider？" },
    ],
  },

  product: {
    status: "done",
    intro: "四种模式共用同一套 agent 语义，壳不同。先选入口，再谈 UI 细节。",
    sections: [
      {
        h: "四种模式",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>模式</th><th>用途</th></tr></thead>
<tbody>
<tr><td>interactive</td><td>终端 TUI 对话</td></tr>
<tr><td>print / JSON</td><td>脚本、流水线、结构化事件</td></tr>
<tr><td>RPC</td><td>进程间 JSONL 控制</td></tr>
<tr><td>SDK</td><td>嵌进 Node 应用</td></tr>
</tbody></table></div>
<p>AgentSession 挂生命周期、持久化、扩展；TUI 只渲染事件。</p>`,
      },
      {
        h: "server",
        html: `
<p><code>packages/server</code> 实验性：监督进程、RPC、远端会话。API 未稳定，学完 kernel 再碰。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>coding-agent modes/*</li>
<li>docs/sdk.md · rpc.md · json.md · usage.md</li>
<li>tui 可扫，勿先陷入差分渲染细节</li>
</ol>`,
      },
    ],
    invariants: [
      "模式不改变 tool/loop 真值语义",
      "持久化与事件序跨模式一致",
    ],
    exercises: [
      { t: "A", d: "CI 里跑 agent 该用哪种模式？为什么？" },
      { t: "B", d: "SDK 嵌入时 session 文件归谁管？" },
    ],
  },

  extensions: {
    status: "done",
    intro: "学「能注册什么」功能面；加载机制是 TS 红利。别的语言换载体，不换语义。",
    sections: [
      {
        h: "功能面清单",
        html: `
<ul>
<li>registerTool — 模型可调工具</li>
<li>事件 hook — tool_call、session_start…</li>
<li>registerCommand — 斜杠命令</li>
<li>UI — 确认框、自定义组件（同进程特权）</li>
<li>session append — 自定义 entry</li>
</ul>
<p>Pi 用 jiti 热加载 <code>.ts</code>。这是实现，不是 harness 真理。</p>`,
      },
      {
        h: "信任",
        html: `
<p>扩展 = 用户权限。只从信任路径加载；项目级扩展常需 trust 项目。</p>`,
      },
      {
        h: "跨语言映射",
        html: `
<pre class="event-tree">功能面 × 载体
  E0 静态组合 · E1 被动资源 · E2 进程 · E3 WASM</pre>
<p>详见站内「原理」页 Zig 一节。</p>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li>docs/extensions.md（能力清单）</li>
<li>examples/extensions/ 抽样 2–3 个</li>
<li>core/extensions/* 边界</li>
<li><strong>跳过</strong> jiti 实现细节</li>
</ol>`,
      },
    ],
    invariants: [
      "扩展不能削弱权限/沙箱",
      "工具仍走统一 descriptor 与策略",
      "不承诺稳定原生插件 ABI（Zag/Zig 立场）",
    ],
    exercises: [
      { t: "A", d: "把「危险 bash 需确认」映射到 hook 还是 wrapper tool？" },
      { t: "B", d: "同一功能用 E1 skill 与 E0 静态 tool 各有何代价？" },
    ],
  },

  safety: {
    status: "done",
    intro: "默认 coding agent 与启动用户同权。安全靠诚实边界 + 隔离，不靠假权限系统。",
    sections: [
      {
        h: "威胁模型",
        html: `
<p>模型可被 prompt 注入诱导执行 <code>rm -rf</code>、读 <code>.env</code>、外传密钥。Harness 应：</p>
<ul>
<li>工具策略 / beforeToolCall</li>
<li>项目 trust</li>
<li>workspace jail</li>
<li>可选容器 / 微 VM</li>
</ul>`,
      },
      {
        h: "三种隔离（Pi 文档）",
        html: `
<div class="table-wrap"><table>
<thead><tr><th>模式</th><th>思路</th></tr></thead>
<tbody>
<tr><td>Gondolin</td><td>host 鉴权 + guest 跑 tools</td></tr>
<tr><td>Docker</td><td>整进程进容器</td></tr>
<tr><td>OpenShell</td><td>策略控制沙箱</td></tr>
</tbody></table></div>
<p>读 containerization.md · security.md。</p>`,
      },
      {
        h: "和扩展",
        html: `
<p>扩展与主程序同权。未信任来源 = 直接 RCE 面。发现路径与 trust 闸门是安全边界的一部分。</p>`,
      },
    ],
    invariants: [
      "默认危险，文档必须诚实",
      "策略 fail-closed",
      "隔离是产品选择，不是 loop 可选插件 alone",
    ],
    exercises: [
      { t: "A", d: "你的 agent 默认允许 bash 吗？写出最小 deny 列表。" },
      { t: "B", d: "Gondolin 与 Docker 对「API key 放哪」的影响？" },
    ],
  },

  evals: {
    status: "done",
    intro: "改 harness 要有行为回归。evals 的 pi-harness 是评测夹具，不是运行时内核。",
    sections: [
      {
        h: "原理：真 session 测行为",
        html: `
<p><code>packages/evals</code> 用 vitest-evals：临时 workspace + 真 <code>createAgentSession</code>，跑题、收最终回答 / transcript / token。</p>
<pre class="event-tree">题面 + 工作区 fixture
        │
        ▼ pi-harness / createAgentSession
   真 tool loop（读文件、改文件…）
        │
        ▼ 断言最终消息 / 文件状态 / 用量</pre>`,
      },
      {
        h: "怎么跑",
        html: `
<pre>npm run eval -- --provider openai-codex --model gpt-5.4
# 必须显式 provider + model；不静默 fallback</pre>
<p>鉴权走 Pi 正常 ModelRuntime。没 key 时只读代码与题面。</p>`,
      },
      {
        h: "和单元测试分工",
        html: `
<ul>
<li>单测：纯函数、事件序、存储树（faux provider）</li>
<li>evals：端到端「会不会真的改对文件」</li>
</ul>`,
      },
      {
        h: "去仓库读",
        html: `
<ol>
<li><code>packages/evals/src/pi-harness.ts</code></li>
<li><code>general-knowledge.eval.ts</code></li>
<li><code>scripts/run-evals.mjs</code></li>
</ol>`,
      },
    ],
    invariants: [
      "评测 harness ≠ 运行时 AgentHarness",
      "行为题要可重复、工作区隔离",
      "断言对准用户可见结果，不只 log 里有 tool_call",
    ],
    exercises: [
      { t: "A", d: "写一条假想 eval：让 agent 在 fixture 里修一个 failing test。" },
      { t: "B", d: "为何 eval 禁止默认 fallback 到别的模型？" },
    ],
  },
};
