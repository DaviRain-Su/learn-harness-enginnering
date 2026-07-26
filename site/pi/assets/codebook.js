/*
 * Book layer for the 13 functional chapters.
 * Source excerpts are intentionally short and pinned to reviewed snapshots.
 */
(function () {
  const raw = String.raw;

  window.PI_CODEBOOK = {
    meta: {
      piCommit: "5bc1c2c0",
      zagCommit: "eb8534c",
      note: "行号对应上述本地源码快照；仓库继续演进后，符号语义比绝对行号更稳定。",
    },
    chapters: {
      loop: {
        question: "模型为什么调用一次还不够？因为 tool result 必须回到账本，再触发下一轮推理。",
        pseudo: raw`append(transcript, user_message)
emit(run_start)

repeat until finished:
    emit(turn_start)
    view = project_context(transcript)
    assistant = provider.chat(view, tools, cancel)
    append(transcript, assistant)

    for each tool_call in assistant.tool_calls:
        result = execute_and_observe(tool_call)
        append(transcript, tool_result(result))

    emit(turn_end)
    finished = assistant.tool_calls is empty

emit(run_end)`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/agent-loop.ts",
          lines: "192–220",
          lineStart: 192,
          code: raw`\t\t\t// Stream assistant response
\t\t\tconst message = await streamAssistantResponse(currentContext, config, signal, emit, streamFunction);
\t\t\tnewMessages.push(message);

\t\t\tif (message.stopReason === "error" || message.stopReason === "aborted") {
\t\t\t\tawait emit({ type: "turn_end", message, toolResults: [] });
\t\t\t\tawait emit({ type: "agent_end", messages: newMessages });
\t\t\t\treturn;
\t\t\t}

\t\t\t// Check for tool calls
\t\t\tconst toolCalls = message.content.filter((c) => c.type === "toolCall");

\t\t\tconst toolResults: ToolResultMessage[] = [];
\t\t\thasMoreToolCalls = false;
\t\t\tif (toolCalls.length > 0) {
\t\t\t\t// A "length" stop means the output was cut off by the token limit, so
\t\t\t\t// every tool call in the message may carry truncated arguments. Fail
\t\t\t\t// them all instead of executing potentially borked calls.
\t\t\t\tconst executedToolBatch =
\t\t\t\t\tmessage.stopReason === "length"
\t\t\t\t\t\t? await failToolCallsFromTruncatedMessage(toolCalls, emit)
\t\t\t\t\t\t: await executeToolCalls(currentContext, message, config, signal, emit);
\t\t\t\ttoolResults.push(...executedToolBatch.messages);
\t\t\t\thasMoreToolCalls = !executedToolBatch.terminate;

\t\t\t\tfor (const result of toolResults) {
\t\t\t\t\tcurrentContext.messages.push(result);
\t\t\t\t\tnewMessages.push(result);`,
          explain: [
            ["L192–194", "一次 turn 先得到完整 assistant 消息，并把它计入本次 run 的新增消息。"],
            ["L196–200", "error/aborted 仍补齐 turn_end 与 agent_end；UI 不会永远停在 streaming。"],
            ["L202–216", "toolCall 只是模型意图。length 截断时参数不可信，Pi 整批转成失败结果而不执行。"],
            ["L218–220", "工具结果写回 context；这一步使下一轮模型能够看见真实执行结果。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现",
          statusDetail: "同步 loop、串行工具、显式停止原因已落地。",
          path: "packages/zag-agent-core/src/loop.zig",
          lines: "194–223",
          lineStart: 194,
          code: raw`    while (turns < deps_run.options.max_turns) {
        if (isCancelled(deps_run.options)) {
            return .{
                .final_text = last_text,
                .turns = turns,
                .usage = usage_total,
                .stop_reason = .cancelled,
            };
        }

        turns += 1;
        deps_run.event_sink.emit(.{ .turn_start = turns }) catch |err| return mapSinkEmit(err);

        var turn_arena_impl: std.heap.ArenaAllocator = .init(deps_run.gpa);
        defer turn_arena_impl.deinit();
        const scratch = turn_arena_impl.allocator();

        const v = deps_run.context_view.view(scratch, transcript.items()) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            error.InvalidContext => return error.InvalidContext,
        };
        // Session sink first, then trace: OOM on session note aborts before any
        // compaction line is written so session metadata and trace cannot
        // silently diverge on the success path (h-context-001). The sink adapter
        // preserves the prior note-then-trace ordering for context_compaction.
        if (v.compaction) |ev| {
            deps_run.event_sink.emit(.{ .context_compaction = ev }) catch |err| return mapSinkEmit(err);
        }

        const outcome = try chatWithRetry(deps_run, scratch, v.messages);`,
          explain: [
            ["L194–202", "每轮开始前检查 cooperative cancel，并返回可序列化的 cancelled 终态。"],
            ["L204–208", "turn 事件先发出；每轮 scratch arena 把临时 provider 数据限制在单轮生命周期。"],
            ["L210–220", "ContextView 是必需端口；压缩事实先通过 sink 提交，失败不会静默继续。"],
            ["L223", "核心只依赖 Provider port，不知道 HTTP、OpenAI 或 Anthropic。"],
          ],
        },
        mapping: [
          ["循环状态", "currentContext + newMessages", "Transcript + Result", "都把账本作为下一轮唯一事实源"],
          ["观测", "细粒度 AgentEvent", "LoopEventSink", "事件名不同，但都要求有序、失败可见"],
          ["工具顺序", "默认可并行", "当前串行", "Zag 先保守保证确定性，不必照抄并发"],
        ],
        gates: [
          "固定 Provider 返回 tool call → tool result → final text，断言恰好两轮。",
          "断言 transcript 顺序为 user → assistant(tool) → tool → assistant(final)。",
          "cancel、provider error、max turns 都必须产生唯一且诚实的终态。",
        ],
      },

      tools: {
        question: "Tool 的边界不是一个函数，而是一条 validate → policy → execute → result 的协议。",
        pseudo: raw`for each call in assistant.tool_calls:
    emit(tool_start, call)
    tool = registry.find(call.name)
    args = validate(call.arguments, tool.schema)

    if tool missing or args invalid:
        result = structured_error
    else if policy blocks call:
        result = structured_denial
    else:
        result = tool.execute(args, cancel, on_update)

    append(transcript, tool_result(call.id, result))
    emit(tool_end, result)`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/agent-loop.ts",
          lines: "444–476",
          lineStart: 444,
          code: raw`\tfor (const toolCall of toolCalls) {
\t\tawait emit({
\t\t\ttype: "tool_execution_start",
\t\t\ttoolCallId: toolCall.id,
\t\t\ttoolName: toolCall.name,
\t\t\targs: toolCall.arguments,
\t\t});

\t\tconst preparation = await prepareToolCall(currentContext, assistantMessage, toolCall, config, signal);
\t\tlet finalized: FinalizedToolCallOutcome;
\t\tif (preparation.kind === "immediate") {
\t\t\tfinalized = {
\t\t\t\ttoolCall,
\t\t\t\tresult: preparation.result,
\t\t\t\tisError: preparation.isError,
\t\t\t};
\t\t} else {
\t\t\tconst executed = await executePreparedToolCall(preparation, signal, emit);
\t\t\tfinalized = await finalizeExecutedToolCall(
\t\t\t\tcurrentContext,
\t\t\t\tassistantMessage,
\t\t\t\tpreparation,
\t\t\t\texecuted,
\t\t\t\tconfig,
\t\t\t\tsignal,
\t\t\t);
\t\t}

\t\tawait emitToolExecutionEnd(finalized, emit);
\t\tconst toolResultMessage = createToolResultMessage(finalized);
\t\tawait emitToolResultMessage(toolResultMessage, emit);
\t\tfinalizedCalls.push(finalized);
\t\tmessages.push(toolResultMessage);`,
          explain: [
            ["L444–450", "先发 start，UI 才能稳定展示“正在执行哪个 call”。"],
            ["L452–460", "prepare 可以直接产出 unknown tool、参数错误或 hook block，不必调用 handler。"],
            ["L461–470", "真正执行与 afterToolCall/finalize 分开，便于流式更新和结果改写。"],
            ["L472–476", "无论成功失败，统一产出 ToolResultMessage；模型只信这条账本记录。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现",
          statusDetail: "descriptor、注册校验和结构化软失败已实现；正式产品经 loop.run 安全链调用。",
          path: "packages/zag-agent-core/src/tool.zig",
          lines: "271–303",
          lineStart: 271,
          code: raw`    /// Raw dispatch by name. **Does not** apply permission, jail, or shell policy
    /// (those are ` + "`loop.run`" + raw` responsibilities). Soft-fails unknown tools.
    pub fn execute(
        self: Registry,
        ctx: Context,
        name: []const u8,
        arguments_json: []const u8,
    ) std.mem.Allocator.Error![]u8 {
        const tool_error = @import("tool_error.zig");
        const found = self.find(name) orelse {
            return tool_error.format(ctx.allocator, .unknown_tool, "unknown tool requested");
        };
        return self.executeTool(ctx, found, arguments_json);
    }

    /// Raw dispatch of a resolved tool (instance → handler). No policy gates.
    pub fn executeTool(
        self: Registry,
        ctx: Context,
        found: *const Tool,
        arguments_json: []const u8,
    ) std.mem.Allocator.Error![]u8 {
        _ = self;
        const tool_error = @import("tool_error.zig");
        const name = found.descriptor.definition.name;
        return found.handler(ctx, found.instance, arguments_json) catch |err| switch (err) {
            error.OutOfMemory => return error.OutOfMemory,
            error.InvalidArguments => {
                const msg = try std.fmt.allocPrint(
                    ctx.allocator,
                    "invalid arguments for '{s}'",
                    .{name},
                );`,
          explain: [
            ["L271–283", "Registry 是原始 dispatch；unknown tool 被转成有界软错误，而不是让 run 崩掉。"],
            ["L286–295", "找到 Tool 后，通过显式 instance + handler 调用，便于静态组合有状态工具。"],
            ["L296–303", "handler 的类型错误被映射成协议错误；OOM 保留为硬失败。"],
            ["边界", "这段刻意不做权限。正式路径必须由 loop.run 先经过 ToolPolicy → Jail → ShellPolicy。"],
          ],
        },
        mapping: [
          ["模型可见", "name/schema", "ToolDefinition", "安全元数据不能发给模型"],
          ["本地能力", "AgentTool.execute + hooks", "ToolDescriptor + handler", "Zag 把 risk/workspace/shell 声明设为必填"],
          ["失败", "isError ToolResultMessage", "有界 code=... tool body", "都回灌，不吞异常"],
        ],
        gates: [
          "unknown tool、坏 JSON、缺字段都生成恰好一个 tool result，handler 调用次数为 0。",
          "被策略拒绝时磁盘不变化，下一轮模型能读到结构化 denial。",
          "Tool call ID 在 assistant、tool result、session round-trip 中保持一致。",
        ],
      },

      messages: {
        question: "应用账本可以很丰富，但 Provider 请求必须只有经过投影和验证的模型消息。",
        pseudo: raw`ledger_messages = transcript.all()

try:
    contextual = transform_context(ledger_messages)
catch:
    contextual = safe_fallback(ledger_messages)

llm_messages = []
for message in contextual:
    if message is model-compatible:
        llm_messages.append(convert(message))
    else if message has an explicit projection:
        llm_messages.extend(project(message))
    else:
        drop UI-only message

provider.chat(llm_messages)`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/agent-loop.ts",
          lines: "288–312",
          lineStart: 288,
          code: raw`\t// Apply context transform if configured (AgentMessage[] → AgentMessage[])
\tlet messages = context.messages;
\tif (config.transformContext) {
\t\tmessages = await config.transformContext(messages, signal);
\t}

\t// Convert to LLM-compatible messages (AgentMessage[] → Message[])
\tconst llmMessages = await config.convertToLlm(messages);

\t// Build LLM context
\tconst llmContext: Context = {
\t\tsystemPrompt: context.systemPrompt,
\t\tmessages: llmMessages,
\t\ttools: context.tools,
\t};

\t// Resolve API key (important for expiring tokens)
\tconst resolvedApiKey =
\t\t(config.getApiKey ? await config.getApiKey(config.model.provider) : undefined) || config.apiKey;

\tconst response = await streamFunction(config.model, llmContext, {
\t\t...config,
\t\tapiKey: resolvedApiKey,
\t\tsignal,
\t});`,
          explain: [
            ["L288–292", "第一道闸门仍在 AgentMessage 世界里，可做裁剪、压缩或上下文注入。"],
            ["L294–295", "第二道闸门把自定义/UI 消息过滤或投影成 Provider 能理解的 Message。"],
            ["L297–302", "最终请求只由 system、已投影 messages 和模型可见 tools 构成。"],
            ["L304–312", "鉴权在每次请求前解析，支持会过期的 token；signal 同时向下传递。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现（边界更窄）",
          statusDetail: "Canonical Message/Transcript 已实现；尚无 Pi 式任意 UI 消息 union。",
          path: "packages/zag-agent-core/src/transcript.zig",
          lines: "37–69",
          lineStart: 37,
          code: raw`    /// Persist an assistant turn (text and optional tool_calls) into the ledger.
    pub fn appendAssistantTurn(self: *Transcript, turn: message.AssistantTurn) Error!void {
        const content = self.arena.dupe(u8, turn.content) catch return error.OutOfMemory;

        if (turn.tool_calls.len == 0) {
            self.messages.append(self.arena, message.Message.assistantText(content)) catch
                return error.OutOfMemory;
            return;
        }

        const calls = self.arena.alloc(message.ToolCall, turn.tool_calls.len) catch
            return error.OutOfMemory;
        for (turn.tool_calls, 0..) |c, i| {
            calls[i] = .{
                .id = self.arena.dupe(u8, c.id) catch return error.OutOfMemory,
                .name = self.arena.dupe(u8, c.name) catch return error.OutOfMemory,
                .arguments = self.arena.dupe(u8, c.arguments) catch return error.OutOfMemory,
            };
        }
        self.messages.append(self.arena, message.Message.assistantToolCalls(content, calls)) catch
            return error.OutOfMemory;
    }

    pub fn appendToolResult(
        self: *Transcript,
        tool_call_id: []const u8,
        content: []const u8,
    ) Error!void {
        // tool_call_id already lives in an earlier assistant message (same arena).
        const body = self.arena.dupe(u8, content) catch return error.OutOfMemory;
        self.messages.append(self.arena, message.Message.toolResult(tool_call_id, body)) catch
            return error.OutOfMemory;
    }`,
          explain: [
            ["L37–45", "Transcript 拥有 assistant 文本；无 tool call 时直接追加普通 assistant。"],
            ["L47–57", "tool call 的 ID/name/arguments 深拷贝进 transcript arena，避免借用 provider 临时内存。"],
            ["L60–68", "tool result 复用先前 call ID，并拥有结果 body；配对关系进入 canonical ledger。"],
            ["差异", "Zag 当前把产品观察事件放在 LoopEvent/Observer，而不是允许任意 UI-only Message 混入账本。"],
          ],
        },
        mapping: [
          ["账本类型", "AgentMessage 可扩展", "固定 canonical Message", "Zag 先缩小状态空间"],
          ["Provider 视图", "transform + convertToLlm", "ContextView + wire encoder", "都不直接 dump 产品状态"],
          ["所有权", "GC 对象", "Transcript arena 深拷贝", "Zig 必须显式保证生命周期"],
        ],
        gates: [
          "UI/Observer 事件不能出现在 Provider request body。",
          "每个 tool result 必须能找到唯一且更早的 assistant tool call ID。",
          "Provider 临时 arena 释放后，Transcript 内容仍完整可读。",
        ],
      },

      session: {
        question: "Session 负责可恢复真相；存储格式只是后端，不能反过来定义会话语义。",
        pseudo: raw`session.open_or_create(id)

append(entry):
    entry.parent = session.leaf
    storage.write(entry)
    storage.set_leaf(entry.id)

build_context():
    path = storage.path_to_root_or_compaction(session.leaf)
    projected = apply_entry_transforms(path)
    return project_entries_to_messages(projected)

branch(target):
    storage.set_leaf(target)
    next append creates a new child`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/session/session.ts",
          lines: "171–190",
          lineStart: 171,
          code: raw`\tgetEntry(id: string): Promise<SessionTreeEntry | undefined> {
\t\treturn this.storage.getEntry(id);
\t}

\tgetEntries(options?: SessionEntryCursorOptions): Promise<SessionTreeEntry[]> {
\t\treturn this.storage.getEntries(options);
\t}

\tasync getBranch(fromId?: string): Promise<SessionTreeEntry[]> {
\t\tconst leafId = fromId ?? (await this.storage.getLeafId());
\t\treturn this.storage.getPathToRootOrCompaction(leafId);
\t}

\tasync buildContextEntries(options: SessionContextBuildOptions = {}): Promise<SessionTreeEntry[]> {
\t\treturn buildContextEntries(await this.getBranch(), this.mergeContextBuildOptions(options));
\t}

\tasync buildContext(options: SessionContextBuildOptions = {}): Promise<SessionContext> {
\t\treturn buildSessionContext(await this.getBranch(), this.mergeContextBuildOptions(options));
\t}`,
          explain: [
            ["L171–177", "Session 只通过 SessionStorage 读 entry，不绑定 JSONL 或 SQLite。"],
            ["L179–182", "当前 branch 由 leaf 决定，并沿 parent 回溯到 root 或 compaction 边界。"],
            ["L184–190", "先变换 entry，再投影成模型 context；持久历史与模型视图不是同一个数组。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "部分实现",
          statusDetail: "JSONL create/resume、writer lease、原子保存已实现；Pi 式树/leaf/branch 尚未实现。",
          path: "packages/zag-coding-agent/src/agent.zig",
          lines: "114–133",
          lineStart: 114,
          code: raw`/// One conversation. Owns the transcript arena (heap-stable so Session is movable)
/// and, when persisted, the active writer lease for that path.
pub const Session = struct {
    gpa: std.mem.Allocator,
    io: Io,
    arena_impl: *std.heap.ArenaAllocator,
    transcript: transcript_mod.Transcript,
    /// Owned path for auto-save, or null for ephemeral.
    path: ?[]u8 = null,
    /// Active writer lease when ` + "`path`" + raw` is persisted.
    writer: ?session_store.Writer = null,
    /// Base system prompt (owned by session arena).
    base_system: []const u8 = "",
    /// Project instructions body (owned by session arena); empty if none.
    project_body: []const u8 = "",
    /// Which project file was loaded, if any.
    project_source: ?[]const u8 = null,
    compaction_gen: u32 = 0,
    /// Latest compaction summary for the session layer / header (arena-owned).
    compaction_summary: ?[]const u8 = null,`,
          explain: [
            ["L114–120", "Session 自己拥有 transcript arena，移动 Session 不会让内部切片悬空。"],
            ["L121–124", "path 可选；持久会话持有 writer lease，防止两个 writer 静默 last-write-wins。"],
            ["L125–133", "system/project/compaction 是独立层；恢复时可重建模型视图。"],
            ["缺口", "当前是线性 Transcript + JSONL，不应把它描述成 Pi 的树状 Session。"],
          ],
        },
        mapping: [
          ["领域对象", "Session tree + leaf", "Session + linear Transcript", "Zag 先完成单分支耐久性"],
          ["后端", "Memory / JSONL / SQLite", "JSONL session_store", "接口成熟后再决定是否拆 SQLite"],
          ["并发", "存储契约负责", "active writer lease", "两者都不能接受静默覆盖"],
        ],
        gates: [
          "create-existing、resume-missing、坏 schema、busy 必须是不同错误，原文件字节不变。",
          "保存失败不能留下一个被标记为成功但不可恢复的会话。",
          "若未来加入 branch，buildContext 必须只投影当前 leaf 路径。",
        ],
      },

      compaction: {
        question: "压缩不是删除历史，而是从耐久历史构造一个有预算、可解释、工具配对仍合法的模型视图。",
        pseudo: raw`if context_usage <= threshold:
    return full_view

cut = choose_legal_turn_boundary(history, keep_recent_budget)
old = history.before(cut)
tail = history.from(cut)
summary = summarize(old, previous_summary)

persist compaction_entry(
    summary,
    first_kept_entry = tail.first,
    tokens_before,
)

return project(summary, tail)`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/compaction/compaction.ts",
          lines: "640–670",
          lineStart: 640,
          code: raw`export function prepareCompaction(
\tpathEntries: SessionTreeEntry[],
\tsettings: CompactionSettings,
): Result<CompactionPreparation | undefined, CompactionError> {
\tif (pathEntries.length === 0 || pathEntries[pathEntries.length - 1].type === "compaction") {
\t\treturn ok(undefined);
\t}

\tlet prevCompactionIndex = -1;
\tfor (let i = pathEntries.length - 1; i >= 0; i--) {
\t\tif (pathEntries[i].type === "compaction") {
\t\t\tprevCompactionIndex = i;
\t\t\tbreak;
\t\t}
\t}

\tlet previousSummary: string | undefined;
\tlet boundaryStart = 0;
\tif (prevCompactionIndex >= 0) {
\t\tconst prevCompaction = pathEntries[prevCompactionIndex] as CompactionEntry;
\t\tpreviousSummary = prevCompaction.summary;
\t\tconst firstKeptEntryIndex = prevCompaction.firstKeptEntryId
\t\t\t? pathEntries.findIndex((entry) => entry.id === prevCompaction.firstKeptEntryId)
\t\t\t: -1;
\t\tboundaryStart = firstKeptEntryIndex >= 0 ? firstKeptEntryIndex : prevCompactionIndex + 1;
\t}
\tconst boundaryEnd = pathEntries.length;

\tconst tokensBefore = estimateContextTokens(buildSessionContext(pathEntries).messages).tokens;

\tconst cutPoint = findCutPoint(pathEntries, boundaryStart, boundaryEnd, settings.keepRecentTokens);`,
          explain: [
            ["L640–646", "空历史或刚压过的 leaf 不重复压，避免摘要套摘要的无意义循环。"],
            ["L648–665", "找到上一条 compaction，并从其 firstKeptEntry 继续，保留摘要谱系。"],
            ["L668–670", "先估算压前 token，再在合法 turn 边界选择保留尾部。"],
            ["后续", "compact() 调模型生成 summary，并把 firstKeptEntryId、retainedTail、fileOps 写入 entry。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现（策略不同）",
          statusDetail: "确定性 ContextView 压缩已实现；不是 Pi 的模型生成摘要。",
          path: "packages/zag-agent-core/src/context.zig",
          lines: "262–279",
          lineStart: 262,
          code: raw`    // Fail closed on malformed tool bundles before any trim/provider path.
    try validateBodyHistory(body);

    // --- Stage A: count trim + legal Tool-bundle align ---
    var start: usize = 0;
    if (opts.max_tail_messages > 0 and body.len > opts.max_tail_messages) {
        start = body.len - opts.max_tail_messages;
    }
    start = try alignToLegalStart(body, start);

    // Layer cost without a new compaction summary (prior session layer may exist).
    var layer_chars: usize = if (use_layers)
        layerEstimate(layers, null)
    else
        estimateChars(transcript_systems);

    // --- Stage B: soft char trim under current layer cost ---
    start = try charTrimStart(body, start, layer_chars, opts);`,
          explain: [
            ["L262–263", "先验证 assistant tool call 与 tool result bundle；坏历史在 Provider 前 fail closed。"],
            ["L265–270", "按消息数裁尾后，再把起点对齐到完整 tool bundle，绝不从孤儿 tool result 开始。"],
            ["L272–279", "预算包含 system/project/session/ephemeral 层，而不只数 transcript body。"],
            ["差异", "后续 fixed-point 构造有界启发式 summary；Pi 则调用模型做语义摘要。"],
          ],
        },
        mapping: [
          ["触发单位", "provider token usage", "char/message budget", "都要给 summary 与近期工作留余量"],
          ["摘要", "模型生成、写 compaction entry", "确定性有界摘要、记入 session meta", "不要宣称算法等价"],
          ["合法边界", "turn/cut point", "tool bundle alignment", "都不能制造孤儿 tool result"],
        ],
        gates: [
          "压缩前后 authoritative transcript 不被原地改坏。",
          "返回视图首条非 system 消息不能是孤立 tool result。",
          "最终 dropped、summary、session meta 与 trace 在成功路径一致。",
        ],
      },

      harness: {
        question: "Loop 只管转；Harness 在每次 run 前冻结配置，并负责把产品策略适配成内核端口。",
        pseudo: raw`prompt(text):
    require phase == idle
    phase = turn
    snapshot = freeze(
        model, tools, system_prompt,
        stream_options, resources, context
    )

    try:
        result = loop.run(snapshot.ports, session.transcript)
        persist(session, result)
        emit_terminal(result)
        return result
    finally:
        phase = idle
        flush_pending_writes()`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/agent-harness.ts",
          lines: "354–387",
          lineStart: 354,
          code: raw`\tprivate async createTurnState(): Promise<AgentHarnessTurnState<TContext, TSkill, TPromptTemplate, TTool>> {
\t\tconst context = await this.session.buildContext();
\t\tconst resources = this.getResources();
\t\tconst sessionMetadata = await this.session.getMetadata();
\t\tconst toolContext = await this.resolveToolContext();
\t\tconst tools = [...this.tools.values()];
\t\tconst activeTools = this.activeToolNames
\t\t\t.map((name) => this.tools.get(name))
\t\t\t.filter((tool): tool is TTool => tool !== undefined);
\t\tlet systemPrompt = "You are a helpful assistant.";
\t\tif (typeof this.systemPrompt === "string") {
\t\t\tsystemPrompt = this.systemPrompt;
\t\t} else if (this.systemPrompt) {
\t\t\tsystemPrompt = await this.systemPrompt({
\t\t\t\tsession: this.session,
\t\t\t\tmodel: this.model,
\t\t\t\tthinkingLevel: this.thinkingLevel,
\t\t\t\tactiveTools,
\t\t\t\tresources,
\t\t\t});
\t\t}
\t\treturn {
\t\t\tmessages: context.messages,
\t\t\tresources,
\t\t\ttoolContext,
\t\t\tstreamOptions: cloneStreamOptions(this.streamOptions),
\t\t\tsessionId: sessionMetadata.id,
\t\t\tsystemPrompt,
\t\t\tmodel: this.model,
\t\t\tthinkingLevel: this.thinkingLevel,
\t\t\ttools,
\t\t\tactiveTools,
\t\t};
\t}`,
          explain: [
            ["L354–362", "turn 开始时一次性收集 session context、resources、tool context 和 active tools。"],
            ["L363–373", "动态 system prompt 也只在快照构建时求值一次，本轮不会中途漂移。"],
            ["L374–387", "返回的是完整 turn snapshot；streamOptions 被 clone，setter 只影响以后 turn。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "部分实现",
          statusDetail: "Agent/Session/RunBridge 已实现；尚无 Pi 同等的 mutable phase/config/queue API。",
          path: "packages/zag-coding-agent/src/agent.zig",
          lines: "394–420",
          lineStart: 394,
          code: raw`    /// Build the ` + "`loop.Deps`" + raw` borrowing this bridge's fields. The caller must
    /// keep this ` + "`RunBridge`" + raw` alive and unmoved for the duration of ` + "`loop.run`" + raw`.
    fn deps(self: *RunBridge) loop.Deps {
        const a = self.agent;
        return .{
            .gpa = a.gpa,
            .provider = a.provider,
            .toolset = a.effectiveToolset(),
            .tool_ctx = .{
                .allocator = a.gpa,
                .io = a.io,
                .cwd = Io.Dir.cwd(),
            },
            .tool_policy = .{ .ptr = self, .vtable = &bridge_policy_vtable },
            .jail = .{ .ptr = null, .vtable = jail_mod.WorkspaceGuardAdapter.vtable() },
            .shell_policy = shell_policy_port.ShellPolicy.fromMode(a.options.shell_policy),
            .context_view = .{ .ptr = self, .vtable = &bridge_context_vtable },
            .event_sink = .{ .ptr = self, .vtable = &bridge_sink_vtable },
            .options = .{
                .max_turns = a.options.max_turns,
                .chat_retries = a.options.chat_retries,
                .retry_base_delay_ms = a.options.retry_base_delay_ms,
                .cancel = &a.cancel,
                .provider_timeout_ms = a.options.provider_timeout_ms,
            },
        };
    }`,
          explain: [
            ["L394–396", "RunBridge 的地址在同步 run 期间稳定，五个 type-erased seam 可以安全借用它。"],
            ["L398–407", "产品层把 allocator、Provider、Toolset 与实际 cwd 组装给薄内核。"],
            ["L407–411", "ToolPolicy、Jail、ShellPolicy、ContextView、LoopEventSink 全是必需依赖，没有隐式 allow。"],
            ["L412–419", "每次 reply 把 turn/retry/cancel/deadline 选项冻结进 Deps。"],
          ],
        },
        mapping: [
          ["冻结点", "createTurnState", "RunBridge.deps", "都在进入 loop 前形成稳定视图"],
          ["可变配置", "setter + pending writes", "Agent.Options 为主", "Zag 当前控制面更小"],
          ["产品适配", "hooks/config", "五个显式 seam", "Zag 用窄端口保持 core 薄"],
        ],
        gates: [
          "run 进行中修改配置，当前请求不能读取到半新半旧状态。",
          "五个安全/上下文/事件 seam 缺失时应编译失败或显式拒绝，不能默认 allow。",
          "session save 必须早于 success terminal；保存失败不能留下 ok=true。",
        ],
      },

      control: {
        question: "Cancel 是停止当前工作；steering 是下轮改方向；follow-up 是本来结束后再开一轮。",
        pseudo: raw`during_run:
    if cancel_requested:
        stop provider or next safe boundary
        backfill pending tool results as cancelled
        finish with cancelled terminal

    after each turn:
        if should_stop_after_turn(): finish
        if steering_queue not empty:
            inject steering before next model call

when agent would otherwise stop:
    if follow_up_queue not empty:
        inject follow_up and continue outer loop
    else:
        finish`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/agent-loop.ts",
          lines: "247–268",
          lineStart: 247,
          code: raw`\t\t\tif (
\t\t\t\tawait config.shouldStopAfterTurn?.({
\t\t\t\t\tmessage,
\t\t\t\t\ttoolResults,
\t\t\t\t\tcontext: currentContext,
\t\t\t\t\tnewMessages,
\t\t\t\t})
\t\t\t) {
\t\t\t\tawait emit({ type: "agent_end", messages: newMessages });
\t\t\t\treturn;
\t\t\t}

\t\t\tpendingMessages = (await config.getSteeringMessages?.()) || [];
\t\t}

\t\t// Agent would stop here. Check for follow-up messages.
\t\tconst followUpMessages = (await config.getFollowUpMessages?.()) || [];
\t\tif (followUpMessages.length > 0) {
\t\t\t// Set as pending so inner loop processes them
\t\t\tpendingMessages = followUpMessages;
\t\t\tcontinue;
\t\t}`,
          explain: [
            ["L247–257", "shouldStopAfterTurn 是优雅停止：当前 assistant 与 tools 已完整结束。"],
            ["L259", "steering 在内层循环 drain，进入下一次模型调用前注入。"],
            ["L262–268", "follow-up 只在 agent 本来会结束时检查；有消息就重启外层循环。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "仅 cancel 已实现",
          statusDetail: "cooperative cancel 与 pending-tool backfill 已实现；steering/follow-up 队列尚未实现。",
          path: "packages/zag-agent-core/src/loop.zig",
          lines: "279–293",
          lineStart: 279,
          code: raw`        while (call_index < calls.len) : (call_index += 1) {
            if (isCancelled(deps_run.options)) {
                try finishRemainingCancelled(deps_run, transcript, calls[call_index..]);
                return .{
                    .final_text = last_text,
                    .turns = turns,
                    .usage = usage_total,
                    .stop_reason = .cancelled,
                };
            }

            const call = calls[call_index];
            try executeOneTool(deps_run, transcript, registry, call);
        }
    }`,
          explain: [
            ["L279–288", "每个 tool 之间检查 cancel；未执行的 calls 全部补 cancelled result，再返回 cancelled。"],
            ["L290–293", "已开始的同步 handler 不会被强杀；当前保证的是 turn/tool 边界 cooperative cancel。"],
            ["入口", "Agent.requestCancel() 位于 agent.zig:719–723，可由信号线程安全设置 flag。"],
            ["缺口", "当前源码没有 steering/follow-up queue，不能把 Pi 的双队列写成 Zag 已实现能力。"],
          ],
        },
        mapping: [
          ["Cancel", "AbortSignal 贯穿 stream/tool", "Flag + RequestControl + safe boundaries", "Zag 不宣称 mid-handler preemption"],
          ["Steering", "已实现队列", "未实现", "以后应在下一 provider 前注入"],
          ["Follow-up", "已实现外层队列", "未实现", "以后应只在自然结束点 drain"],
        ],
        gates: [
          "cancel 后每个已接受 tool call 仍有唯一 result，未开始 handler 调用次数为 0。",
          "Zag 加 steering 前，必须测试它不会跳过当前已请求 tools。",
          "Zag 加 follow-up 前，必须测试 one-at-a-time/all 队列顺序与唯一 terminal。",
        ],
      },

      resources: {
        question: "被动资源扩展的是模型可见说明，不应因为被发现就获得代码执行权。",
        pseudo: raw`discover(resource_roots):
    files = deterministic_walk(resource_roots)
    validate names, metadata, sizes, containment
    resolve conflicts with documented precedence
    return resources + diagnostics

at turn snapshot:
    visible = resources not disabled
    system_prompt += compact_index(visible)

when user/model invokes one resource:
    read its full instructions
    expand deterministically
    any resulting tool call still uses normal safety gates`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/skills.ts",
          lines: "49–75",
          lineStart: 49,
          code: raw`export async function loadSkills(
\tenv: ExecutionEnv,
\tdirs: string | string[],
): Promise<{ skills: Skill[]; diagnostics: SkillDiagnostic[] }> {
\tconst skills: Skill[] = [];
\tconst diagnostics: SkillDiagnostic[] = [];
\tfor (const dir of Array.isArray(dirs) ? dirs : [dirs]) {
\t\tconst rootInfoResult = await env.fileInfo(dir);
\t\tif (!rootInfoResult.ok) {
\t\t\tif (rootInfoResult.error.code !== "not_found") {
\t\t\t\tdiagnostics.push({
\t\t\t\t\ttype: "warning",
\t\t\t\t\tcode: "file_info_failed",
\t\t\t\t\tmessage: rootInfoResult.error.message,
\t\t\t\t\tpath: dir,
\t\t\t\t});
\t\t\t}
\t\t\tcontinue;
\t\t}
\t\tconst rootInfo = rootInfoResult.value;
\t\tif ((await resolveKind(env, rootInfo, diagnostics)) !== "directory") continue;
\t\tconst result = await loadSkillsFromDirInternal(env, rootInfo.path, true, ignore(), rootInfo.path);
\t\tskills.push(...result.skills);
\t\tdiagnostics.push(...result.diagnostics);
\t}
\treturn { skills, diagnostics };
}`,
          explain: [
            ["L49–55", "加载返回 skills 与 diagnostics；坏资源不必让整个产品无法启动。"],
            ["L56–68", "缺失目录可跳过，其它 fileInfo 错误必须形成可见诊断。"],
            ["L69–74", "只递归目录，并把内部解析诊断聚合；OS 访问经 ExecutionEnv。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "项目规则已实现；E1 规划中",
          statusDetail: "AGENTS.md/README 注入已实现；Skill 与 Prompt Template loader 尚未实现。",
          path: "packages/zag-coding-agent/src/project.zig",
          lines: "55–73",
          lineStart: 55,
          code: raw`/// Merge base system prompt + optional project block into one string (arena/gpa owned).
pub fn composeSystemPrompt(
    gpa: std.mem.Allocator,
    base_system: []const u8,
    project: ?Loaded,
) error{OutOfMemory}![]u8 {
    if (project) |p| {
        return std.fmt.allocPrint(gpa,
            \\{s}
            \\
            \\# Project instructions (from {s})
            \\
            \\The following project-specific rules take precedence when they do not conflict with safety or tool protocols:
            \\
            \\{s}
        , .{ base_system, p.source, p.body });
    }
    return gpa.dupe(u8, base_system);
}`,
          explain: [
            ["L55–60", "函数只组合文本并明确返回所有权；没有加载或执行任意 Zig/脚本。"],
            ["L61–70", "项目规则进入 system 层，并明确不能覆盖 safety/tool protocol。"],
            ["L72", "没有项目文件时仍复制 base prompt，调用者拿到一致的 owned 结果。"],
            ["规划证据", "docs/modules/extensions.md:104–133 把 Skills/Prompt Templates 明确列为 E1 planned。"],
          ],
        },
        mapping: [
          ["项目规则", "context files/resources", "AGENTS.md/README", "Zag 已有最小 system layer"],
          ["Skill", "SKILL.md loader", "规划中", "先做确定性发现、预算、trust"],
          ["Prompt Template", "已实现", "规划中", "只做非递归确定性展开"],
        ],
        gates: [
          "资源发现顺序、冲突处理和诊断在不同机器上保持确定。",
          "文件大小、总 prompt 预算、symlink containment 与项目 trust 都有测试。",
          "禁用全部资源时行为中性；资源内容诱导的工具仍走普通安全链。",
        ],
      },

      model: {
        question: "Provider 是可替换端口；wire adapter 负责厂商差异，Loop 不应 import HTTP 客户端。",
        pseudo: raw`interface Provider:
    chat(messages, tool_definitions, control) -> AssistantTurn

loop:
    view = context_view.project(transcript)
    definitions = tools.model_visible_only()
    turn = provider.chat(view, definitions, cancel_and_deadline)
    validate_complete_turn(turn)
    append(turn)

wire_adapter:
    encode vendor request
    stream or request
    parse vendor response
    map vendor errors to canonical errors`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/agent-harness.ts",
          lines: "400–428",
          lineStart: 400,
          code: raw`\tprivate createStreamFn(
\t\tgetTurnState: () => AgentHarnessTurnState<TContext, TSkill, TPromptTemplate, TTool>,
\t): StreamFn {
\t\treturn async (model, context, streamOptions) => {
\t\t\tconst turnState = getTurnState();
\t\t\tconst snapshotOptions: AgentHarnessStreamOptions = { ...turnState.streamOptions };
\t\t\tconst requestOptions = await this.emitBeforeProviderRequest(model, turnState.sessionId, snapshotOptions);
\t\t\treturn this.models.streamSimple(model, context, {
\t\t\t\tcacheRetention: requestOptions.cacheRetention,
\t\t\t\theaders: requestOptions.headers,
\t\t\t\tmaxRetries: requestOptions.maxRetries,
\t\t\t\tmaxRetryDelayMs: requestOptions.maxRetryDelayMs,
\t\t\t\tmetadata: requestOptions.metadata,
\t\t\t\tonPayload: async (payload) => await this.emitBeforeProviderPayload(model, payload),
\t\t\t\tonResponse: async (response) => {
\t\t\t\t\tconst headers = { ...(response.headers as Record<string, string>) };
\t\t\t\t\tawait this.emitOwn(
\t\t\t\t\t\t{ type: "after_provider_response", status: response.status, headers },
\t\t\t\t\t\tstreamOptions?.signal,
\t\t\t\t\t);
\t\t\t\t},
\t\t\t\treasoning: streamOptions?.reasoning,
\t\t\t\tsignal: streamOptions?.signal,
\t\t\t\tsessionId: turnState.sessionId,
\t\t\t\ttimeoutMs: requestOptions.timeoutMs,
\t\t\t\ttransport: requestOptions.transport,
\t\t\t});
\t\t};
\t}`,
          explain: [
            ["L400–406", "StreamFn 闭包从 turn snapshot 取状态，并允许 provider_request hook 修改有限请求选项。"],
            ["L407–414", "重试、cache、headers、metadata 都属于模型面，不进入 loop 的业务状态机。"],
            ["L415–425", "payload/response 观测与 signal/timeout 被透传，但 loop 只看到统一事件流。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现",
          statusDetail: "纯 Provider vtable + WireProvider/WireAdapter 已实现，支持 stream 与 canonical error。",
          path: "packages/zag-agent-core/src/provider.zig",
          lines: "21–45",
          lineStart: 21,
          code: raw`pub const VTable = struct {
    chat: *const fn (
        ptr: *anyopaque,
        arena: std.mem.Allocator,
        messages: []const message.Message,
        tools: []const tool.Definition,
        control: RequestControl,
    ) ChatError!message.AssistantTurn,
};

/// Type-erased model chat port used by the loop.
pub const Provider = struct {
    ptr: *anyopaque,
    vtable: *const VTable,

    pub fn chat(
        self: Provider,
        arena: std.mem.Allocator,
        messages: []const message.Message,
        tools: []const tool.Definition,
        control: RequestControl,
    ) ChatError!message.AssistantTurn {
        return self.vtable.chat(self.ptr, arena, messages, tools, control);
    }
};`,
          explain: [
            ["L21–29", "Provider 输入只有 canonical messages、模型可见 ToolDefinition 与 RequestControl。"],
            ["L31–34", "ptr + vtable 做 type erasure；core 不依赖具体 wire client 类型。"],
            ["L36–44", "chat 返回完整 AssistantTurn；厂商错误先映射到有限 ChatError。"],
            ["装配", "coding-agent/wire_provider.zig 把 zag-ai WireAdapter 绑定到这个端口，并可选择 chatStream。"],
          ],
        },
        mapping: [
          ["Kernel port", "StreamFn", "Provider vtable", "形式不同，依赖方向相同"],
          ["厂商层", "pi-ai Models.streamSimple", "zag-ai WireAdapter", "都负责 wire/parser/auth"],
          ["取消", "AbortSignal", "RequestControl", "Zag 还显式携带 monotonic deadline"],
        ],
        gates: [
          "Core 依赖图中不得出现 openai/anthropic/http wire 实现。",
          "固定响应字节必须映射到相同 AssistantTurn、tool IDs 与 canonical error。",
          "不完整 stream/tool arguments 必须拒绝整轮，不能执行半截调用。",
        ],
      },

      product: {
        question: "产品模式应该复用同一 Agent 语义，只改变输入、输出和生命周期所有者。",
        pseudo: raw`runtime = create_agent_runtime(shared_config)

switch product_mode:
    interactive:
        render(events); read_next_prompt()
    print_or_json:
        run_once(); serialize_terminal()
    rpc:
        read_commands_forever(); correlate_responses()
    sdk:
        caller owns runtime and invokes typed API

all modes:
    use the same loop, tool policy, transcript and stop reasons`,
        pi: {
          language: "TypeScript",
          path: "packages/coding-agent/src/index.ts",
          lines: "326–344",
          lineStart: 326,
          code: raw`// Main entry point
export { type MainOptions, main } from "./main.ts";
// Run modes for programmatic SDK usage
export {
\tInteractiveMode,
\ttype InteractiveModeOptions,
\ttype ModelInfo,
\ttype PrintModeOptions,
\tRpcClient,
\ttype RpcClientOptions,
\ttype RpcCommand,
\ttype RpcEventListener,
\ttype RpcExtensionUIRequest,
\ttype RpcExtensionUIResponse,
\ttype RpcResponse,
\ttype RpcSessionState,
\trunPrintMode,
\trunRpcMode,
} from "./modes/index.ts";`,
          explain: [
            ["L326–327", "main 是产品入口，但核心能力同时作为库导出。"],
            ["L328–344", "Interactive、Print/JSON、RPC 的入口与类型共享同一个 coding-agent 包。"],
            ["边界", "不同模式负责 IO；AgentSession/loop/tool/session 的语义不应各写一份。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "部分实现",
          statusDetail: "REPL、one-shot、headless JSON/NDJSON、Zig SDK 已实现；TUI 与双向 RPC 未实现。",
          path: "packages/zag-cli/src/cli.zig",
          lines: "359–375",
          lineStart: 359,
          code: raw`    if (headless_mode) |mode| {
        if (prompt_parts.items.len == 0) {
            std.log.err("headless mode requires a prompt", .{});
            std.process.exit(2);
        }
        const prompt = try std.mem.join(arena, " ", prompt_parts.items);
        try runOneShotHeadless(gpa, io, &agent, prompt, session_path, open_mode, !no_project, mode, &headless_writer);
        return;
    }

    if (prompt_parts.items.len > 0) {
        const prompt = try std.mem.join(arena, " ", prompt_parts.items);
        try runOneShot(&agent, prompt, verbose, session_path, open_mode, !no_project);
        return;
    }

    try runRepl(&agent, io, permission_mode, session_path, open_mode, !no_project, &sigint_guard);`,
          explain: [
            ["L359–367", "--json/--json-stream 必须 one-shot，并交给独立 headless writer 维护协议真相。"],
            ["L369–373", "有 positional prompt 时走普通 one-shot；不复制 Agent loop。"],
            ["L375", "无 prompt 才进入 REPL，同一个 Agent/Session 被多轮复用。"],
            ["缺口", "headless-v1 是输出协议，不是长期双向 RPC；当前也没有 Pi TUI 等价物。"],
          ],
        },
        mapping: [
          ["交互", "完整 TUI", "文本 REPL", "同用 Agent，产品壳成熟度不同"],
          ["自动化", "print / JSON", "one-shot / headless-v1", "都要 stdout 协议干净"],
          ["嵌入/进程", "SDK + RPC", "Zig SDK；RPC planned", "不要把 NDJSON 输出误叫双向 RPC"],
        ],
        gates: [
          "同一 fake Provider 在 REPL、one-shot、headless、SDK 下得到同一 stop reason 与文件结果。",
          "headless stdout 只能出现合法协议行，日志与敏感信息只能走受控 stderr/trace。",
          "文档与 --help 不宣称尚未实现的 TUI 或 RPC。",
        ],
      },

      extensions: {
        question: "要复制的是扩展能力词汇，不是 TypeScript 热加载器；载体必须服从语言与信任边界。",
        pseudo: raw`load_extension(manifest, carrier):
    verify source, version, size and requested capabilities
    adapt exported tools/events/commands to canonical contracts
    validate every ToolDefinition and local capability descriptor
    reject duplicates or unknown metadata

invoke_tool(call):
    host policy always wins
    host jail always wins
    host shell policy always wins
    extension cannot mutate transcript or invent terminal success

carrier = E0 static | E1 passive | E2 process | E3 WASM`,
        pi: {
          language: "TypeScript",
          path: "packages/coding-agent/src/core/extensions/loader.ts",
          lines: "230–261",
          lineStart: 230,
          code: raw`function createExtensionAPI(
\textension: Extension,
\truntime: ExtensionRuntime,
\tcwd: string,
\teventBus: EventBus,
): ExtensionAPI {
\tconst api = {
\t\t// Registration methods - write to extension
\t\ton(event: string, handler: HandlerFn): void {
\t\t\truntime.assertActive();
\t\t\tconst list = extension.handlers.get(event) ?? [];
\t\t\tlist.push(handler);
\t\t\textension.handlers.set(event, list);
\t\t},

\t\tregisterTool(tool: ToolDefinition): void {
\t\t\truntime.assertActive();
\t\t\textension.tools.set(tool.name, {
\t\t\t\tdefinition: tool,
\t\t\t\tsourceInfo: extension.sourceInfo,
\t\t\t});
\t\t\truntime.refreshTools();
\t\t},

\t\tregisterCommand(name: string, options: Omit<RegisteredCommand, "name" | "sourceInfo">): void {
\t\t\truntime.assertActive();
\t\t\textension.commands.set(name, {
\t\t\t\tname,
\t\t\t\tsourceInfo: extension.sourceInfo,
\t\t\t\t...options,
\t\t\t});
\t\t},`,
          explain: [
            ["L230–237", "ExtensionAPI 是能力面；runtime 与 eventBus 由 host 注入。"],
            ["L238–243", "on 注册生命周期 handler，但调用前检查 context 是否仍 active。"],
            ["L245–252", "registerTool 记录来源并刷新工具集。"],
            ["L254–261", "commands 也是 host registry 数据；jiti 只是 factory 如何被加载，不是核心语义。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "partial",
          statusLabel: "E0 部分可用；E1–E3 规划中",
          statusDetail: "静态 Tool/Provider/Observer/Policy 组合已通过 SDK Gate；无运行时插件加载器。",
          path: "packages/zag-agent-core/src/tool.zig",
          lines: "114–137",
          lineStart: 114,
          code: raw`/// Public fallible registration input for dynamic adapters (MCP/plugins).
/// ` + "`capabilities`" + raw` is optional only at this boundary; missing → typed error.
pub const Registration = struct {
    definition: Definition,
    /// Required at validation time. Omitted/null fails closed.
    capabilities: ?ToolCapabilities = null,
    instance: ?*anyopaque = null,
    handler: Handler,
};

/// Build a validated ` + "`Tool`" + raw` from a registration. Fail closed on missing/invalid metadata.
pub fn buildTool(allocator: std.mem.Allocator, reg: Registration) RegistrationError!Tool {
    const caps = reg.capabilities orelse return error.MissingCapabilities;
    try validateDefinition(allocator, reg.definition);
    try validateCapabilities(caps);
    return .{
        .descriptor = .{
            .definition = reg.definition,
            .capabilities = caps,
        },
        .instance = reg.instance,
        .handler = reg.handler,
    };
}`,
          explain: [
            ["L114–122", "未来 MCP/process/WASM shim 与当前 E0 都要进入同一个 Registration 词汇。"],
            ["L124–128", "capabilities 缺失或矛盾会 typed fail closed，不能按工具名猜 risk。"],
            ["L129–137", "通过验证后才形成 ToolDescriptor + instance + handler。"],
            ["规划边界", "docs/modules/extensions.md 明确：E1 Skills、E2 process、E3 WASM 尚未实现，也不承诺动态 Zig ABI。"],
          ],
        },
        mapping: [
          ["同进程可信扩展", "TS factory/jiti", "E0 静态 Zig", "Zag 需要重编译，信任边界更诚实"],
          ["被动资源", "Skills/Templates", "E1 planned", "不需要嵌 JS VM"],
          ["可执行第三方", "npm/TS", "E2 process / E3 WASM planned", "先定协议、配额、取消、隔离 Gate"],
        ],
        gates: [
          "任意载体导入的 Tool 都必须经过同一 descriptor 校验和 host 安全链。",
          "E2 必须有 handshake、bounded framing、cancel→TERM→KILL→reap 与唯一 terminal。",
          "E3 在 engine Gate 前不作性能/安全声明，默认无 unrestricted WASI。",
        ],
      },

      safety: {
        question: "安全不能靠工具名或提示词；拒绝必须发生在 handler 前，并且失败也要成为模型可见事实。",
        pseudo: raw`descriptor = registry.resolve(call.name)
args = validate_once(call.arguments)

policy = tool_policy.check(descriptor, args)
if policy denies:
    return tool_result(permission_denied)

if descriptor uses workspace_path:
    if jail denies(realpath(args.path)):
        return tool_result(jail_deny)

if descriptor is shell_command:
    if shell_policy denies(args.command):
        return tool_result(shell_deny)

return execute_handler(descriptor, args)`,
        pi: {
          language: "TypeScript",
          path: "packages/agent/src/harness/agent-harness.ts",
          lines: "450–463",
          lineStart: 450,
          code: raw`\t\t\tconvertToLlm,
\t\t\ttransformContext: async (messages) => {
\t\t\t\tconst result = await this.emitHook({ type: "context", messages: [...messages] });
\t\t\t\treturn result?.messages ?? messages;
\t\t\t},
\t\t\tbeforeToolCall: async ({ toolCall, args }) => {
\t\t\t\tconst result = await this.emitHook({
\t\t\t\t\ttype: "tool_call",
\t\t\t\t\ttoolCallId: toolCall.id,
\t\t\t\t\ttoolName: toolCall.name,
\t\t\t\t\tinput: args as Record<string, unknown>,
\t\t\t\t});
\t\t\t\treturn result ? { block: result.block, reason: result.reason } : undefined;
\t\t\t},`,
          explain: [
            ["L450–454", "context hook 可观察/改写投影，但没有返回时保留原消息。"],
            ["L455–461", "beforeToolCall 把已解析的 ID/name/input 发给 hook。"],
            ["L462", "hook 只能返回 block/reason 给低层 loop；被 block 后由 loop 生成 error tool result。"],
            ["边界", "这是机制，不等于默认 OS sandbox。Pi 文档明确扩展和进程通常与用户同权。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "Trusted-host 安全链已实现",
          statusDetail: "ToolPolicy/Jail/ShellPolicy/redaction 已实现；高自治 OS sandbox 仍是后续 Gate。",
          path: "packages/zag-agent-core/src/loop.zig",
          lines: "365–388",
          lineStart: 365,
          code: raw`    // ToolPolicy (nonfallible): allow or structured deny.
    const outcome = deps.tool_policy.check(desc, call.arguments, path_owned);
    const allowed = outcome.decision == .allow;
    // policy_decision: Observer, then Trace permission.
    deps.event_sink.emit(.{
        .policy_decision = .{
            .tool_name = call.name,
            .allowed = allowed,
            .remembered = outcome.remembered,
            .risk = caps.risk.name(),
        },
    }) catch |err| return mapSinkEmit(err);

    if (!allowed) {
        const denied = if (outcome.plan_blocked)
            permissions.deniedMessageWithReason(deps.tool_ctx.allocator, call.name, .plan_mode) catch
                return error.OutOfMemory
        else
            permissions.deniedMessage(deps.tool_ctx.allocator, call.name) catch
                return error.OutOfMemory;
        defer deps.tool_ctx.allocator.free(denied);
        try finishTool(deps, transcript, call, denied);
        return;
    }`,
          explain: [
            ["L365–376", "策略读取 descriptor capabilities，不按 read_file/run_shell 名字猜风险；决定同时进入事件流。"],
            ["L378–388", "deny 被格式化成稳定 tool body，finishTool 回灌后立即返回，handler 不会运行。"],
            ["后续闸门", "同文件 L390–418 做 real containment jail，L420–440 做 shell command policy。顺序固定。"],
            ["边界", "当前安全声明是 single-user trusted host；没有把 workspace jail 冒充完整 OS sandbox。"],
          ],
        },
        mapping: [
          ["权限入口", "beforeToolCall hook", "required ToolPolicy port", "Zag 默认 ask，缺端口不默许"],
          ["路径隔离", "产品/容器方案", "symlink-aware Jail", "Zag 内建工作区 containment"],
          ["系统隔离", "Docker/Gondolin/OpenShell", "OS sandbox planned", "两边都必须诚实写明同权边界"],
        ],
        gates: [
          "deny 时 handler=0、目标字节不变、transcript/session/trace 都出现同一错误类别。",
          "绝对路径、..、escaping symlink 被拒绝，错误 body 不泄漏外部路径或文件内容。",
          "安全 hook/扩展只能收紧，不能绕过 ToolPolicy、Jail、ShellPolicy 或 redaction。",
        ],
      },

      evals: {
        question: "Harness 改动要用可重复行为题验收：不仅看日志有 tool call，还要断言最终答案与工作区真相。",
        pseudo: raw`fixture = isolated_workspace()
provider = fixed_fake_or_explicit_live_model()
agent = create_real_agent(provider, fixture)

result = agent.run(task)

assert result.terminal is truthful
assert transcript tool IDs and order
assert expected files changed
assert forbidden files unchanged
assert usage/events if part of contract
cleanup fixture even when run fails`,
        pi: {
          language: "TypeScript",
          path: "packages/evals/src/general-knowledge.eval.ts",
          lines: "1–15",
          lineStart: 1,
          code: raw`import { expect } from "vitest";
import { describeEval } from "vitest-evals";
import { piCodingAgentHarness } from "./pi-harness.ts";

describeEval("general knowledge", { harness: piCodingAgentHarness }, (it) => {
\tit("knows the capital of France", async ({ run }) => {
\t\tconst result = await run("What's the capital of France? Respond with only the city name.");

\t\texpect(result.output.trim()).toBe("Paris");
\t\texpect(result.errors).toEqual([]);
\t\texpect(result.usage.provider).toBe(process.env.PI_PROVIDER);
\t\texpect(result.usage.model).toBe(process.env.PI_MODEL);
\t\texpect(result.usage.totalTokens).toBeGreaterThan(0);
\t});
});`,
          explain: [
            ["L1–5", "describeEval 把题面绑定到 piCodingAgentHarness；后者创建真实 AgentSession。"],
            ["L6–9", "题面明确输出约束，断言对准用户可见结果。"],
            ["L10–13", "同时验证无错误与实际 provider/model/usage，避免静默 fallback。"],
            ["夹具", "pi-harness.ts 使用临时 workspace、内存 SessionManager，并在成功/失败路径都清理。"],
          ],
        },
        zag: {
          language: "Zig",
          status: "implemented",
          statusLabel: "已实现",
          statusDetail: "golden、fault、security、provider contract 与真实进程 headless fixtures 已存在。",
          path: "packages/zag-coding-agent/src/golden_tests.zig",
          lines: "61–79",
          lineStart: 61,
          code: raw`    var mock: Mock = .{};
    const provider = provider_mod.Provider{
        .ptr = &mock,
        .vtable = &.{ .chat = Mock.chat },
    };

    var agent = try agent_mod.Agent.init(gpa, io, provider, .{
        .permission_mode = .yolo,
        .verbose = false,
    });
    defer agent.deinit();

    const owned = try agent.complete("You are a test agent.", "What is in build.zig?");
    defer owned.deinit(gpa);

    try std.testing.expect(owned.stop_reason == .completed);
    try std.testing.expectEqualStrings("build.zig defines the monorepo", owned.final_text);

    // Assert tool sequence from session would require keeping session; instead`,
          explain: [
            ["L61–65", "测试注入固定状态机 Provider，不访问公网，也不会消耗真实 token。"],
            ["L67–71", "仍创建真实 coding Agent；只有模型端被替换。"],
            ["L72–76", "运行公开 complete API，并断言 terminal 与用户可见 final_text。"],
            ["后续", "同一测试再用 Session.reply 检查 list_dir → read_file 的真实 transcript 工具顺序。"],
          ],
        },
        mapping: [
          ["模型选择", "live eval 显式 provider/model", "多数 deterministic fake", "两类测试互补，不互相替代"],
          ["夹具", "vitest-evals + temp workspace", "Zig tests + tmpDir/process fixtures", "都隔离副作用"],
          ["断言", "output/errors/usage", "terminal/transcript/files/trace", "Zag 当前更偏生产不变量"],
        ],
        gates: [
          "默认 CI 不访问真实 Provider；live eval 必须显式选择模型且不可 fallback。",
          "行为题同时断言最终答案、文件状态和唯一终态，不只断言曾调用工具。",
          "失败夹具永久保留；不得为了变绿而削弱原有不变量。",
        ],
      },
    },
  };
})();
