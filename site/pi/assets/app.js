(function () {
  const STORAGE_KEY = "pi-learn-progress-v1";
  // Sync with Harness Lab main site theme
  const THEME_KEY = "he-lab-theme-v1";
  const THEME_KEY_LEGACY = "pi-learn-theme-v1";
  const NAV = window.PI_LEARN.nav;
  const STEPS = window.PI_LEARN.tourSteps;
  const MODULES = window.PI_LEARN.modules || [];

  const stage = document.getElementById("stage");
  const crumb = document.getElementById("crumb");
  const navEl = document.getElementById("main-nav");
  const rail = document.getElementById("rail");
  const menuBtn = document.getElementById("menu-btn");
  const themeToggle = document.getElementById("theme-toggle");
  const themeLabel = document.getElementById("theme-label");
  const themeIcon = document.getElementById("theme-icon");
  const progressText = document.getElementById("path-progress-text");
  const progressBar = document.getElementById("path-progress-bar");

  let state = loadProgress();
  // migrate old bookmarks
  if (state.lastView === "lesson1") state.lastView = "loop";
  if (state.lastView === "what") state.lastView = "principles";
  let view = state.lastView || "home";
  let openStep = state.openStep || "s0";
  let currentModuleId = state.currentModuleId || "loop";
  if (!state.moduleLayers) state.moduleLayers = {};
  if (!state.layerDone) state.layerDone = {};

  const DEPTH_LAYERS = [
    { id: "l1", label: "L1 概念", sub: "语言无关" },
    { id: "l2", label: "L2 Pi", sub: "TS 实现" },
    { id: "l3", label: "L3 Zag", sub: "迁移到自己" },
  ];

  function loadProgress() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    } catch {
      return {};
    }
  }

  function saveProgress() {
    state.lastView = view;
    state.openStep = openStep;
    state.currentModuleId = currentModuleId;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    updateProgressUi();
    renderNav();
  }

  function getModuleDepth(modId) {
    const d = state.moduleLayers[modId];
    if (d === "l1" || d === "l2" || d === "l3") return d;
    return "l1";
  }

  function markLayerVisited(modId, depth) {
    if (!state.layerDone[modId]) state.layerDone[modId] = {};
    state.layerDone[modId][depth] = true;
  }

  function setModuleDepth(modId, depth) {
    state.moduleLayers[modId] = depth;
    markLayerVisited(modId, depth);
    currentModuleId = modId;
  }

  function layerDoneCount() {
    let n = 0;
    for (const m of MODULES) {
      const ld = state.layerDone[m.id] || {};
      if (ld.l1) n++;
      if (ld.l2) n++;
      if (ld.l3) n++;
    }
    return n;
  }

  function doneSteps() {
    return state.doneSteps || {};
  }

  function doneModules() {
    return state.doneModules || {};
  }

  function setStepDone(id, done) {
    state.doneSteps = doneSteps();
    if (done) state.doneSteps[id] = true;
    else delete state.doneSteps[id];
    saveProgress();
  }

  function setModuleDone(id, done) {
    state.doneModules = doneModules();
    if (done) state.doneModules[id] = true;
    else delete state.doneModules[id];
    // completing loop file tour also marks module loop
    if (id === "loop" && done) {
      /* keep */
    }
    saveProgress();
  }

  function updateProgressUi() {
    const total = (MODULES.length || 1) * 3;
    const n = layerDoneCount();
    const pct = Math.round((n / total) * 100);
    const mods = Object.keys(doneModules()).length;
    progressText.textContent = n + "/" + total + " 层 · " + mods + " 模块";
    progressBar.style.width = pct + "%";
  }

  function moduleById(id) {
    return MODULES.find((m) => m.id === id);
  }

  function moduleAround(id) {
    const i = MODULES.findIndex((m) => m.id === id);
    return {
      prev: i > 0 ? MODULES[i - 1] : null,
      next: i >= 0 && i < MODULES.length - 1 ? MODULES[i + 1] : null,
    };
  }

  function statusClass(s) {
    if (s === "done") return "ok";
    if (s === "partial") return "warn";
    return "";
  }

  function setTheme(theme) {
    const t = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", t);
    if (themeLabel) themeLabel.textContent = t === "dark" ? "深色" : "浅色";
    if (themeIcon) themeIcon.textContent = t === "dark" ? "☾" : "☀";
    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        t === "dark" ? "切换到浅色" : "切换到深色",
      );
    }
    try {
      localStorage.setItem(THEME_KEY, t);
      localStorage.setItem(THEME_KEY_LEGACY, t);
    } catch {}
  }

  function toggleTheme() {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    setTheme(cur === "dark" ? "light" : "dark");
  }

  function closeRail() {
    rail.classList.remove("is-open");
    document.body.classList.remove("rail-open");
  }

  function openRail() {
    rail.classList.add("is-open");
    document.body.classList.add("rail-open");
  }

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fileChips(files) {
    return (files || []).map((f) => `<span class="file-chip">${esc(f)}</span>`).join("");
  }

  function pager(prev, next) {
    return `<div class="pager">
      ${prev ? `<button type="button" class="btn" data-go="${prev.id}">← ${esc(prev.label)}</button>` : "<span></span>"}
      ${next ? `<button type="button" class="btn primary" data-go="${next.id}">${esc(next.label)} →</button>` : "<span></span>"}
    </div>`;
  }

  function navAround(id) {
    const i = NAV.findIndex((n) => n.id === id);
    return {
      prev: i > 0 ? NAV[i - 1] : null,
      next: i >= 0 && i < NAV.length - 1 ? NAV[i + 1] : null,
    };
  }

  function renderNav() {
    const modDone = doneModules();
    const onModule = !!moduleById(view);
    navEl.innerHTML = NAV.map((n) => {
      const active = n.id === view || (n.id === "curriculum" && onModule);
      return `<button type="button" class="nav-item${active ? " is-active" : ""}" data-view="${n.id}">${esc(
        n.label,
      )}</button>`;
    }).join(
      "",
    ) +
      `<div class="nav-mod-label">功能模块</div>` +
      MODULES.map((m) => {
        const check = modDone[m.id] ? '<span class="step-check">✓</span>' : "";
        return `<button type="button" class="nav-item nav-mod${view === m.id ? " is-active" : ""}" data-view="${m.id}"><span class="nav-mod-num">${esc(
          m.num,
        )}</span> ${esc(m.short)}${check}</button>`;
      }).join("");
  }

  function renderHome() {
    const { prev, next } = navAround("home");
    const doneN = Object.keys(doneModules()).length;
    return `
      <div class="hero">
        <h1>学 Pi · Agent Harness</h1>
        <p class="lead"><strong>功能 × 深度</strong>：13 个 harness 能力，每层先概念、再 Pi、再 Zag。不按 monorepo 包名刷目录。</p>
        <div class="badge-row">
          <span class="badge accent">L1 → L2 → L3</span>
          <span class="badge">13 模块</span>
          <span class="badge">已完成 ${doneN}/${MODULES.length} 模块</span>
          <span class="badge">先猜再看</span>
        </div>
      </div>

      <div class="callout">
        <strong>先读原理，再练模块。</strong>侧栏 <strong>原理</strong> = harness 心智模型与可借鉴边界；<strong>课程地图</strong> = 按功能练；下面仓库表只是索引。
      </div>
      <div class="step-actions">
        <button type="button" class="btn primary" data-go="principles">先读原理 →</button>
        <button type="button" class="btn" data-go="loop">01 Loop 动画</button>
        <button type="button" class="btn" data-go="curriculum">课程地图</button>
      </div>

      <div class="section">
        <h2>功能主线（先看这个）</h2>
        <div class="mod-grid">
          ${MODULES.map((m) => {
            const d = doneModules()[m.id];
            const st = effectiveStatus(m);
            return `<button type="button" class="mod-card ${statusClass(st)}${d ? " is-done" : ""}" data-go="${m.id}">
              <div class="mod-card-top"><span class="mod-num">${esc(m.num)}</span><span class="mod-st">${esc(statusLabel(st))}</span></div>
              <div class="mod-card-title">${esc(m.title)}</div>
              <div class="mod-card-one">${esc(m.oneLiner)}</div>
            </button>`;
          }).join("")}
        </div>
        <div class="step-actions" style="margin-top:1rem">
          <button type="button" class="btn primary" data-go="loop">从 01 Loop 开始 →</button>
          <button type="button" class="btn" data-go="curriculum">打开课程地图</button>
        </div>
      </div>

      <div class="callout ok">
        <strong>结构：</strong>每个功能模块三层 — <strong>L1 概念</strong>（语言无关）→ <strong>L2 Pi</strong>（TS 证据）→ <strong>L3 Zag</strong>（迁移）。先读「怎么学」。
      </div>

      <div class="section">
        <h2>Monorepo 全包（packages/）</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>包</th><th>路径</th><th>职责</th><th>何时学</th></tr></thead>
            <tbody>
              <tr>
                <td><strong>pi-ai</strong></td>
                <td><code>packages/ai</code></td>
                <td>多 Provider LLM API：stream、tool call、auth、模型目录、token/cost</td>
                <td>loop 懂了再按需</td>
              </tr>
              <tr>
                <td><strong>pi-agent-core</strong></td>
                <td><code>packages/agent</code></td>
                <td>Agent 运行时：<code>agent-loop</code> + <code>Agent</code> 类 + <strong>harness/</strong>（见下）</td>
                <td><strong>主战场 · 先学</strong></td>
              </tr>
              <tr>
                <td><strong>pi-coding-agent</strong></td>
                <td><code>packages/coding-agent</code></td>
                <td>产品 CLI：交互/print/RPC/SDK、会话、扩展、Skill、工具</td>
                <td>第二阶段</td>
              </tr>
              <tr>
                <td><strong>pi-tui</strong></td>
                <td><code>packages/tui</code></td>
                <td>终端 UI：差分渲染、Editor、Markdown 等</td>
                <td>产品壳，可晚</td>
              </tr>
              <tr>
                <td><strong>pi-storage-sqlite-node</strong></td>
                <td><code>packages/storage/sqlite-node</code></td>
                <td>会话 SQLite 后端（<code>node:sqlite</code> adapter + repo）</td>
                <td>session 持久化加深时</td>
              </tr>
              <tr>
                <td><strong>pi-server</strong></td>
                <td><code>packages/server</code></td>
                <td>实验性 server：进程监督、RPC、存储；API 未稳定</td>
                <td>远程/多会话时再看</td>
              </tr>
              <tr>
                <td><strong>pi-evals</strong></td>
                <td><code>packages/evals</code></td>
                <td><strong>行为评测</strong>：vitest-evals + 真 session harness</td>
                <td>要量化回归时</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="muted">根 README「All Packages」只写 4 个公开 npm 面。本 monorepo 实际 workspace 包见上表 <strong>7 个</strong>。更全的边界见下方「完整性清单」。</p>
      </div>

      <div class="section">
        <h2>完整性清单（防遗漏）</h2>
        <div class="callout warn">
          <strong>分三类：</strong>① 本仓 packages ② 本仓但不是独立包（examples / scripts / 产品能力）③ 仓外生态。学的时候别把 ③ 当成 monorepo 漏装。
        </div>

        <h3>① 本仓 packages（已齐 · 7）</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>包名</th><th>路径</th><th>发布/性质</th></tr></thead>
            <tbody>
              <tr><td>1</td><td>@earendil-works/pi-ai</td><td>packages/ai</td><td>公开 npm</td></tr>
              <tr><td>2</td><td>@earendil-works/pi-agent-core</td><td>packages/agent</td><td>公开 npm</td></tr>
              <tr><td>3</td><td>@earendil-works/pi-coding-agent</td><td>packages/coding-agent</td><td>公开 npm · bin <code>pi</code></td></tr>
              <tr><td>4</td><td>@earendil-works/pi-tui</td><td>packages/tui</td><td>公开 npm</td></tr>
              <tr><td>5</td><td>@earendil-works/pi-storage-sqlite-node</td><td>packages/storage/sqlite-node</td><td>公开 npm · 会话 SQLite</td></tr>
              <tr><td>6</td><td>@earendil-works/pi-server</td><td>packages/server</td><td>实验 · 未稳定</td></tr>
              <tr><td>7</td><td>@earendil-works/pi-evals</td><td>packages/evals</td><td>private · 行为评测</td></tr>
            </tbody>
          </table>
        </div>
        <p class="muted">当前 <code>packages/</code> 下没有 orchestrator 包（旧树/其它 fork 可能有，本仓没有）。</p>

        <h3>② 本仓 · 不是独立库，但算「组件」</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>类别</th><th>路径 / 名字</th><th>说明</th></tr></thead>
            <tbody>
              <tr>
                <td>示例扩展（workspace）</td>
                <td>
                  <code>coding-agent/examples/extensions/</code><br/>
                  with-deps · custom-provider-anthropic · custom-provider-gitlab-duo · sandbox · gondolin
                </td>
                <td>根 package.json workspaces 里挂的示例包；Gondolin=微 VM 隔离；sandbox=沙箱示例</td>
              </tr>
              <tr>
                <td>其它示例</td>
                <td><code>examples/sdk/*</code> · <code>examples/extensions/*</code>（大量 .ts）· rpc-extension-ui</td>
                <td>SDK 嵌入、扩展样例（含 snake 等）</td>
              </tr>
              <tr>
                <td>install-lock / shrinkwrap</td>
                <td>coding-agent/install-lock · npm-shrinkwrap.json</td>
                <td>供应链钉死传递依赖</td>
              </tr>
              <tr>
                <td>产品模式</td>
                <td>interactive · print/JSON · RPC · SDK</td>
                <td>四种入口，共用 core</td>
              </tr>
              <tr>
                <td>隔离模式（文档）</td>
                <td>Gondolin · Docker · OpenShell</td>
                <td>containerization.md；非独立 package</td>
              </tr>
              <tr>
                <td>根脚本</td>
                <td><code>scripts/</code></td>
                <td>release · shrinkwrap · model-catalog · build-binaries · profile · stats…</td>
              </tr>
              <tr>
                <td>本地跑源码</td>
                <td><code>pi-test.sh</code> · <code>test.sh</code></td>
                <td>源码启动 / 非 e2e 测试</td>
              </tr>
              <tr>
                <td>工程约定</td>
                <td>AGENTS.md · CONTRIBUTING · SECURITY · CI workflows</td>
                <td>贡献门禁、审计、二进制发布</td>
              </tr>
              <tr>
                <td>agent 入口变体</td>
                <td><code>agent/node</code> export · <code>proxy.ts</code> streamProxy</td>
                <td>Node 适配；经 proxy 转发 stream</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h3>③ 仓外生态（不在 pi monorepo 里）</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>名字</th><th>链接/位置</th><th>做什么</th></tr></thead>
            <tbody>
              <tr>
                <td><strong>pi-chat</strong></td>
                <td><a href="https://github.com/earendil-works/pi-chat" target="_blank" rel="noreferrer">earendil-works/pi-chat</a></td>
                <td>Slack/聊天自动化与工作流（README 点名）</td>
              </tr>
              <tr>
                <td>pi.dev 文档/站</td>
                <td><a href="https://pi.dev" target="_blank" rel="noreferrer">pi.dev</a> · docs</td>
                <td>产品文档与 demo</td>
              </tr>
              <tr>
                <td>RFCs</td>
                <td><a href="https://rfc.earendil.com/keyword/pi/" target="_blank" rel="noreferrer">rfc.earendil.com/keyword/pi</a></td>
                <td>长期设计方向</td>
              </tr>
              <tr>
                <td>pi-share-hf · HF 会话集</td>
                <td>badlogic/pi-share-hf · datasets/badlogicgames/pi-mono</td>
                <td>分享 OSS coding 会话数据</td>
              </tr>
              <tr>
                <td>Discord</td>
                <td>社区</td>
                <td>讨论</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="section">
        <h2>别混的两个「Harness」（agent 包内 + 评测）</h2>
        <div class="callout warn">
          <strong>口语里都叫 harness，层不一样。</strong>学的时候先分清：loop 是发动机；AgentHarness 是编排；evals 的 pi-harness 是测驾驶的夹具。
        </div>
        <div class="grid-2">
          <div class="card ok">
            <h3>1. 低层 loop（agent-loop / Agent）</h3>
            <p><code>packages/agent/src/agent-loop.ts</code> · <code>agent.ts</code><br/>
            一次 <code>prompt</code>：事件流、tool 执行、steering/follow-up。<strong>第一课主内容。</strong></p>
          </div>
          <div class="card ok">
            <h3>2. AgentHarness（编排层）</h3>
            <p><code>packages/agent/src/harness/</code><br/>
            文档：<code>docs/agent-harness.md</code>、<code>durable-harness.md</code><br/>
            会话持久化、turn snapshot、busy/phase、资源/工具配置、内置 read/write/edit/bash。<strong>loop 之上，产品之下。</strong></p>
          </div>
          <div class="card">
            <h3>3. Evals · pi-harness（评测夹具）</h3>
            <p><code>packages/evals/src/pi-harness.ts</code><br/>
            基于 <code>vitest-evals/harness</code>，驱动真 <code>createAgentSession</code>，在临时 workspace 跑行为题，收最终回答 / transcript / token。<strong>不是运行时内核，是评测 harness。</strong></p>
          </div>
          <div class="card">
            <h3>4. Durable harness（设计方向）</h3>
            <p><code>docs/durable-harness.md</code><br/>
            会话可恢复、半持久化：工具实现/hook 不能序列化，session 才是耐久状态树。和 AgentHarness 同一条演进线。</p>
          </div>
        </div>
      </div>

      <div class="section">
        <h2>依赖方向（心智图）</h2>
        <pre class="path-tree"><span class="hl">L5 产品</span>   coding-agent（CLI · 扩展 · 模式）  +  tui
              │ 可选 server（实验）
              ▼
<span class="hl">L4 编排</span>   agent/src/harness  ·  AgentHarness · Session · 内置 tools
              │ 依赖 storage/sqlite-node（会话后端之一）
              ▼
<span class="hl">L3 循环</span>   agent-loop · Agent · 事件 · tool 调度     ← 第一课
              ▼
<span class="hl">L2 模型</span>   pi-ai · providers · auth · stream
              │
<span class="hl">旁路</span>     evals（用 coding-agent 真 session 做行为评测）</pre>
      </div>

      <div class="section">
        <h2>agent-core 内部再拆（重点）</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>路径</th><th>内容</th></tr></thead>
            <tbody>
              <tr><td><code>src/agent-loop.ts</code></td><td>runLoop / 事件 emit / tool 批处理</td></tr>
              <tr><td><code>src/agent.ts</code></td><td>有状态 Agent 外壳（subscribe / prompt / 队列）</td></tr>
              <tr><td><code>src/types.ts</code></td><td>AgentEvent、钩子、工具类型</td></tr>
              <tr><td><code>src/harness/agent-harness.ts</code></td><td>编排：phase、session、snapshot</td></tr>
              <tr><td><code>src/harness/session/</code></td><td>Session 树、jsonl / memory 存储</td></tr>
              <tr><td><code>src/harness/tools/</code></td><td>read / write / edit / bash（经 ExecutionEnv）</td></tr>
              <tr><td><code>src/harness/compaction/</code></td><td>上下文压缩相关</td></tr>
              <tr><td><code>docs/agent-harness.md</code></td><td>生命周期与不变量（必读，loop 之后）</td></tr>
              <tr><td><code>docs/durable-harness.md</code></td><td>耐久/恢复设计</td></tr>
              <tr><td><code>docs/hooks.md</code> · <code>observability.md</code> · <code>models.md</code></td><td>钩子、观测、模型相关说明</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="section">
        <h2>Session 存储栈（重点 · Storage）</h2>
        <div class="callout ok">
          <strong>分两层：</strong>① agent-core 定义 <code>Session</code> / <code>SessionStorage</code> / <code>SessionRepo</code> 接口；② 后端可插拔：<strong>Memory · JSONL · SQLite</strong>。产品 CLI 的 <code>SessionManager</code> 目前是 coding-agent 自己的 JSONL 会话树；SQLite 是 agent-core 的正式后端包。
        </div>
        <pre class="path-tree"><span class="hl">Session（领域）</span>     harness/session/session.ts
   树状 entry · leaf · buildContext · compaction 投影
              │
<span class="hl">SessionStorage</span>       接口（读/写 entry、path、leaf）
              │
     ┌────────┼────────────────┐
     ▼        ▼                ▼
  Memory    JSONL           <span class="hl">SQLite</span>
  memory-   jsonl-          packages/storage/sqlite-node
  storage   storage
  memory-   jsonl-repo      SqliteSessionRepo
  repo                      SqliteSessionStorage
                            migrations + materialized views</pre>

        <div class="table-wrap">
          <table>
            <thead><tr><th>组件</th><th>路径</th><th>做什么</th></tr></thead>
            <tbody>
              <tr><td><code>Session</code></td><td>agent <code>harness/session/session.ts</code></td><td>会话树 API：append、leaf、buildContext</td></tr>
              <tr><td><code>SessionStorage</code> 接口</td><td>agent <code>harness/types.ts</code></td><td>存储契约</td></tr>
              <tr><td><code>SessionRepo</code> 接口</td><td>同上</td><td>create / open / list 会话</td></tr>
              <tr><td><code>MemorySessionStorage</code></td><td><code>harness/session/memory-storage.ts</code></td><td>内存后端（测/临时）</td></tr>
              <tr><td><code>MemorySessionRepo</code></td><td><code>harness/session/memory-repo.ts</code></td><td>内存 repo</td></tr>
              <tr><td><code>JsonlSessionStorage</code></td><td><code>harness/session/jsonl-storage.ts</code></td><td>单文件 JSONL 追加</td></tr>
              <tr><td><code>JsonlSessionRepo</code></td><td><code>harness/session/jsonl-repo.ts</code></td><td>目录下扫 <code>*.jsonl</code></td></tr>
              <tr><td><code>toSession</code> 等</td><td><code>harness/session/repo-utils.ts</code></td><td>storage → Session 适配</td></tr>
              <tr><td><strong>SqliteSessionRepo</strong></td><td><code>storage/sqlite-node/src/sqlite/repo.ts</code></td><td>SQLite 会话仓库</td></tr>
              <tr><td><strong>SqliteSessionStorage</strong></td><td><code>…/sqlite/storage/</code></td><td>entry 读写实现</td></tr>
              <tr><td><code>sessions.ts</code></td><td>同上 storage/</td><td>会话元数据表</td></tr>
              <tr><td><code>session-entries.ts</code></td><td>同上</td><td>树节点 entry</td></tr>
              <tr><td><code>branch-entries.ts</code></td><td>同上</td><td>分支相关</td></tr>
              <tr><td><code>session-sequences.ts</code></td><td>同上</td><td>序列/顺序</td></tr>
              <tr><td><code>session-materialized.ts</code></td><td>同上</td><td>物化视图加速查询</td></tr>
              <tr><td><code>migrations/</code></td><td><code>001_initial.sql</code> + migrations.ts</td><td>schema 迁移</td></tr>
              <tr><td><code>node:sqlite</code> adapter</td><td>sqlite-node <code>index.ts</code></td><td><code>DatabaseSync</code> 封装；WAL / busy_timeout</td></tr>
              <tr><td><code>SessionManager</code></td><td>coding-agent <code>core/session-manager.ts</code></td><td><strong>产品层</strong>会话文件/树（JSONL 路径），与 harness Session 并存演进</td></tr>
            </tbody>
          </table>
        </div>
        <p class="muted">学的时候：先懂 <code>Session</code> 树语义 → 再看 JSONL 最简单后端 → 再看 SQLite 的 repo/migrations/materialized。</p>
      </div>

      <div class="section">
        <h2>全仓组件地图（按包拆开）</h2>
        <p class="muted">下面是各包主要组件，不是每一个文件。打 <strong>主</strong> 的是第一课相关。</p>

        <details class="comp" open>
          <summary><strong>pi-agent-core</strong> · <code>packages/agent</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件</th><th>路径</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td><strong>主</strong> agent-loop</td><td><code>src/agent-loop.ts</code></td><td>run / turn / tool 批 / 事件 emit</td></tr>
                <tr><td><strong>主</strong> Agent</td><td><code>src/agent.ts</code></td><td>有状态外壳：prompt、subscribe、队列</td></tr>
                <tr><td>types</td><td><code>src/types.ts</code></td><td>AgentEvent、钩子、工具类型</td></tr>
                <tr><td>stream-fn / proxy / node</td><td><code>src/*.ts</code></td><td>默认 stream、代理、Node 入口</td></tr>
                <tr><td>AgentHarness</td><td><code>harness/agent-harness.ts</code></td><td>编排：phase、snapshot、busy</td></tr>
                <tr><td>Session + storage 后端</td><td><code>harness/session/*</code></td><td>见上方存储栈</td></tr>
                <tr><td>内置 tools</td><td><code>harness/tools/*</code></td><td>read / write / edit / bash + ExecutionEnv</td></tr>
                <tr><td>compaction</td><td><code>harness/compaction/*</code></td><td>压缩 / 分支摘要</td></tr>
                <tr><td>skills / prompt-templates / system-prompt</td><td><code>harness/*.ts</code></td><td>资源与提示装配</td></tr>
                <tr><td>env/nodejs</td><td><code>harness/env/</code></td><td>Node 执行环境</td></tr>
                <tr><td>文档</td><td><code>docs/agent-harness.md</code> 等</td><td>生命周期、durable、hooks、observability</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-storage-sqlite-node</strong> · <code>packages/storage/sqlite-node</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件</th><th>路径</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td>Node sqlite adapter</td><td><code>src/index.ts</code></td><td><code>node:sqlite</code> → SqliteDatabase 工厂</td></tr>
                <tr><td>SqliteSessionRepo</td><td><code>sqlite/repo.ts</code></td><td>create/open/list 会话</td></tr>
                <tr><td>SqliteSessionStorage</td><td><code>sqlite/storage/</code></td><td>SessionStorage 实现</td></tr>
                <tr><td>表逻辑</td><td>sessions / session-entries / branch-entries / sequences / materialized</td><td>元数据、树、分支、序列、物化视图</td></tr>
                <tr><td>migrations</td><td><code>migrations/001_initial.sql</code></td><td>schema</td></tr>
                <tr><td>types</td><td><code>sqlite/types.ts</code></td><td>DB / factory / metadata 类型</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-ai</strong> · <code>packages/ai</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件群</th><th>路径</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td>API 实现</td><td><code>src/api/*</code></td><td>各协议 stream/complete（OpenAI / Anthropic / Google…）</td></tr>
                <tr><td>providers</td><td><code>src/providers/*</code></td><td>厂商工厂 + 模型表</td></tr>
                <tr><td>auth / oauth</td><td><code>src/auth/*</code></td><td>密钥解析、OAuth、credential store</td></tr>
                <tr><td>models catalog</td><td><code>models.ts</code> · generated</td><td>工具调用模型目录</td></tr>
                <tr><td>images</td><td><code>images*.ts</code></td><td>图像模型 / 生成</td></tr>
                <tr><td>utils</td><td><code>src/utils/*</code></td><td>SSE、retry、overflow、token 等</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-coding-agent</strong> · <code>packages/coding-agent</code>（产品）</summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件群</th><th>路径</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td>入口</td><td><code>main.ts</code> · <code>cli.ts</code> · <code>rpc-entry.ts</code></td><td>CLI / RPC</td></tr>
                <tr><td>AgentSession</td><td><code>core/agent-session.ts</code></td><td>产品会话生命周期、事件、持久化挂钩</td></tr>
                <tr><td>SessionManager</td><td><code>core/session-manager.ts</code></td><td>会话文件树（JSONL 等）</td></tr>
                <tr><td>tools</td><td><code>core/tools/*</code></td><td>read/write/edit/bash/grep/find…</td></tr>
                <tr><td>extensions</td><td><code>core/extensions/*</code></td><td>加载与运行扩展</td></tr>
                <tr><td>skills / templates / slash</td><td><code>core/skills.ts</code> 等</td><td>被动资源与命令</td></tr>
                <tr><td>compaction</td><td><code>core/compaction/*</code></td><td>产品层压缩</td></tr>
                <tr><td>models / auth</td><td>model-registry · auth-storage…</td><td>模型与凭证</td></tr>
                <tr><td>modes</td><td><code>modes/interactive|print|rpc</code></td><td>四种运行模式</td></tr>
                <tr><td>SDK</td><td><code>core/sdk.ts</code></td><td>嵌入 API</td></tr>
                <tr><td>settings / trust / packages</td><td>core/*</td><td>配置、信任、包管理</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-tui</strong> · <code>packages/tui</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td><code>tui.ts</code> · <code>terminal.ts</code></td><td>主循环、差分渲染、终端 IO</td></tr>
                <tr><td>components/*</td><td>Text、Editor、Markdown、Loader、SelectList、Image、Box…</td></tr>
                <tr><td>keys / keybindings / autocomplete</td><td>输入与补全</td></tr>
                <tr><td>native/</td><td>darwin/win32 修饰键原生</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-server</strong>（实验）· <code>packages/server</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td>serve / handler / cli</td><td>HTTP/服务入口</td></tr>
                <tr><td>supervisor · rpc-process</td><td>进程监督与 RPC 子进程</td></tr>
                <tr><td>ipc/*</td><td>IPC client/server/protocol</td></tr>
                <tr><td>storage · config · radius</td><td>服务端存储与配置</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>pi-evals</strong> · <code>packages/evals</code></summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>组件</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td><code>pi-harness.ts</code></td><td>评测夹具：真 createAgentSession + 临时 workspace</td></tr>
                <tr><td><code>general-knowledge.eval.ts</code></td><td>样例评测用例</td></tr>
                <tr><td><code>scripts/run-evals.mjs</code></td><td>runner（要求显式 provider/model）</td></tr>
              </tbody>
            </table>
          </div>
        </details>

        <details class="comp">
          <summary><strong>examples 扩展工作区</strong>（挂在 monorepo workspaces）</summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>目录</th><th>用途</th></tr></thead>
              <tbody>
                <tr><td><code>with-deps</code></td><td>带 npm 依赖的扩展示例</td></tr>
                <tr><td><code>custom-provider-anthropic</code></td><td>自定义 Anthropic provider</td></tr>
                <tr><td><code>custom-provider-gitlab-duo</code></td><td>自定义 GitLab Duo provider</td></tr>
                <tr><td><code>sandbox</code></td><td>沙箱隔离示例</td></tr>
                <tr><td><code>gondolin</code></td><td>微 VM：host 鉴权 + guest 跑 tools/!</td></tr>
              </tbody>
            </table>
          </div>
          <p class="muted" style="padding:0.5rem 1rem">另有大量非 workspace 的 <code>examples/extensions/*.ts</code>（权限、总结、UI 游戏等）与 <code>examples/sdk/</code>。</p>
        </details>

        <details class="comp">
          <summary><strong>根目录工具链</strong>（非 package）</summary>
          <div class="table-wrap">
            <table>
              <thead><tr><th>项</th><th>职责</th></tr></thead>
              <tbody>
                <tr><td><code>scripts/release.mjs</code> 等</td><td>发版、changelog、tag</td></tr>
                <tr><td><code>generate-coding-agent-shrinkwrap.mjs</code></td><td>CLI 依赖钉死</td></tr>
                <tr><td><code>build-binaries.sh</code> · local-release</td><td>独立二进制 / 本地烟测</td></tr>
                <tr><td>model-catalog 脚本</td><td>模型目录生成/发布/diff</td></tr>
                <tr><td><code>pi-test.sh</code> · <code>test.sh</code></td><td>源码跑 pi · 非 e2e 测试</td></tr>
                <tr><td>CI workflows</td><td>ci · build-binaries · npm-audit · pr-gate…</td></tr>
              </tbody>
            </table>
          </div>
        </details>
      </div>

      <div class="section">
        <h2>Evals 怎么跑（知道即可）</h2>
        <pre>npm run eval -- --provider openai-codex --model gpt-5.4
# 包内：packages/evals · vitest-evals · src/pi-harness.ts · general-knowledge.eval.ts</pre>
        <p class="muted">需要真模型/鉴权。学 harness 语义时<strong>不必先跑 eval</strong>；要做回归门禁时再上。</p>
      </div>

      <div class="section">
        <h2>立刻开始</h2>
        <div class="step-actions">
          <button type="button" class="btn primary" data-go="loop">01 · 核心循环与事件 →</button>
          <button type="button" class="btn" data-go="how">怎么学</button>
          <button type="button" class="btn" data-go="tour">Loop 文件导览</button>
        </div>
      </div>
      ${pager(prev, next)}
    `;
  }

  function renderCurriculum() {
    const layers = [
      { id: "core", name: "核心 · 没有就不能转" },
      { id: "runtime", name: "运行时 · 长跑与编排" },
      { id: "product", name: "产品 · 壳与扩展" },
      { id: "quality", name: "质量 · 评测" },
    ];
    const blocks = layers
      .map((layer) => {
        const ms = MODULES.filter((m) => m.layer === layer.id);
        if (!ms.length) return "";
        return `
        <div class="section">
          <h2>${esc(layer.name)}</h2>
          <div class="table-wrap">
            <table>
              <thead><tr><th>#</th><th>模块</th><th>一句话</th><th>L1</th><th>L2</th><th>L3</th><th></th></tr></thead>
              <tbody>
                ${ms
                  .map((m) => {
                    const ld = state.layerDone[m.id] || {};
                    return `<tr>
                      <td>${esc(m.num)}</td>
                      <td><strong>${esc(m.title)}</strong></td>
                      <td class="muted">${esc(m.oneLiner)}</td>
                      <td>${ld.l1 ? "✓" : "·"}</td>
                      <td>${ld.l2 ? "✓" : "·"}</td>
                      <td>${ld.l3 ? "✓" : "·"}</td>
                      <td><button type="button" class="btn" data-go="${m.id}">进 L1</button></td>
                    </tr>`;
                  })
                  .join("")}
              </tbody>
            </table>
          </div>
        </div>`;
      })
      .join("");

    return `
      <div class="hero">
        <h1>课程地图 · 功能 × 深度</h1>
        <p class="lead">横轴 13 功能，纵轴三层：概念 → Pi → Zag。不要从 monorepo 包名扫仓。</p>
      </div>
      <div class="callout">
        <strong>推荐：</strong>每个模块先做完 L1，再 L2/L3。顺序 01→07 优先，其后按需。
      </div>
      ${blocks}
      ${pager({ id: "how", label: "怎么学" }, { id: "loop", label: "01 Loop" })}
    `;
  }

  function effectiveStatus(m) {
    const t = window.PI_TUTORIALS && window.PI_TUTORIALS[m.id];
    if (m.id === "loop" || (t && t.status === "done")) return "done";
    return m.status;
  }

  function statusLabel(s) {
    if (s === "done") return "完整教程";
    if (s === "partial") return "大纲就绪";
    return "待写";
  }

  function drillRoot(modId) {
    return window.PI_DRILLS && window.PI_DRILLS[modId];
  }

  function drillState(modId) {
    if (!state.drills) state.drills = {};
    if (!state.drills[modId]) {
      state.drills[modId] = { answered: {}, order: {}, multi: {}, unlocked: false };
    }
    return state.drills[modId];
  }

  function drillAnsweredCount(modId) {
    const d = drillState(modId);
    return Object.keys(d.answered || {}).length;
  }

  function drillUnlocked(modId) {
    const pack = drillRoot(modId);
    if (!pack) return true;
    const d = drillState(modId);
    if (d.unlocked) return true;
    const need = pack.unlockAfter || Math.min(2, (pack.items || []).length);
    return drillAnsweredCount(modId) >= need;
  }

  function arraysEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function gradeMcq(item, choiceId) {
    const opt = (item.options || []).find((o) => o.id === choiceId);
    return !!(opt && opt.correct);
  }

  function gradeMulti(item, selectedIds) {
    const correct = (item.options || []).filter((o) => o.correct).map((o) => o.id).sort();
    const got = (selectedIds || []).slice().sort();
    return arraysEqual(correct, got);
  }

  function gradeOrder(item, orderIds) {
    return arraysEqual(item.correct || [], orderIds || []);
  }

  function renderDrillItem(modId, item) {
    const d = drillState(modId);
    const ans = d.answered[item.id];
    const revealed = !!ans;

    if (item.type === "order") {
      const draft = d.order[item.id] || [];
      const remaining = (item.items || []).filter((x) => !draft.includes(x.id));
      const draftHtml = draft
        .map((id, i) => {
          const it = (item.items || []).find((x) => x.id === id);
          return `<button type="button" class="drill-chip is-picked" data-drill-order-pop="${esc(
            modId,
          )}" data-qid="${esc(item.id)}" data-oid="${esc(id)}">${i + 1}. ${esc(
            it ? it.text : id,
          )}</button>`;
        })
        .join("");
      const poolHtml = remaining
        .map(
          (it) =>
            `<button type="button" class="drill-chip" data-drill-order-push="${esc(
              modId,
            )}" data-qid="${esc(item.id)}" data-oid="${esc(it.id)}">${esc(it.text)}</button>`,
        )
        .join("");
      return `
        <article class="drill-item${revealed ? (ans.correct ? " is-ok" : " is-bad") : ""}" data-qid="${esc(item.id)}">
          <h3>${esc(item.prompt)}</h3>
          <p class="muted drill-hint">点击选项按顺序入队；点已选可移出。排好后点「提交」。</p>
          <div class="drill-order-row">
            <div class="drill-order-box">
              <div class="drill-order-label">你的顺序</div>
              <div class="drill-chips">${draftHtml || '<span class="muted">（空）</span>'}</div>
            </div>
            <div class="drill-order-box">
              <div class="drill-order-label">待选</div>
              <div class="drill-chips">${poolHtml || '<span class="muted">（已全部入队）</span>'}</div>
            </div>
          </div>
          <div class="step-actions">
            <button type="button" class="btn" data-drill-order-clear="${esc(modId)}" data-qid="${esc(item.id)}">清空</button>
            <button type="button" class="btn primary" data-drill-order-submit="${esc(modId)}" data-qid="${esc(item.id)}">提交顺序</button>
          </div>
          ${
            revealed
              ? `<div class="drill-feedback ${ans.correct ? "ok" : "bad"}">
                  <strong>${ans.correct ? "对" : "再想一下"}：</strong>${esc(item.explain || "")}
                </div>`
              : ""
          }
        </article>`;
    }

    if (item.type === "multi") {
      const selected = d.multi[item.id] || [];
      const opts = (item.options || [])
        .map((o) => {
          const on = selected.includes(o.id);
          let cls = "drill-opt";
          if (revealed) {
            if (o.correct) cls += " is-correct";
            if (on && !o.correct) cls += " is-wrong";
            if (on) cls += " is-on";
          } else if (on) cls += " is-on";
          return `<button type="button" class="${cls}" data-drill-multi-toggle="${esc(
            modId,
          )}" data-qid="${esc(item.id)}" data-oid="${esc(o.id)}" ${revealed ? "disabled" : ""}>${esc(
            o.text,
          )}</button>`;
        })
        .join("");
      return `
        <article class="drill-item${revealed ? (ans.correct ? " is-ok" : " is-bad") : ""}">
          <h3>${esc(item.prompt)}</h3>
          <p class="muted drill-hint">可多选，选完再提交。</p>
          <div class="drill-opts">${opts}</div>
          <div class="step-actions">
            <button type="button" class="btn primary" data-drill-multi-submit="${esc(modId)}" data-qid="${esc(
              item.id,
            )}" ${revealed ? "disabled" : ""}>提交</button>
          </div>
          ${
            revealed
              ? `<div class="drill-feedback ${ans.correct ? "ok" : "bad"}">
                  <strong>${ans.correct ? "对" : "再想一下"}：</strong>${esc(item.explain || "")}
                </div>`
              : ""
          }
        </article>`;
    }

    // mcq default
    const opts = (item.options || [])
      .map((o) => {
        let cls = "drill-opt";
        if (revealed) {
          if (o.correct) cls += " is-correct";
          if (ans && ans.choice === o.id && !o.correct) cls += " is-wrong";
          if (ans && ans.choice === o.id) cls += " is-on";
        }
        return `<button type="button" class="${cls}" data-drill-mcq="${esc(modId)}" data-qid="${esc(
          item.id,
        )}" data-oid="${esc(o.id)}" ${revealed ? "disabled" : ""}>${esc(o.text)}</button>`;
      })
      .join("");
    return `
      <article class="drill-item${revealed ? (ans.correct ? " is-ok" : " is-bad") : ""}">
        <h3>${esc(item.prompt)}</h3>
        <div class="drill-opts">${opts}</div>
        ${
          revealed
            ? `<div class="drill-feedback ${ans.correct ? "ok" : "bad"}">
                <strong>${ans.correct ? "对" : "再想一下"}：</strong>${esc(item.explain || "")}
              </div>`
            : ""
        }
      </article>`;
  }

  function renderDrillLab(modId) {
    const pack = drillRoot(modId);
    if (!pack) return "";
    const d = drillState(modId);
    const total = (pack.items || []).length;
    const n = drillAnsweredCount(modId);
    const unlocked = drillUnlocked(modId);
    const need = pack.unlockAfter || Math.min(2, total);
    const itemsHtml = (pack.items || []).map((it) => renderDrillItem(modId, it)).join("");

    return `
      <div class="drill-lab" id="drill-lab">
        <header class="drill-head">
          <div class="book-kicker">L1 · 先猜再看</div>
          <h2>带着问题学</h2>
          <p>只问语义，不看 TS/Zig。答完至少 <strong>${need}</strong> 题后解锁 <strong>L2 Pi</strong> 实现层。猜错也算学到。</p>
          <div class="book-meta">
            <span>已答 ${n}/${total}</span>
            <span>${unlocked ? "L2 已解锁" : "L2 仍锁定"}</span>
          </div>
        </header>
        <div class="callout">
          <strong>场景：</strong>${esc(pack.scenario)}
        </div>
        <div class="callout warn">
          <strong>本层问题：</strong>${esc(pack.goal)}
        </div>
        <div class="drill-list">${itemsHtml}</div>
        <div class="step-actions">
          ${
            unlocked
              ? `<button type="button" class="btn primary" data-depth="${esc(modId)}" data-layer="l2">进入 L2 Pi 实现 →</button>`
              : `<button type="button" class="btn" data-drill-force-unlock="${esc(
                  modId,
                )}">跳过问答，强制开 L2</button>`
          }
          <button type="button" class="btn" data-drill-reset="${esc(modId)}">重做本层问答</button>
        </div>
        ${
          !unlocked
            ? `<p class="muted drill-lock-note">还差 ${Math.max(
                0,
                need - n,
              )} 题解锁 L2。动画与伪代码始终在本层可见。</p>`
            : d.forced
              ? `<p class="muted drill-lock-note">你强制打开了 L2——建议仍把问答做完。</p>`
              : ""
        }
      </div>`;
  }

  function renderDepthTabs(modId) {
    const cur = getModuleDepth(modId);
    const unlocked = drillUnlocked(modId);
    const ld = state.layerDone[modId] || {};
    return `
      <nav class="depth-tabs" aria-label="理解深度">
        ${DEPTH_LAYERS.map((L) => {
          const locked = L.id === "l2" && !unlocked;
          const lockedL3 = L.id === "l3" && !unlocked;
          const isLocked = locked || lockedL3;
          const done = !!ld[L.id];
          return `<button type="button" class="depth-tab${cur === L.id ? " is-active" : ""}${
            isLocked ? " is-locked" : ""
          }${done ? " is-done" : ""}" data-depth="${esc(modId)}" data-layer="${esc(L.id)}" ${
            isLocked ? "data-depth-locked=\"1\"" : ""
          }>
            <span class="depth-tab-id">${esc(L.label)}</span>
            <span class="depth-tab-sub">${esc(L.sub)}${done ? " · 已访" : isLocked ? " · 锁" : ""}</span>
          </button>`;
        }).join("")}
      </nav>
      <p class="depth-legend muted">先 L1 概念（任意语言）→ 再 L2 看 Pi 怎么做 → 最后 L3 迁到 Zag / 自己的 agent。</p>`;
  }

  function renderPseudoBlock(chapter) {
    if (!chapter) return "";
    return `
      <section class="book-block pseudo-block" id="code-lesson">
        <div class="book-block-title">
          <span class="book-step">A</span>
          <div><h3>语言无关伪代码</h3><p>和问答预测对照：差在哪一步？</p></div>
        </div>
        <p class="muted">${esc(chapter.question || "")}</p>
        <pre class="book-pseudo"><code>${esc(chapter.pseudo || "")}</code></pre>
      </section>`;
  }

  function renderLayerL1(m, tut, chapter) {
    const diagrams =
      m.id === "loop" && window.PI_DIAGRAMS && window.PI_DIAGRAMS.lesson1Diagrams
        ? window.PI_DIAGRAMS.lesson1Diagrams()
        : "";
    const inv = ((tut && tut.invariants) || [])
      .map((x) => `<li>${esc(x)}</li>`)
      .join("");
    return `
      <div class="depth-pane" data-depth-pane="l1">
        <div class="callout">
          <strong>L1 目标：</strong>建立与语言无关的 harness 语义。不写文件路径，不抄 API 名。
        </div>
        ${
          tut && tut.intro
            ? `<div class="callout ok"><strong>一句话：</strong>${esc(tut.intro)}</div>`
            : `<div class="callout ok"><strong>为什么学：</strong>${esc(m.why)}</div>`
        }
        ${renderDrillLab(m.id)}
        ${
          diagrams
            ? `<div class="section">
                <h2>图解与动画</h2>
                <p class="muted">先看动态过程，再读伪代码。播放 / 单步均可。</p>
                <div class="diag-stack" id="lesson1-diagrams">${diagrams}</div>
              </div>`
            : `<div class="callout warn"><strong>本模块动画待补。</strong>先用场景问答 + 伪代码建立心智模型。</div>`
        }
        ${renderPseudoBlock(chapter)}
        ${
          inv
            ? `<div class="section"><h2>L1 不变量</h2><ol>${inv}</ol></div>`
            : ""
        }
        <div class="section">
          <h2>L1 过关</h2>
          <p>能用自己的话讲清本模块的输入/输出、失败语义，并通过上方场景题，即可进 L2。</p>
        </div>
        <div class="step-actions">
          ${
            drillUnlocked(m.id)
              ? `<button type="button" class="btn primary" data-depth="${esc(m.id)}" data-layer="l2">L1 完成，进入 L2 Pi →</button>`
              : `<button type="button" class="btn" data-drill-scroll-lab="${esc(m.id)}">先完成场景问答</button>`
          }
        </div>
      </div>`;
  }

  function renderLayerL2(m, tut, chapter) {
    if (!drillUnlocked(m.id)) {
      return `
        <div class="depth-pane" data-depth-pane="l2">
          <div class="book-lesson is-locked" id="code-lesson">
            <header class="book-head">
              <div class="book-kicker">L2 锁定</div>
              <h2>先完成 L1 问答</h2>
              <p>Pi 真实代码在本层。动画与伪代码在 L1，不会被锁。</p>
            </header>
            <div class="step-actions">
              <button type="button" class="btn primary" data-depth="${esc(m.id)}" data-layer="l1">回 L1 答题</button>
              <button type="button" class="btn" data-drill-force-unlock="${esc(m.id)}">强制打开 L2</button>
            </div>
          </div>
        </div>`;
    }
    const meta = window.PI_CODEBOOK?.meta || {};
    const sections = ((tut && tut.sections) || [])
      .map(
        (s, i) => `
      <div class="section">
        <h2>${i + 1}. ${esc(s.h)}</h2>
        ${s.html}
      </div>`,
      )
      .join("");
    const readList = (m.read || [])
      .map((x) => `<li><code>${esc(x)}</code></li>`)
      .join("");
    return `
      <div class="depth-pane" data-depth-pane="l2">
        <div class="callout">
          <strong>L2 目标：</strong>用 Pi（TypeScript）当<strong>完整参考实现</strong>，验证 L1 概念如何落地。只读语义，不抄加载器细节。
        </div>
        <div class="book-meta" style="margin-bottom:0.8rem">
          <span>Pi @${esc(meta.piCommit || "snapshot")}</span>
          <span>真实短节选</span>
        </div>
        ${chapter && chapter.pi ? renderSourceCard("pi", chapter.pi) : ""}
        ${
          m.id === "loop"
            ? `<div class="section">
                <h2>读哪里（功能 → 文件）</h2>
                <div class="table-wrap">
                  <table>
                    <thead><tr><th>顺序</th><th>文件</th><th>看什么</th></tr></thead>
                    <tbody>
                      <tr><td>1</td><td><code>packages/agent/README.md</code></td><td>Event Flow</td></tr>
                      <tr><td>2</td><td><code>agent-loop.ts</code> · runAgentLoop</td><td>user 何时 emit</td></tr>
                      <tr><td>3</td><td>runLoop</td><td>双 while + tool 续跑</td></tr>
                      <tr><td>4</td><td>streamAssistantResponse</td><td>两道闸门 + 流式</td></tr>
                    </tbody>
                  </table>
                </div>
                <div class="step-actions">
                  <button type="button" class="btn" data-go="tour">打开 Loop 文件逐步导览</button>
                </div>
              </div>`
            : ""
        }
        ${
          readList
            ? `<div class="section"><h2>去仓库读</h2><ul>${readList}</ul></div>`
            : ""
        }
        ${sections}
        <div class="section">
          <h2>L2 过关</h2>
          <p>${esc(m.pass)}</p>
          <p class="muted">能指认 Pi 关键路径，并说明它如何满足 L1 不变量，即可进 L3。</p>
        </div>
        <div class="step-actions">
          <button type="button" class="btn" data-depth="${esc(m.id)}" data-layer="l1">← L1 概念</button>
          <button type="button" class="btn primary" data-depth="${esc(m.id)}" data-layer="l3">进入 L3 Zag 迁移 →</button>
        </div>
      </div>`;
  }

  function renderLayerL3(m, tut, chapter) {
    if (!drillUnlocked(m.id)) {
      return `
        <div class="depth-pane" data-depth-pane="l3">
          <div class="callout warn"><strong>L3 锁定：</strong>先完成 L1 问答（或强制解锁 L2）。</div>
          <button type="button" class="btn primary" data-depth="${esc(m.id)}" data-layer="l1">回 L1</button>
        </div>`;
    }
    const meta = window.PI_CODEBOOK?.meta || {};
    const mapping = ((chapter && chapter.mapping) || [])
      .map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join("")}</tr>`)
      .join("");
    const gates = ((chapter && chapter.gates) || [])
      .map((gate) => `<li><span aria-hidden="true">□</span><span>${esc(gate)}</span></li>`)
      .join("");
    const ex = ((tut && tut.exercises) || [])
      .map((x) => `<div class="card"><h3>${esc(x.t)}</h3><p>${esc(x.d)}</p></div>`)
      .join("");
    return `
      <div class="depth-pane" data-depth-pane="l3">
        <div class="callout">
          <strong>L3 目标：</strong>把 L1 语义迁进 <strong>Zag</strong>（或你自己的 agent）。诚实标注已实现 / 部分 / 规划中；不伪造 runtime。
        </div>
        <div class="book-meta" style="margin-bottom:0.8rem">
          <span>Zag @${esc(meta.zagCommit || "snapshot")}</span>
          <span>对照 · Gate · 不抄清单</span>
        </div>
        ${chapter && chapter.zag ? renderSourceCard("zag", chapter.zag) : ""}
        ${
          mapping
            ? `<div class="section">
                <h2>Pi → Zag 映射</h2>
                <div class="table-wrap mapping-table">
                  <table>
                    <thead><tr><th>原理</th><th>Pi</th><th>Zag</th><th>迁移结论</th></tr></thead>
                    <tbody>${mapping}</tbody>
                  </table>
                </div>
              </div>`
            : ""
        }
        ${
          gates
            ? `<div class="section book-block gate-block" style="margin-top:1rem">
                <h2>实现 Gate</h2>
                <p class="muted">能测过才算迁进自己的 harness。</p>
                <ul class="gate-list">${gates}</ul>
              </div>`
            : ""
        }
        ${
          ex
            ? `<div class="section"><h2>迁移练习</h2><div class="grid-2">${ex}</div></div>`
            : ""
        }
        <div class="section">
          <h2>六行笔记</h2>
          <pre>模块：${esc(m.title)}
用户可见行为：
L1 不变量：
Pi 证据（路径）：
Zag 现状 / 缺口：
明确不抄：</pre>
        </div>
        <div class="step-actions">
          <button type="button" class="btn" data-depth="${esc(m.id)}" data-layer="l2">← L2 Pi</button>
          <button type="button" class="btn ok" data-mod-done="${esc(m.id)}">模块标为完成</button>
        </div>
        <p class="source-note">${esc(meta.note || "")}</p>
      </div>`;
  }

  function renderModuleBody(m) {
    const tut = window.PI_TUTORIALS && window.PI_TUTORIALS[m.id];
    const chapter = window.PI_CODEBOOK && window.PI_CODEBOOK.chapters && window.PI_CODEBOOK.chapters[m.id];
    const depth = getModuleDepth(m.id);
    markLayerVisited(m.id, depth);
    if (depth === "l2") return renderLayerL2(m, tut, chapter);
    if (depth === "l3") return renderLayerL3(m, tut, chapter);
    return renderLayerL1(m, tut, chapter);
  }

  function renderNumberedCode(source) {
    const code = String(source.code || "")
      .replace(/\\t/g, "\t")
      .replace(/\r\n/g, "\n");
    const start = Number.isFinite(source.lineStart) ? source.lineStart : 1;
    return code
      .split("\n")
      .map(
        (line, index) =>
          `<span class="code-line"><span class="code-ln">${start + index}</span><span class="code-src">${esc(
            line || " ",
          )}</span></span>`,
      )
      .join("");
  }

  function renderSourceCard(side, source) {
    if (!source) return "";
    const meta = window.PI_CODEBOOK?.meta || {};
    const isPi = side === "pi";
    const commit = isPi ? meta.piCommit : meta.zagCommit;
    const badgeClass = isPi ? "reference" : source.status || "partial";
    const badgeText = isPi ? "参考实现" : source.statusLabel || "对照实现";
    const explanations = (source.explain || [])
      .map(
        ([ref, text]) => `
          <li>
            <span class="line-ref">${esc(ref)}</span>
            <span>${esc(text)}</span>
          </li>`,
      )
      .join("");

    return `
      <article class="source-card source-${side}">
        <div class="source-head">
          <div>
            <div class="book-kicker">${isPi ? "PI · REFERENCE" : "ZAG · TRANSLATION"}</div>
            <h3>${isPi ? "Pi 怎样落地" : "Zag 当前怎样实现"}</h3>
          </div>
          <span class="source-badge ${esc(badgeClass)}">${esc(badgeText)}</span>
        </div>
        ${source.statusDetail ? `<p class="source-status-detail">${esc(source.statusDetail)}</p>` : ""}
        <div class="source-path">
          <span>${esc(source.path)}:${esc(source.lines)}</span>
          <span>${esc(source.language)} · @${esc(commit || "snapshot")}</span>
        </div>
        <pre class="source-code" aria-label="${esc(source.path)} 源码节选"><code>${renderNumberedCode(source)}</code></pre>
        ${
          explanations
            ? `<div class="source-explain"><h4>分段解读</h4><ol>${explanations}</ol></div>`
            : ""
        }
      </article>`;
  }

  function renderModule(id) {
    const m = moduleById(id);
    if (!m) return renderCurriculum();
    currentModuleId = id;
    const { prev, next } = moduleAround(id);
    const isDone = !!doneModules()[id];
    const depth = getModuleDepth(id);
    const ld = state.layerDone[id] || {};
    const layerLabel =
      depth === "l2" ? "L2 Pi" : depth === "l3" ? "L3 Zag" : "L1 概念";

    return `
      <div class="hero">
        <h1>${esc(m.num)} · ${esc(m.title)}</h1>
        <p class="lead">${esc(m.oneLiner)}</p>
        <div class="badge-row">
          <span class="badge accent">${esc(layerLabel)}</span>
          <span class="badge">${esc(m.time)}</span>
          <span class="badge">功能 · ${esc(m.layer)}</span>
          <span class="badge">L1${ld.l1 ? "✓" : "·"} L2${ld.l2 ? "✓" : "·"} L3${ld.l3 ? "✓" : "·"}</span>
          ${isDone ? '<span class="badge">模块已完成</span>' : ""}
          ${m.id === "loop" ? '<span class="badge">含动画</span>' : ""}
        </div>
      </div>
      ${renderDepthTabs(id)}
      ${renderModuleBody(m)}
      <div class="step-actions" style="margin-top:1.2rem">
        <button type="button" class="btn" data-go="curriculum">课程地图</button>
        <button type="button" class="btn" data-go="principles">原理总纲</button>
        <button type="button" class="btn" data-go="how">怎么学</button>
      </div>
      <div class="pager">
        ${prev ? `<button type="button" class="btn" data-go="${prev.id}">← ${esc(prev.num)} ${esc(prev.short)}</button>` : "<span></span>"}
        ${next ? `<button type="button" class="btn primary" data-go="${next.id}">${esc(next.num)} ${esc(next.short)} →</button>` : "<span></span>"}
      </div>
    `;
  }

  function renderPrinciples() {
    return `
      <div class="hero">
        <h1>原理 · Agent Harness</h1>
        <p class="lead">先建立心智模型，再进功能模块挖代码。这里讲「为什么这样设计」；课程地图讲「按什么顺序练」。</p>
        <div class="badge-row">
          <span class="badge accent">必读</span>
          <span class="badge">语义优先</span>
          <span class="badge">不抄 TS 加载器</span>
        </div>
      </div>

      <div class="callout">
        <strong>一句话：</strong>模型只是引擎；Code Agent 好不好，主要看 <strong>harness</strong>——工具怎么跑、结果怎么回灌、会话怎么记、失败怎么暴露、人怎么插话。
      </div>
      <div class="callout ok">
        <strong>怎么读本站：</strong>本页是全局 L1 总纲。进功能模块后走 <strong>L1 概念 → L2 Pi → L3 Zag</strong>，不要一上来就啃源码。
      </div>

      <div class="section">
        <h2>1. Harness 是什么</h2>
        <p>LLM 会「想 call 哪个 tool」；它<strong>不会</strong>可靠地：执行工具、把结果写回上下文、处理取消、压缩窗口、持久化分支、拦危险命令。这些全是 harness 的活。</p>
        <pre class="event-tree">用户 prompt
    │
    ▼
┌─────────── Harness ───────────────────────────┐
│  transcript ──► provider.chat ──► assistant     │
│       ▲                               │         │
│       │                          tool_calls?    │
│       │                          no → 结束      │
│       │                          yes ↓          │
│       └──── 执行 tool，role=tool 回灌 ──────────│
└───────────────────────────────────────────────┘
    │
    ▼
  给用户看的答案 / 事件流 / 会话文件</pre>
        <div class="grid-2">
          <div class="card ok"><h3>谁决定 call tool？</h3><p><strong>模型</strong></p></div>
          <div class="card ok"><h3>谁执行、谁回灌？</h3><p><strong>Harness</strong></p></div>
        </div>
      </div>

      <div class="section">
        <h2>2. 最小真理（Loop）</h2>
        <p>任何 coding agent 的内核都是这条循环。语言可以是 TS / Zig / Rust，语义不变：</p>
        <ol>
          <li><strong>Run</strong>：一次用户 prompt（或 continue）整次工作。</li>
          <li><strong>Turn</strong>：一轮「调模型 +（可选）跑完本轮 tools」。</li>
          <li>有 toolCall → harness 执行 → 结果进 transcript → <strong>自动再开 turn</strong>。</li>
          <li>无 toolCall → run 结束。</li>
        </ol>
        <p class="muted">详细动画与事件树在模块 <button type="button" class="btn" data-go="loop" style="display:inline;padding:0.15rem 0.5rem">01 Loop</button>。</p>
      </div>

      <div class="section">
        <h2>3. 三个「Harness」别混</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>名字</th><th>是什么</th><th>学的时候</th></tr></thead>
            <tbody>
              <tr><td><strong>agent-loop</strong></td><td>运行循环 + 事件 + tool 调度</td><td>第一优先 · 模块 01–02</td></tr>
              <tr><td><strong>AgentHarness</strong></td><td>loop 之上：session、phase、snapshot、busy</td><td>模块 04–06</td></tr>
              <tr><td><strong>evals pi-harness</strong></td><td>评测夹具：真 session 跑行为题</td><td>模块 13 · 质量门禁</td></tr>
            </tbody>
          </table>
        </div>
        <p class="muted">口语都叫 harness，层不一样。混了就会「学评测却在找 loop」。</p>
      </div>

      <div class="section">
        <h2>4. 可借鉴什么（四层）</h2>
        <p>学 Pi 是学<strong>语义与不变量</strong>，不是 fork 实现。</p>

        <div class="layer l1">
          <div class="layer-h">第一层 · 必学（harness 真理）</div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>主题</th><th>学什么</th><th class="dont">不学什么</th></tr></thead>
              <tbody>
                <tr><td>核心循环</td><td>prompt → model → tool → 回灌</td><td class="dont">具体 TS 写法</td></tr>
                <tr><td>事件</td><td>有序生命周期；run / turn / message 边界</td><td class="dont">事件名必须字节一致</td></tr>
                <tr><td>工具</td><td>执行语义、失败回灌、权限钩子</td><td class="dont">每个函数签名</td></tr>
                <tr><td>会话</td><td>树、leaf、可恢复；存储可插拔</td><td class="dont">JSONL 字段兼容</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="layer l2">
          <div class="layer-h">第二层 · 强烈建议（能跑 → 能用）</div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>主题</th><th>为什么</th></tr></thead>
              <tbody>
                <tr><td>Compaction</td><td>长对话必炸；压完 context 怎么重建</td></tr>
                <tr><td>Cancel / steering / follow-up</td><td>能停、能改口、能排队</td></tr>
                <tr><td>权限与 trust</td><td>默认与用户同权 → 边界要显式</td></tr>
                <tr><td>System + resources</td><td>turn snapshot 里装什么</td></tr>
                <tr><td>Skill / Prompt 模板</td><td>无代码扩展，高 ROI</td></tr>
                <tr><td>失败语义</td><td>error 如何进 transcript；不假装成功</td></tr>
              </tbody>
            </table>
          </div>
        </div>

        <div class="layer l3">
          <div class="layer-h">第三层 · 设计原则（比功能清单更值钱）</div>
          <div class="grid-2" style="padding:0.85rem">
            <div class="card"><h3>核心小，扩展外置</h3><p>默认工具少；能力靠 Skill / Extension / Package 长出来，而不是塞进内核。</p></div>
            <div class="card"><h3>Turn snapshot</h3><p>进行中的 turn 用快照；改 model/tools 只影响<strong>下一轮</strong>，不污染当前请求。</p></div>
            <div class="card"><h3>消息分层</h3><p>AgentMessage 可含 UI-only；进 LLM 前必须 <code>transformContext</code> + <code>convertToLlm</code>。</p></div>
            <div class="card"><h3>多模式共用 kernel</h3><p>interactive / print / RPC / SDK 壳不同，事件与 loop 真相一套。</p></div>
            <div class="card"><h3>可观测</h3><p>有序事件 + trace；TUI / headless / 评测共用同一套生命周期。</p></div>
            <div class="card"><h3>安全默认诚实</h3><p>无内置细粒度权限时，要说清楚；隔离靠容器/微 VM，不假装沙箱。</p></div>
          </div>
        </div>

        <div class="layer l4">
          <div class="layer-h">第四层 · 按需（产品广度）</div>
          <div class="table-wrap">
            <table>
              <thead><tr><th>主题</th><th>何时</th></tr></thead>
              <tbody>
                <tr><td>多 Provider / OAuth</td><td>要接很多家模型</td></tr>
                <tr><td>TUI 差分渲染</td><td>要完整终端产品</td></tr>
                <tr><td>Extension 加载器</td><td>只学「能注册什么」，不学 jiti</td></tr>
                <tr><td>server / RPC</td><td>远程或多会话</td></tr>
                <tr><td>evals</td><td>要回归 Gate</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="section">
        <h2>5. 用别的语言做时（如 Zig）</h2>
        <p><strong>可以做扩展，形态不同。</strong>别抄进程内 TS 热加载。</p>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Pi 功能面</th><th>Zig 友好载体</th></tr></thead>
            <tbody>
              <tr><td>内置 Tool / Provider</td><td>E0 静态源码组合（同进程、可信）</td></tr>
              <tr><td>Skill / Prompt 模板</td><td>E1 被动资源（无执行权限）</td></tr>
              <tr><td>MCP / 外部程序</td><td>E2 子进程协议</td></tr>
              <tr><td>第三方可分发扩展</td><td>E3 WASM + 能力边界</td></tr>
            </tbody>
          </table>
        </div>
        <div class="callout warn">
          <strong>拒绝：</strong>稳定 <code>.so</code> ABI、为了像 Pi 而内嵌 JS/Lua VM。发挥语言的：显式错误、所有权、fail-closed、进程隔离。
        </div>
      </div>

      <div class="section">
        <h2>6. 明确不抄</h2>
        <ul>
          <li>jiti 动态加载 <code>.ts</code> 扩展</li>
          <li>npm 扩展市场与包管理兼容</li>
          <li>扩展直接拿 renderer / 终端原始指针</li>
          <li>30+ provider 一次学完</li>
          <li>类名、JSONL 字段、CLI flag 字节级对齐</li>
        </ul>
      </div>

      <div class="section">
        <h2>7. 和「功能模块」的关系</h2>
        <pre class="event-tree">原理（本页）     →  建立「对不对」的尺子
怎么学             →  问题驱动 + 时间盒
课程地图 01–13     →  按功能练（Loop / Tools / Session…）
概览 · 仓库地图    →  需要时查「文件在哪」
Loop 文件导览      →  仅服务模块 01 的打开顺序</pre>
        <div class="step-actions">
          <button type="button" class="btn primary" data-go="loop">去 01 Loop 看动画 →</button>
          <button type="button" class="btn" data-go="curriculum">课程地图</button>
          <button type="button" class="btn" data-go="how">怎么学</button>
        </div>
      </div>
      ${pager({ id: "home", label: "概览" }, { id: "how", label: "怎么学" })}
    `;
  }

  function renderHow() {
    const { prev, next } = navAround("how");
    return `
      <div class="hero">
        <h1>怎么学</h1>
        <p class="lead">教程是 <strong>13 个功能 × 3 层理解</strong>。先概念，再 Pi，再迁到 Zag。</p>
      </div>
      <div class="callout ok">
        <strong>三层：</strong>L1 语言无关概念 → L2 Pi（TS）证据 → L3 Zag / 自己的 agent。横轴是功能，纵轴是深度。
      </div>

      <div class="section">
        <h2>三层各学什么</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>层</th><th>问题</th><th>内容</th><th>过关</th></tr></thead>
            <tbody>
              <tr><td><strong>L1 概念</strong></td><td>为什么需要？边界？失败？</td><td>场景问答 · 动画 · 伪代码 · 不变量</td><td>能默写语义，问答过</td></tr>
              <tr><td><strong>L2 Pi</strong></td><td>Pi 怎么落地？</td><td>真实路径与节选 · 文件导览</td><td>能指认关键代码与不变量对应</td></tr>
              <tr><td><strong>L3 Zag</strong></td><td>迁到我这边？</td><td>对照 · 状态徽章 · Gate · 不抄清单</td><td>有可测 Gate 或诚实「规划中」</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="section">
        <h2>单模块流程</h2>
        <pre class="event-tree">L1  读场景 → 先猜问答 → 看动画/伪代码 → 钉不变量
        ↓（答够题解锁）
L2  打开 Pi 节选 → 对照 L1 → 需要时文件导览
        ↓
L3  看 Zag 现状 → 映射表 → 写 Gate / 笔记 → 标完成</pre>
      </div>

      <div class="section">
        <h2>好习惯 / 坏习惯</h2>
        <div class="grid-2">
          <div class="card ok">
            <h3>好习惯</h3>
            <p>默认停在 L1 · 动画先于代码 · 猜错写原因 · L3 诚实标注缺口 · Gate 可测</p>
          </div>
          <div class="card warn">
            <h3>坏习惯</h3>
            <p>一上来滚 L2 源码 · 跳过 L1 动画 · 把 jiti/类名当真理 · 三层混成一页硬读</p>
          </div>
        </div>
      </div>

      <div class="callout">
        <strong>规则：</strong>没有 L1 问题，不进 L2 源码；没有 L1 语义，不谈 L3 迁移。
      </div>
      <div class="step-actions">
        <button type="button" class="btn primary" data-go="loop">从 01 Loop · L1 开始 →</button>
        <button type="button" class="btn" data-go="curriculum">课程地图</button>
      </div>
      ${pager(prev, next)}
    `;
  }

  function refreshModuleView(modId) {
    const id = modId || currentModuleId;
    if (!moduleById(id)) return;
    const y = window.scrollY;
    view = id;
    currentModuleId = id;
    stage.innerHTML = renderModule(id);
    if (
      id === "loop" &&
      getModuleDepth(id) === "l1" &&
      window.PI_DIAGRAMS &&
      window.PI_DIAGRAMS.mountPlayers
    ) {
      window.PI_DIAGRAMS.mountPlayers(stage);
    }
    saveProgress();
    window.scrollTo(0, y);
  }

  function renderTour() {
    const done = doneSteps();
    const cards = STEPS.map((s) => {
      const isDone = !!done[s.id];
      const isOpen = openStep === s.id;
      return `
        <article class="step-card${isOpen ? " is-open is-active" : ""}${isDone ? " is-done" : ""}" data-step="${s.id}">
          <button type="button" class="step-head" data-toggle-step="${s.id}">
            <span class="step-num">${isDone ? "✓" : s.num}</span>
            <span class="step-meta">
              <div class="step-title">${esc(s.title)}</div>
              <div class="step-time">${esc(s.time)} · 打开 ${esc(s.open)}</div>
            </span>
          </button>
          <div class="step-body">
            <p><strong>打开</strong></p>
            <div>${fileChips(s.files)}</div>
            <p style="margin-top:0.85rem"><strong>怎么看</strong></p>
            <p class="muted">${esc(s.how)}</p>
            <p><strong>过关</strong></p>
            <p class="muted">${esc(s.pass)}</p>
            <p><strong>下一步提示</strong></p>
            <p class="muted">${esc(s.next)}</p>
            ${
              s.skip && s.skip.length
                ? `<p><strong class="dont">先别进</strong></p><div>${fileChips(s.skip)}</div>`
                : ""
            }
            <div class="step-actions">
              <button type="button" class="btn ok" data-mark-done="${s.id}">${isDone ? "标为未完成" : "标为已完成"}</button>
              ${
                STEPS[STEPS.findIndex((x) => x.id === s.id) + 1]
                  ? `<button type="button" class="btn primary" data-toggle-step="${
                      STEPS[STEPS.findIndex((x) => x.id === s.id) + 1].id
                    }">下一步</button>`
                  : `<button type="button" class="btn primary" data-go="loop">回 01 Loop 课 →</button>`
              }
            </div>
          </div>
        </article>`;
    }).join("");

    return `
      <div class="hero">
        <h1>Loop 文件导览</h1>
        <p class="lead">从属模块 <strong>01 核心循环</strong>。按文件打开，不是按包扫仓。</p>
        <div class="badge-row">
          <span class="badge accent">模块 01 附属</span>
          <span class="badge">j / k 步骤</span>
        </div>
      </div>
      <div class="callout">
        <strong>主课在：</strong>左侧点 <strong>01 Loop</strong> 看动画与不变量；这里只解决「打开哪个文件」。
      </div>
      <div class="section">
        <h2>步骤</h2>
        <div class="steps-list" id="steps-list">${cards}</div>
      </div>
      ${pager({ id: "loop", label: "01 Loop" }, { id: "tools", label: "02 Tools" })}
    `;
  }

  function renderNotes() {
    return `
      <div class="hero">
        <h1>笔记</h1>
        <p class="lead">按功能模块记 6 行。左侧进度 = 勾选完成的模块数。</p>
      </div>
      <div class="section">
        <h2>模板</h2>
        <pre>模块：
用户可见行为：
不变量：
失败时：
我的实现/缺口：
明确不抄：</pre>
      </div>
      <div class="section">
        <h2>模块过关句</h2>
        <div class="table-wrap">
          <table>
            <thead><tr><th>#</th><th>过关</th></tr></thead>
            <tbody>
              ${MODULES.map((m) => `<tr><td>${esc(m.num)}</td><td>${esc(m.pass)}</td></tr>`).join("")}
            </tbody>
          </table>
        </div>
      </div>
      <div class="callout">
        <strong>下一步：</strong>做完 01 Loop 后进入 02 Tools；每章都按同一书籍结构练到 Gate。
      </div>
      ${pager({ id: "curriculum", label: "课程地图" }, { id: "loop", label: "01 Loop" })}
    `;
  }

  const renderers = {
    home: renderHome,
    principles: renderPrinciples,
    how: renderHow,
    curriculum: renderCurriculum,
    tour: renderTour,
    notes: renderNotes,
  };

  function setView(id) {
    if (id === "lesson1") id = "loop";
    if (id === "what") id = "principles";
    const isMod = !!moduleById(id);
    if (!renderers[id] && !isMod) id = "home";
    view = id;
    if (isMod) currentModuleId = id;

    const navItem = NAV.find((n) => n.id === id);
    const mod = moduleById(id);
    crumb.textContent = mod ? `${mod.num} · ${mod.title}` : navItem ? navItem.label : id;

    if (isMod) stage.innerHTML = renderModule(id);
    else stage.innerHTML = renderers[id]();

    if (
      id === "loop" &&
      getModuleDepth(id) === "l1" &&
      window.PI_DIAGRAMS &&
      window.PI_DIAGRAMS.mountPlayers
    ) {
      window.PI_DIAGRAMS.mountPlayers(stage);
    }
    saveProgress();
    closeRail();
    window.scrollTo(0, 0);
  }

  function onClick(e) {
    const depthBtn = e.target.closest("[data-depth][data-layer]");
    if (depthBtn) {
      const modId = depthBtn.dataset.depth;
      const layer = depthBtn.dataset.layer;
      if (depthBtn.dataset.depthLocked === "1") {
        const lab = stage.querySelector("#drill-lab");
        if (lab) lab.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      if ((layer === "l2" || layer === "l3") && !drillUnlocked(modId)) {
        const lab = stage.querySelector("#drill-lab");
        if (lab) lab.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      setModuleDepth(modId, layer);
      refreshModuleView(modId);
      window.scrollTo(0, 0);
      return;
    }

    const drillEl = e.target.closest(
      "[data-drill-mcq],[data-drill-multi-toggle],[data-drill-multi-submit],[data-drill-order-push],[data-drill-order-pop],[data-drill-order-clear],[data-drill-order-submit],[data-drill-force-unlock],[data-drill-reset],[data-drill-scroll-code],[data-drill-scroll-lab]",
    );
    if (drillEl) {
      handleDrillClick(drillEl);
      return;
    }

    const t = e.target.closest(
      "[data-view],[data-go],[data-toggle-step],[data-mark-done],[data-mod-done]",
    );
    if (!t) return;

    if (t.dataset.view) {
      setView(t.dataset.view);
      return;
    }
    if (t.dataset.go) {
      setView(t.dataset.go);
      return;
    }
    if (t.dataset.modDone) {
      const id = t.dataset.modDone;
      setModuleDone(id, !doneModules()[id]);
      setView(id);
      return;
    }
    if (t.dataset.toggleStep) {
      openStep = t.dataset.toggleStep;
      if (view !== "tour") setView("tour");
      else {
        saveProgress();
        stage.innerHTML = renderTour();
        const el = stage.querySelector(`[data-step="${openStep}"]`);
        if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
      return;
    }
    if (t.dataset.markDone) {
      const id = t.dataset.markDone;
      setStepDone(id, !doneSteps()[id]);
      stage.innerHTML = renderTour();
    }
  }

  function handleDrillClick(el) {
    const modId =
      el.dataset.drillMcq ||
      el.dataset.drillMultiToggle ||
      el.dataset.drillMultiSubmit ||
      el.dataset.drillOrderPush ||
      el.dataset.drillOrderPop ||
      el.dataset.drillOrderClear ||
      el.dataset.drillOrderSubmit ||
      el.dataset.drillForceUnlock ||
      el.dataset.drillReset ||
      el.dataset.drillScrollCode ||
      el.dataset.drillScrollLab ||
      currentModuleId;
    const pack = drillRoot(modId);
    const d = drillState(modId);
    const qid = el.dataset.qid;
    const oid = el.dataset.oid;
    const item = pack && qid ? (pack.items || []).find((x) => x.id === qid) : null;

    if (el.dataset.drillScrollCode) {
      const code = stage.querySelector("#code-lesson");
      if (code) code.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (el.dataset.drillScrollLab) {
      const lab = stage.querySelector("#drill-lab");
      if (lab) lab.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    if (el.dataset.drillForceUnlock) {
      d.unlocked = true;
      d.forced = true;
      setModuleDepth(modId, "l2");
      refreshModuleView(modId);
      window.scrollTo(0, 0);
      return;
    }
    if (el.dataset.drillReset) {
      state.drills[modId] = { answered: {}, order: {}, multi: {}, unlocked: false };
      refreshModuleView(modId);
      const lab = stage.querySelector("#drill-lab");
      if (lab) lab.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }

    if (!item) return;

    if (el.dataset.drillMcq) {
      if (d.answered[qid]) return;
      const correct = gradeMcq(item, oid);
      d.answered[qid] = { choice: oid, correct: correct };
      if (drillUnlocked(modId)) {
        d.unlocked = true;
        markLayerVisited(modId, "l1");
      }
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillMultiToggle) {
      if (d.answered[qid]) return;
      const cur = d.multi[qid] || [];
      const next = cur.includes(oid) ? cur.filter((x) => x !== oid) : cur.concat([oid]);
      d.multi[qid] = next;
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillMultiSubmit) {
      if (d.answered[qid]) return;
      const selected = d.multi[qid] || [];
      d.answered[qid] = { choice: selected.slice(), correct: gradeMulti(item, selected) };
      if (drillUnlocked(modId)) {
        d.unlocked = true;
        markLayerVisited(modId, "l1");
      }
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillOrderPush) {
      if (d.answered[qid]) return;
      const cur = d.order[qid] || [];
      if (!cur.includes(oid)) d.order[qid] = cur.concat([oid]);
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillOrderPop) {
      if (d.answered[qid]) return;
      d.order[qid] = (d.order[qid] || []).filter((x) => x !== oid);
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillOrderClear) {
      if (d.answered[qid]) return;
      d.order[qid] = [];
      refreshModuleView(modId);
      return;
    }

    if (el.dataset.drillOrderSubmit) {
      if (d.answered[qid]) return;
      const order = d.order[qid] || [];
      d.answered[qid] = { choice: order.slice(), correct: gradeOrder(item, order) };
      if (drillUnlocked(modId)) {
        d.unlocked = true;
        markLayerVisited(modId, "l1");
      }
      refreshModuleView(modId);
    }
  }

  function onKey(e) {
    if (e.target.matches("input,textarea")) return;
    if (e.key === "t") {
      toggleTheme();
      return;
    }
    const byKey = NAV.find((n) => n.key === e.key);
    if (byKey) {
      setView(byKey.id);
      return;
    }
    if (view === "tour" && (e.key === "j" || e.key === "k")) {
      const idx = STEPS.findIndex((s) => s.id === openStep);
      const next = e.key === "j" ? Math.min(STEPS.length - 1, idx + 1) : Math.max(0, idx - 1);
      openStep = STEPS[next].id;
      saveProgress();
      stage.innerHTML = renderTour();
      const el = stage.querySelector(`[data-step="${openStep}"]`);
      if (el) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  menuBtn.addEventListener("click", () => {
    if (rail.classList.contains("is-open")) closeRail();
    else openRail();
  });
  themeToggle.addEventListener("click", toggleTheme);
  document.body.addEventListener("click", (e) => {
    if (document.body.classList.contains("rail-open") && !rail.contains(e.target) && e.target !== menuBtn) {
      closeRail();
    }
  });

  // init theme (already applied in <head>; refresh control labels)
  setTheme(document.documentElement.getAttribute("data-theme") || "light");
  renderNav();
  updateProgressUi();
  setView(view);
})();
