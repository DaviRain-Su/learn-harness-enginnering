/**
 * Interactive / animated diagrams for Lesson 1 (agent loop).
 */
window.PI_DIAGRAMS = (function () {
  const SIMPLE_STEPS = [
    { id: "agent_start", label: "agent_start", kind: "run", note: "一次 prompt 开始" },
    { id: "turn_start", label: "turn_start", kind: "turn", note: "第一轮 turn" },
    { id: "user_msg", label: "user message", kind: "msg", note: "你的 Hello 写入账本" },
    { id: "llm", label: "stream LLM…", kind: "llm", note: "message_update 流式输出" },
    { id: "asst_end", label: "assistant end", kind: "msg", note: "无 toolCall" },
    { id: "turn_end", label: "turn_end", kind: "turn", note: "toolResults: []" },
    { id: "agent_end", label: "agent_end", kind: "run", note: "整次 run 结束" },
  ];

  const TOOL_STEPS = [
    { id: "agent_start", label: "agent_start", kind: "run", note: "prompt: Read config.json" },
    { id: "t1_start", label: "turn 1 start", kind: "turn", note: "第一轮" },
    { id: "user", label: "user message", kind: "msg", note: "用户请求" },
    { id: "asst_tools", label: "assistant + toolCall", kind: "llm", note: "模型决定 call read" },
    { id: "tool_run", label: "tool_execution", kind: "tool", note: "harness 执行 read" },
    { id: "tool_res", label: "toolResult → transcript", kind: "msg", note: "结果回灌账本" },
    { id: "t1_end", label: "turn 1 end", kind: "turn", note: "本 turn 完成" },
    { id: "t2_start", label: "turn 2 start", kind: "turn", note: "自动再开一轮" },
    { id: "final", label: "assistant 最终回答", kind: "llm", note: "基于 tool 结果" },
    { id: "t2_end", label: "turn 2 end", kind: "turn", note: "无更多 tool" },
    { id: "agent_end", label: "agent_end", kind: "run", note: "run 结束" },
  ];

  function layersSvg() {
    return `
    <div class="diag" data-diag="layers">
      <div class="diag-head">
        <h3>三层边界</h3>
        <p>一次 prompt = 一个 Agent run；run 里有多个 Turn；Turn 里有多条 Message。</p>
      </div>
      <svg class="diag-svg" viewBox="0 0 640 280" role="img" aria-label="三层边界示意图">
        <defs>
          <linearGradient id="g-run" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="var(--copper)" stop-opacity="0.18"/>
            <stop offset="100%" stop-color="var(--copper)" stop-opacity="0.05"/>
          </linearGradient>
          <linearGradient id="g-turn" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="var(--signal)" stop-opacity="0.16"/>
            <stop offset="100%" stop-color="var(--signal)" stop-opacity="0.04"/>
          </linearGradient>
        </defs>
        <!-- Agent run -->
        <rect class="box-run anim-fade" x="24" y="24" width="592" height="232" rx="14" fill="url(#g-run)" stroke="var(--copper)" stroke-width="2"/>
        <text x="44" y="52" class="svg-label copper">Agent run · agent_start → agent_end</text>

        <!-- Turn 1 -->
        <rect class="box-turn anim-fade d1" x="48" y="72" width="260" height="160" rx="12" fill="url(#g-turn)" stroke="var(--signal)" stroke-width="1.5"/>
        <text x="64" y="96" class="svg-label signal">Turn 1</text>
        <rect class="msg-chip anim-pop d2" x="64" y="112" width="100" height="28" rx="6"/>
        <text x="78" y="130" class="svg-chip">user</text>
        <rect class="msg-chip asst anim-pop d3" x="176" y="112" width="110" height="28" rx="6"/>
        <text x="188" y="130" class="svg-chip">assistant</text>
        <rect class="msg-chip tool anim-pop d4" x="64" y="156" width="130" height="28" rx="6"/>
        <text x="78" y="174" class="svg-chip">toolResult</text>
        <text x="64" y="214" class="svg-hint">turn_start … turn_end</text>

        <!-- Turn 2 -->
        <rect class="box-turn anim-fade d2" x="332" y="72" width="260" height="160" rx="12" fill="url(#g-turn)" stroke="var(--signal)" stroke-width="1.5"/>
        <text x="348" y="96" class="svg-label signal">Turn 2（可选）</text>
        <rect class="msg-chip asst anim-pop d4" x="348" y="130" width="140" height="28" rx="6"/>
        <text x="362" y="148" class="svg-chip">assistant 最终答</text>
        <text x="348" y="214" class="svg-hint">有 tool 才会自动开</text>

        <!-- pulse token -->
        <circle class="token pulse" r="7" cx="180" cy="126">
          <animateMotion dur="5s" repeatCount="indefinite"
            path="M0,0 L80,0 L-40,44 L320,-20 L0,0" />
        </circle>
      </svg>
    </div>`;
  }

  function loopCycleSvg() {
    return `
    <div class="diag" data-diag="loop">
      <div class="diag-head">
        <h3>最小真理 · 循环</h3>
        <p>模型提议 tool；harness 执行并回灌；有 tool 就再调模型。</p>
      </div>
      <svg class="diag-svg loop-svg" viewBox="0 0 640 300" role="img" aria-label="agent loop 循环图">
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="var(--copper)"/>
          </marker>
        </defs>

        <rect class="node llm" x="240" y="24" width="160" height="56" rx="12"/>
        <text x="320" y="50" text-anchor="middle" class="node-t">LLM / 模型</text>
        <text x="320" y="68" text-anchor="middle" class="node-s">决定 call tool？</text>

        <rect class="node harness" x="40" y="150" width="160" height="56" rx="12"/>
        <text x="120" y="176" text-anchor="middle" class="node-t">Harness</text>
        <text x="120" y="194" text-anchor="middle" class="node-s">执行 tools</text>

        <rect class="node book" x="440" y="150" width="160" height="56" rx="12"/>
        <text x="520" y="176" text-anchor="middle" class="node-t">Transcript</text>
        <text x="520" y="194" text-anchor="middle" class="node-s">账本 / context</text>

        <rect class="node user" x="240" y="230" width="160" height="48" rx="12"/>
        <text x="320" y="258" text-anchor="middle" class="node-t">User prompt</text>

        <!-- edges -->
        <path class="edge" d="M320 80 L320 120 L120 120 L120 150" marker-end="url(#arrow)"/>
        <path class="edge" d="M200 178 L440 178" marker-end="url(#arrow)"/>
        <path class="edge" d="M520 150 L520 100 L400 100 L400 80" marker-end="url(#arrow)"/>
        <path class="edge dash" d="M320 80 L400 80" marker-end="url(#arrow)"/>
        <path class="edge" d="M320 230 L320 200 L520 200 L520 206" opacity="0"/>
        <path class="edge" d="M320 230 L320 210" />
        <path class="edge" d="M320 210 L120 210 L120 206" marker-end="url(#arrow)"/>
        <path class="edge" d="M400 258 L520 258 L520 206" marker-end="url(#arrow)"/>
        <path class="edge" d="M240 254 L120 254 L120 206" opacity="0.3"/>

        <text x="150" y="112" class="edge-label">有 toolCall</text>
        <text x="300" y="168" class="edge-label">结果</text>
        <text x="470" y="92" class="edge-label">再请求</text>
        <text x="430" y="48" class="edge-label ok">无 tool → 结束</text>

        <!-- moving token on main loop -->
        <circle r="8" class="token" fill="var(--copper)">
          <animateMotion dur="4.5s" repeatCount="indefinite"
            path="M320,52 L320,120 L120,120 L120,178 L520,178 L520,100 L320,52" />
        </circle>
      </svg>
      <div class="diag-legend">
        <span><i class="dot copper"></i>控制流 token</span>
        <span><i class="dot signal"></i>Harness 执行</span>
        <span><i class="dot muted"></i>账本回灌</span>
      </div>
    </div>`;
  }

  function playerHtml(id, title, desc, steps) {
    const pills = steps
      .map(
        (s, i) =>
          `<button type="button" class="tl-pill" data-player="${id}" data-step="${i}" data-kind="${s.kind}">${escapeHtml(
            s.label,
          )}</button>`,
      )
      .join("");
    return `
    <div class="diag player" data-player-root="${id}">
      <div class="diag-head row">
        <div>
          <h3>${escapeHtml(title)}</h3>
          <p>${escapeHtml(desc)}</p>
        </div>
        <div class="player-controls">
          <button type="button" class="btn" data-player-act="prev" data-player="${id}">上一步</button>
          <button type="button" class="btn primary" data-player-act="play" data-player="${id}">播放</button>
          <button type="button" class="btn" data-player-act="next" data-player="${id}">下一步</button>
          <button type="button" class="btn" data-player-act="reset" data-player="${id}">重置</button>
        </div>
      </div>

      <div class="player-stage">
        <div class="pipeline" data-pipeline="${id}">
          <div class="pipe-node" data-role="user">User</div>
          <div class="pipe-arrow">→</div>
          <div class="pipe-node" data-role="llm">LLM</div>
          <div class="pipe-arrow">→</div>
          <div class="pipe-node" data-role="tool">Tool</div>
          <div class="pipe-arrow">→</div>
          <div class="pipe-node" data-role="book">Transcript</div>
          <div class="pipe-arrow">→</div>
          <div class="pipe-node" data-role="end">End</div>
        </div>
        <div class="player-note" data-note="${id}">点击「播放」或逐步查看事件</div>
        <div class="player-log" data-log="${id}"></div>
      </div>

      <div class="tl-track" data-track="${id}">${pills}</div>
    </div>`;
  }

  function gatesSvg() {
    return `
    <div class="diag" data-diag="gates">
      <div class="diag-head">
        <h3>进模型前的两道闸门</h3>
        <p>UI-only 消息可以进账本，但进 LLM 前必须过滤或转换。</p>
      </div>
      <svg class="diag-svg" viewBox="0 0 680 160" role="img">
        <defs>
          <marker id="arrow-g" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="var(--copper)"/>
          </marker>
        </defs>
        <rect class="gate-box" x="16" y="48" width="130" height="64" rx="10"/>
        <text x="81" y="78" text-anchor="middle" class="node-t">AgentMessage[]</text>
        <text x="81" y="96" text-anchor="middle" class="node-s">含 UI-only</text>

        <path class="edge" d="M146 80 L180 80" marker-end="url(#arrow-g)"/>
        <rect class="gate-box gate" x="184" y="40" width="140" height="80" rx="10"/>
        <text x="254" y="72" text-anchor="middle" class="node-t">transformContext</text>
        <text x="254" y="92" text-anchor="middle" class="node-s">剪裁 / 注入</text>

        <path class="edge" d="M324 80 L358 80" marker-end="url(#arrow-g)"/>
        <rect class="gate-box gate2" x="362" y="40" width="130" height="80" rx="10"/>
        <text x="427" y="72" text-anchor="middle" class="node-t">convertToLlm</text>
        <text x="427" y="92" text-anchor="middle" class="node-s">过滤 / 转换</text>

        <path class="edge" d="M492 80 L526 80" marker-end="url(#arrow-g)"/>
        <rect class="gate-box llm" x="530" y="48" width="130" height="64" rx="10"/>
        <text x="595" y="78" text-anchor="middle" class="node-t">Message[]</text>
        <text x="595" y="96" text-anchor="middle" class="node-s">→ LLM</text>

        <circle r="7" class="token">
          <animateMotion dur="3.2s" repeatCount="indefinite" path="M81,80 L254,80 L427,80 L595,80"/>
        </circle>
      </svg>
    </div>`;
  }

  function dualWhileSvg() {
    return `
    <div class="diag" data-diag="dual">
      <div class="diag-head">
        <h3>源码结构 · 双 while</h3>
        <p><code>runLoop</code>：外层 follow-up，内层 tool / steering。</p>
      </div>
      <div class="flow-board">
        <div class="flow-ring outer">
          <div class="flow-tag">外层 while · follow-up</div>
          <div class="flow-ring inner">
            <div class="flow-tag signal">内层 while · tool / steering</div>
            <div class="flow-steps">
              <div class="flow-step" data-f="1">1 注入 steering</div>
              <div class="flow-step" data-f="2">2 streamAssistant（LLM）</div>
              <div class="flow-step" data-f="3">3 有 tool？→ execute</div>
              <div class="flow-step" data-f="4">4 turn_end</div>
              <div class="flow-step" data-f="5">5 shouldStop / steering</div>
            </div>
          </div>
          <div class="flow-foot">无 tool 且无队列 → agent_end</div>
        </div>
      </div>
    </div>`;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function roleForKind(kind) {
    if (kind === "llm") return "llm";
    if (kind === "tool") return "tool";
    if (kind === "msg") return "book";
    if (kind === "run" || kind === "turn") return "user";
    return "end";
  }

  function mountPlayers(root) {
    const players = {};

    function setStep(id, index, opts) {
      const cfg = players[id];
      if (!cfg) return;
      const steps = cfg.steps;
      const i = Math.max(0, Math.min(steps.length - 1, index));
      cfg.index = i;
      const step = steps[i];

      root.querySelectorAll(`[data-player="${id}"][data-step]`).forEach((el) => {
        const n = Number(el.getAttribute("data-step"));
        el.classList.toggle("is-active", n === i);
        el.classList.toggle("is-done", n < i);
      });

      const note = root.querySelector(`[data-note="${id}"]`);
      if (note) note.textContent = `${i + 1}/${steps.length} · ${step.label} — ${step.note}`;

      const log = root.querySelector(`[data-log="${id}"]`);
      if (log && !opts?.silentLog) {
        const line = document.createElement("div");
        line.className = `log-line kind-${step.kind}`;
        line.textContent = `▸ ${step.label}`;
        log.appendChild(line);
        log.scrollTop = log.scrollHeight;
      }

      const pipe = root.querySelector(`[data-pipeline="${id}"]`);
      if (pipe) {
        const role = roleForKind(step.kind);
        if (step.id === "agent_end" || step.label.includes("agent_end")) {
          pipe.querySelectorAll(".pipe-node").forEach((n) => n.classList.remove("is-on"));
          const end = pipe.querySelector('[data-role="end"]');
          if (end) end.classList.add("is-on");
        } else {
          pipe.querySelectorAll(".pipe-node").forEach((n) => {
            n.classList.toggle("is-on", n.getAttribute("data-role") === role);
          });
        }
      }
    }

    function play(id) {
      const cfg = players[id];
      if (!cfg) return;
      stop(id);
      if (cfg.index >= cfg.steps.length - 1) {
        reset(id);
      }
      const playBtn = root.querySelector(`[data-player-act="play"][data-player="${id}"]`);
      if (playBtn) playBtn.textContent = "暂停";
      cfg.timer = setInterval(() => {
        if (cfg.index >= cfg.steps.length - 1) {
          stop(id);
          return;
        }
        setStep(id, cfg.index + 1);
      }, 900);
    }

    function stop(id) {
      const cfg = players[id];
      if (!cfg) return;
      if (cfg.timer) clearInterval(cfg.timer);
      cfg.timer = null;
      const playBtn = root.querySelector(`[data-player-act="play"][data-player="${id}"]`);
      if (playBtn) playBtn.textContent = "播放";
    }

    function reset(id) {
      stop(id);
      const log = root.querySelector(`[data-log="${id}"]`);
      if (log) log.innerHTML = "";
      setStep(id, 0, { silentLog: true });
      const note = root.querySelector(`[data-note="${id}"]`);
      if (note) note.textContent = "已重置 · 点击播放或下一步";
    }

    root.querySelectorAll("[data-player-root]").forEach((el) => {
      const id = el.getAttribute("data-player-root");
      const steps = id === "simple" ? SIMPLE_STEPS : TOOL_STEPS;
      players[id] = { index: 0, timer: null, steps };
      setStep(id, 0, { silentLog: true });
    });

    // animate dual-while steps
    const flowSteps = root.querySelectorAll(".flow-step");
    if (flowSteps.length) {
      let fi = 0;
      flowSteps.forEach((el, i) => el.classList.toggle("is-on", i === 0));
      const flowTimer = setInterval(() => {
        if (!root.isConnected) {
          clearInterval(flowTimer);
          return;
        }
        fi = (fi + 1) % flowSteps.length;
        flowSteps.forEach((el, i) => el.classList.toggle("is-on", i === fi));
      }, 1100);
    }

    root.addEventListener("click", (e) => {
      const act = e.target.closest("[data-player-act]");
      if (act) {
        const id = act.getAttribute("data-player");
        const a = act.getAttribute("data-player-act");
        const cfg = players[id];
        if (!cfg) return;
        if (a === "play") {
          if (cfg.timer) stop(id);
          else play(id);
        } else if (a === "next") {
          stop(id);
          setStep(id, cfg.index + 1);
        } else if (a === "prev") {
          stop(id);
          setStep(id, cfg.index - 1);
        } else if (a === "reset") {
          reset(id);
        }
        return;
      }
      const pill = e.target.closest(".tl-pill[data-player]");
      if (pill) {
        const id = pill.getAttribute("data-player");
        stop(id);
        setStep(id, Number(pill.getAttribute("data-step")));
      }
    });
  }

  function lesson1Diagrams() {
    return `
      ${layersSvg()}
      ${loopCycleSvg()}
      ${playerHtml("simple", "动画 · 无工具", 'prompt("Hello") 的完整事件序列', SIMPLE_STEPS)}
      ${playerHtml("tools", "动画 · 有工具", 'prompt("Read config.json")：两轮 turn', TOOL_STEPS)}
      ${gatesSvg()}
      ${dualWhileSvg()}
    `;
  }

  return {
    lesson1Diagrams,
    mountPlayers,
    SIMPLE_STEPS,
    TOOL_STEPS,
  };
})();
