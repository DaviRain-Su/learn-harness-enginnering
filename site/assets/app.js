(function () {
  const C = window.HE_CONTENT;
  const CUR = window.HE_CURRICULUM;
  if (!C) {
    document.getElementById("stage").innerHTML =
      "<p class='empty'>缺少 content.js。请在仓库根目录运行：<code>node site/generate.mjs</code></p>";
    return;
  }

  const STORE_KEY = "he-lab-progress-v1";
  const COURSE_KEY = "he-lab-course-v1";
  const THEME_KEY = "he-lab-theme-v1";
  const stage = document.getElementById("stage");
  const crumb = document.getElementById("crumb");
  const rail = document.getElementById("rail");
  const searchInput = document.getElementById("global-search");
  const themeToggle = document.getElementById("theme-toggle");

  const state = {
    view: CUR ? "course" : "home",
    pathIndex: 0,
    lessonIndex: 0,
    libraryFilter: "all",
    search: "",
    progress: loadJSON(STORE_KEY),
    course: loadJSON(COURSE_KEY),
    theme: getTheme(),
    quizAnswered: false,
  };

  function loadJSON(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || "{}");
    } catch {
      return {};
    }
  }

  function getTheme() {
    const t = document.documentElement.getAttribute("data-theme");
    return t === "dark" ? "dark" : "light";
  }

  function applyTheme(theme) {
    state.theme = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", state.theme);
    try {
      localStorage.setItem(THEME_KEY, state.theme);
    } catch (_) {}
    const icon = document.getElementById("theme-icon");
    const label = document.getElementById("theme-label");
    if (icon) icon.textContent = state.theme === "dark" ? "☾" : "☀";
    if (label) label.textContent = state.theme === "dark" ? "深色" : "浅色";
    if (themeToggle) {
      themeToggle.setAttribute(
        "aria-label",
        state.theme === "dark" ? "切换到浅色" : "切换到深色"
      );
    }
  }

  function saveProgress() {
    localStorage.setItem(STORE_KEY, JSON.stringify(state.progress));
    updateProgressUI();
  }

  function saveCourse() {
    localStorage.setItem(COURSE_KEY, JSON.stringify(state.course));
    updateProgressUI();
  }

  function sourceById(id) {
    return C.sources.find((s) => s.id === id);
  }

  function orderedSources() {
    return C.meta.pathOrder
      .map((id) => sourceById(id))
      .filter(Boolean)
      .concat(C.sources.filter((s) => !C.meta.pathOrder.includes(s.id)));
  }

  function lessons() {
    return CUR ? CUR.lessons : [];
  }

  function requiredLessons() {
    return lessons().filter((l) => !l.optional);
  }

  function isDone(id) {
    return !!state.progress[id];
  }

  function setDone(id, done) {
    if (done) state.progress[id] = true;
    else delete state.progress[id];
    saveProgress();
  }

  function isLessonDone(id) {
    return !!(state.course[id] && state.course[id].passed);
  }

  function markLessonPassed(id) {
    state.course[id] = {
      passed: true,
      at: new Date().toISOString(),
    };
    saveCourse();
  }

  function lessonUnlocked(index) {
    const list = lessons();
    if (index <= 0) return true;
    // sequential unlock on required chain; optional L14 unlocks after L13
    for (let i = 0; i < index; i++) {
      const prev = list[i];
      if (prev.optional) continue;
      if (!isLessonDone(prev.id)) return false;
    }
    return true;
  }

  function firstIncompleteIndex() {
    const list = lessons();
    for (let i = 0; i < list.length; i++) {
      if (!isLessonDone(list[i].id) && lessonUnlocked(i)) return i;
    }
    return Math.max(0, list.length - 1);
  }

  function updateProgressUI() {
    const list = requiredLessons();
    const done = list.filter((l) => isLessonDone(l.id)).length;
    const pct = list.length ? Math.round((done / list.length) * 100) : 0;
    const t = document.getElementById("path-progress-text");
    const b = document.getElementById("path-progress-bar");
    if (t) t.textContent = pct + "%";
    if (b) b.style.width = pct + "%";
  }

  function setCrumb(t) {
    crumb.textContent = t;
  }

  function setActiveNav() {
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.view === state.view);
    });
  }

  function go(view, opts = {}) {
    state.view = view;
    state.quizAnswered = false;
    if (typeof opts.pathIndex === "number") state.pathIndex = opts.pathIndex;
    if (typeof opts.lessonIndex === "number") state.lessonIndex = opts.lessonIndex;
    if (opts.sourceId) {
      const idx = orderedSources().findIndex((s) => s.id === opts.sourceId);
      if (idx >= 0) {
        state.view = "path";
        state.pathIndex = idx;
      }
    }
    if (opts.lessonId) {
      const idx = lessons().findIndex((l) => l.id === opts.lessonId);
      if (idx >= 0) {
        state.view = "course";
        state.lessonIndex = idx;
      }
    }
    setActiveNav();
    render();
    rail.classList.remove("is-open");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function shortTitle(t) {
    return t.replace(/^S\d+\s*[·•]\s*/i, "").slice(0, 42);
  }

  function firstSentence(md) {
    const m = md.match(/^##\s+一句话\s*\n+(.+)$/m);
    if (m) return m[1].replace(/\*\*/g, "").slice(0, 120);
    const p = md
      .split("\n")
      .find(
        (l) =>
          l.trim() &&
          !l.startsWith("#") &&
          !l.startsWith("-") &&
          !l.startsWith("|")
      );
    return (p || "").replace(/\*\*/g, "").slice(0, 120);
  }

  function summarizeHome(md) {
    if (!md) return "";
    return (
      md.split("\n").slice(0, 60).join("\n") +
      "\n\n…（完整 README 见仓库根目录）"
    );
  }

  /* -------- course -------- */

  function viewCourse() {
    if (!CUR) {
      stage.innerHTML = "<p class='empty'>缺少 curriculum.js</p>";
      return;
    }
    setCrumb("交互课程");
    const list = lessons();
    if (state.lessonIndex >= list.length) state.lessonIndex = list.length - 1;
    if (state.lessonIndex < 0) state.lessonIndex = 0;

    // jump to first incomplete on first open of empty progress
    if (!Object.keys(state.course).length && state.lessonIndex === 0) {
      /* keep L00 */
    }

    const cur = list[state.lessonIndex];
    const unlocked = lessonUnlocked(state.lessonIndex);
    const mod = CUR.modules.find((m) => m.id === cur.module);

    const railHtml = CUR.modules
      .map((m) => {
        const items = list
          .map((l, i) => ({ l, i }))
          .filter((x) => x.l.module === m.id)
          .map(({ l, i }) => {
            const done = isLessonDone(l.id);
            const lock = !lessonUnlocked(i);
            return `<button type="button" class="lesson-item ${
              i === state.lessonIndex ? "is-active" : ""
            } ${done ? "is-done" : ""} ${lock ? "is-locked" : ""}" data-li="${i}" ${
              lock ? "disabled" : ""
            }>
              <span class="dot"></span>
              <span>${l.id} ${window.HE_MD.escapeHtml(l.title)}${
              l.optional ? " · 选修" : ""
            }</span>
              <span class="mins">${l.minutes}m</span>
            </button>`;
          })
          .join("");
        return `<div class="mod-block">
          <div class="mod-head">
            <strong style="border-left-color:${m.color}">${m.name}</strong>
            <span>${m.goal}</span>
          </div>
          ${items}
        </div>`;
      })
      .join("");

    const takes = (cur.takeaways || [])
      .map((t) => `<li>${window.HE_MD.escapeHtml(t)}</li>`)
      .join("");

    let bodyBlock = "";
    if (!unlocked) {
      bodyBlock = `<p class="empty">请先通过上一课的测验解锁。</p>`;
    } else {
      bodyBlock = `
        <div class="takeaways">
          <h3>本课带走</h3>
          <ul>${takes}</ul>
        </div>
        <div class="md">${window.HE_MD.renderMarkdown(cur.body || "")}</div>
        ${renderQuiz(cur)}
        <div class="reader-actions" style="margin-top:16px">
          <button type="button" class="btn" id="lesson-prev" ${
            state.lessonIndex === 0 ? "disabled" : ""
          }>← 上一课</button>
          <button type="button" class="btn primary" id="lesson-next" ${
            state.lessonIndex >= list.length - 1 ? "disabled" : ""
          }>下一课 →</button>
        </div>`;
    }

    stage.innerHTML = `
      <section class="hero" style="margin-bottom:16px">
        <div class="hero-kicker">
          <div class="formula">${window.HE_MD.escapeHtml(CUR.title)}</div>
          <span class="chip">${mod ? window.HE_MD.escapeHtml(mod.name) : ""}</span>
          <span class="chip">${cur.minutes} min</span>
        </div>
        <h1 style="font-size:clamp(1.55rem,3vw,2.15rem);max-width:24ch">${window.HE_MD.escapeHtml(
          cur.title
        )}</h1>
        <p class="lede">${window.HE_MD.escapeHtml(CUR.tagline)}</p>
        <div class="course-hero-actions">
          <button type="button" class="btn" data-go="experiments">做完课去跑 E01</button>
          <button type="button" class="btn" data-go="library">资料库（按需）</button>
        </div>
      </section>
      <div class="course-layout">
        <aside class="course-rail">${railHtml}</aside>
        <article class="reader">${bodyBlock}</article>
      </div>
    `;

    stage.querySelectorAll("[data-li]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.li);
        if (!lessonUnlocked(i)) return;
        state.lessonIndex = i;
        state.quizAnswered = false;
        render();
      });
    });
    stage.querySelectorAll("[data-go]").forEach((el) =>
      el.addEventListener("click", () => go(el.dataset.go))
    );
    document.getElementById("lesson-prev")?.addEventListener("click", () => {
      state.lessonIndex = Math.max(0, state.lessonIndex - 1);
      state.quizAnswered = false;
      render();
    });
    document.getElementById("lesson-next")?.addEventListener("click", () => {
      const next = state.lessonIndex + 1;
      if (!lessonUnlocked(next) && !isLessonDone(cur.id)) {
        alert("请先完成本课测验再进入下一课。");
        return;
      }
      if (next < list.length && lessonUnlocked(next)) {
        state.lessonIndex = next;
        state.quizAnswered = false;
        render();
      }
    });
    wireQuiz(cur);
  }

  function renderQuiz(lesson) {
    const q = lesson.quiz;
    if (!q) return "";
    const opts = q.options
      .map(
        (o, i) =>
          `<button type="button" class="quiz-opt" data-qi="${i}">${String.fromCharCode(
            65 + i
          )}. ${window.HE_MD.escapeHtml(o)}</button>`
      )
      .join("");
    return `<div class="quiz" id="quiz-box">
      <h3>验证环 · 小测验</h3>
      <p style="margin:0 0 8px;color:var(--ink-soft)">${window.HE_MD.escapeHtml(
        q.q
      )}</p>
      ${opts}
      <div class="quiz-feedback" id="quiz-fb" hidden></div>
    </div>`;
  }

  function wireQuiz(lesson) {
    const q = lesson.quiz;
    if (!q) return;
    const fb = document.getElementById("quiz-fb");
    document.querySelectorAll(".quiz-opt").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (state.quizAnswered && isLessonDone(lesson.id)) return;
        const qi = Number(btn.dataset.qi);
        const correct = qi === q.answer;
        state.quizAnswered = true;
        document.querySelectorAll(".quiz-opt").forEach((b, i) => {
          b.disabled = true;
          if (i === q.answer) b.classList.add("is-correct");
          if (i === qi && !correct) b.classList.add("is-wrong");
        });
        if (fb) {
          fb.hidden = false;
          fb.innerHTML = correct
            ? `<strong>正确。</strong> ${window.HE_MD.escapeHtml(q.explain)}`
            : `<strong>再想想。</strong> ${window.HE_MD.escapeHtml(q.explain)}`;
        }
        if (correct) {
          markLessonPassed(lesson.id);
          // refresh rail done state without losing feedback
          setTimeout(() => {
            /* soft update progress only */
            updateProgressUI();
            document
              .querySelectorAll(".lesson-item")
              .forEach((el) => {
                const i = Number(el.dataset.li);
                const l = lessons()[i];
                if (l && isLessonDone(l.id)) el.classList.add("is-done");
                if (l && lessonUnlocked(i)) {
                  el.classList.remove("is-locked");
                  el.disabled = false;
                }
              });
          }, 50);
        }
      });
    });
  }

  /* -------- other views -------- */

  function viewHome() {
    setCrumb("概览");
    const req = requiredLessons();
    const done = req.filter((l) => isLessonDone(l.id)).length;
    const formula = window.HE_MD.escapeHtml(C.meta.formula || "Agent = Model + Harness");
    stage.innerHTML = `
      <section class="hero">
        <div class="hero-kicker">
          <div class="formula">${formula}</div>
        </div>
        <div class="hero-thesis">
          <pre class="schematic" aria-hidden="true">┌ model ─┐
│  智能   │
└───┬────┘
    │ <span class="hot">load path</span>
┌───▼────┐
│ harness│
│ 约束/环 │
└────────┘</pre>
          <div>
            <h1>先装具，再给力</h1>
            <p class="lede">模型提供智能；harness 提供约束、记忆、工具与反馈。交互课程把 S01–S13 蒸馏成可测验的 15 课——资料库留给卡点时再深挖。</p>
            <div class="hero-actions">
              <button type="button" class="btn primary" data-go="course">继续课程（${done}/${req.length}）</button>
              <button type="button" class="btn" data-go="experiments">跑 E01 实验</button>
              <button type="button" class="btn" data-go="library">打开资料库</button>
            </div>
          </div>
        </div>
      </section>
      <div class="how-strip">
        <div class="how-step">
          <div class="step-label">路径 01</div>
          <strong>上课 + 测验</strong>
          <p>按顺序解锁，约 2–3 小时。答对即记完成。</p>
        </div>
        <div class="how-step">
          <div class="step-label">路径 02</div>
          <strong>跑 E01 对照</strong>
          <p>同一任务：有 / 无最小 harness，看失败归因。</p>
        </div>
        <div class="how-step">
          <div class="step-label">路径 03</div>
          <strong>卡点再查原文</strong>
          <p>资料库按 S0x 打开摘要，不必通读。</p>
        </div>
      </div>
      <div class="grid-3">
        ${(CUR ? CUR.modules : [])
          .slice(0, 3)
          .map(
            (m) => `<article class="card clickable" data-go="course">
            <span class="mod-bar" style="background:${m.color}"></span>
            <h3>${m.name}</h3>
            <p>${m.goal}</p>
          </article>`
          )
          .join("")}
      </div>
      <p class="section-label">仓库说明（节选）</p>
      <section class="md">${window.HE_MD.renderMarkdown(
        summarizeHome(C.pages.home)
      )}</section>
    `;
    stage.querySelectorAll("[data-go]").forEach((el) =>
      el.addEventListener("click", () => {
        if (el.dataset.go === "course") {
          state.lessonIndex = firstIncompleteIndex();
        }
        go(el.dataset.go);
      })
    );
  }

  function viewPath() {
    setCrumb("资料精读");
    const list = orderedSources();
    if (!list.length) {
      stage.innerHTML = "<p class='empty'>没有资料</p>";
      return;
    }
    if (state.pathIndex >= list.length) state.pathIndex = list.length - 1;
    if (state.pathIndex < 0) state.pathIndex = 0;
    const cur = list[state.pathIndex];

    const items = list
      .map((s, i) => {
        const done = isDone(s.id);
        return `<button type="button" class="path-item ${
          i === state.pathIndex ? "is-active" : ""
        } ${done ? "is-done" : ""}" data-idx="${i}">
          <span class="idx">${String(i + 1).padStart(2, "0")}</span>
          <span>${window.HE_MD.escapeHtml(s.short)} · ${window.HE_MD.escapeHtml(
          shortTitle(s.title)
        )}</span>
          <span class="check" title="已读标记"></span>
        </button>`;
      })
      .join("");

    stage.innerHTML = `
      <p class="lede" style="margin-bottom:14px">原文摘要精读。主学习请走「交互课程」；这里按卡点查阅。</p>
      <div class="path-layout">
        <div class="path-list">${items}</div>
        <div>
          <div class="reader-actions">
            <button type="button" class="btn" id="prev" ${
              state.pathIndex === 0 ? "disabled" : ""
            }>← 上一篇</button>
            <button type="button" class="btn" id="next" ${
              state.pathIndex === list.length - 1 ? "disabled" : ""
            }>下一篇 →</button>
            <button type="button" class="btn primary" id="toggle-done">
              ${isDone(cur.id) ? "取消已读" : "标为已读"}
            </button>
          </div>
          <article class="reader">
            <div class="reader-meta">
              <span class="chip">${cur.short}</span>
              <span class="chip ${cur.layer.toLowerCase()}">${cur.layer}</span>
            </div>
            <div class="md">${window.HE_MD.renderMarkdown(cur.markdown)}</div>
          </article>
        </div>
      </div>
    `;

    stage.querySelectorAll(".path-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.pathIndex = Number(btn.dataset.idx);
        render();
      });
    });
    document.getElementById("prev")?.addEventListener("click", () => {
      state.pathIndex = Math.max(0, state.pathIndex - 1);
      render();
    });
    document.getElementById("next")?.addEventListener("click", () => {
      state.pathIndex = Math.min(list.length - 1, state.pathIndex + 1);
      render();
    });
    document.getElementById("toggle-done")?.addEventListener("click", () => {
      setDone(cur.id, !isDone(cur.id));
      render();
    });
  }

  function viewMap() {
    setCrumb("概念地图");
    const layers = C.meta.layers
      .map((L) => {
        const pills = L.sources
          .map((short) => {
            const s = C.sources.find((x) => x.short === short);
            if (!s) return `<span class="pill">${short}</span>`;
            return `<button type="button" class="pill" data-sid="${s.id}">${short}</button>`;
          })
          .join("");
        return `
        <section class="map-layer" style="border-color:${L.color}55">
          <h2><span class="layer-dot" style="background:${L.color}"></span>${L.name}</h2>
          <p class="desc">${L.desc}</p>
          <div class="pill-row">${pills}</div>
        </section>`;
      })
      .join("");

    stage.innerHTML = `
      <div class="map-board">${layers}</div>
      <article class="reader" style="margin-top:18px">
        <div class="md">${window.HE_MD.renderMarkdown(C.pages.map || "")}</div>
      </article>
    `;
    stage.querySelectorAll("[data-sid]").forEach((btn) =>
      btn.addEventListener("click", () => go("path", { sourceId: btn.dataset.sid }))
    );
  }

  function viewLibrary() {
    setCrumb("资料库");
    const q = state.search.trim().toLowerCase();
    let list = C.sources.slice().sort((a, b) => a.short.localeCompare(b.short));
    if (state.libraryFilter !== "all") {
      list = list.filter((s) => s.layer === state.libraryFilter);
    }
    if (q) {
      list = list.filter(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.markdown.toLowerCase().includes(q) ||
          s.short.toLowerCase().includes(q)
      );
    }

    const filters = ["all", "L1", "L2", "L3"]
      .map(
        (f) =>
          `<button type="button" class="filter-chip ${
            state.libraryFilter === f ? "is-on" : ""
          }" data-f="${f}">${f === "all" ? "全部" : f}</button>`
      )
      .join("");

    const cards = list
      .map(
        (s) => `
      <article class="card lib-card clickable" data-sid="${s.id}">
        <div class="short">${s.short} · ${s.layer}${
          isDone(s.id) ? " · ✓" : ""
        }</div>
        <h3>${window.HE_MD.escapeHtml(s.title)}</h3>
        <p>${window.HE_MD.escapeHtml(firstSentence(s.markdown))}</p>
      </article>`
      )
      .join("");

    stage.innerHTML = `
      <div class="library-toolbar">${filters}</div>
      <div class="library-grid">${
        cards || "<p class='empty'>没有匹配的资料</p>"
      }</div>
    `;
    stage.querySelectorAll("[data-f]").forEach((btn) =>
      btn.addEventListener("click", () => {
        state.libraryFilter = btn.dataset.f;
        render();
      })
    );
    stage.querySelectorAll("[data-sid]").forEach((btn) =>
      btn.addEventListener("click", () => go("path", { sourceId: btn.dataset.sid }))
    );
  }

  function viewTerms() {
    setCrumb("术语");
    const q = state.search.trim().toLowerCase();
    let terms = C.meta.terms;
    if (q) {
      terms = terms.filter(
        (t) =>
          t.term.toLowerCase().includes(q) || t.def.toLowerCase().includes(q)
      );
    }
    stage.innerHTML = `
      <div class="terms-list">
        ${terms
          .map(
            (t) => `<div class="term-row"><strong>${window.HE_MD.escapeHtml(
              t.term
            )}</strong><span>${window.HE_MD.escapeHtml(t.def)}</span></div>`
          )
          .join("")}
      </div>
    `;
  }

  function viewExperiments() {
    setCrumb("实验");
    const blocks = C.experiments
      .map(
        (e) => `
      <section class="card" style="margin-bottom:14px">
        <h3>${e.id} · ${window.HE_MD.escapeHtml(e.title)}</h3>
        <p style="color:var(--muted);margin:8px 0">${window.HE_MD.escapeHtml(
          e.hypothesis
        )}</p>
        <span class="chip">${e.status}</span>
      </section>
      <article class="reader">
        <div class="md">${window.HE_MD.renderMarkdown(e.markdown || "")}</div>
      </article>`
      )
      .join("");
    stage.innerHTML =
      `<p class="lede" style="margin-bottom:14px">建议：交互课程过完 M1 后再跑 E01。</p>` +
      (blocks || "<p class='empty'>暂无实验</p>");
  }

  function viewProgress() {
    setCrumb("我的进度");
    const courseRows = lessons()
      .map(
        (l) => `
      <div class="progress-row">
        <input type="checkbox" disabled ${isLessonDone(l.id) ? "checked" : ""} />
        <label>${l.id} — ${window.HE_MD.escapeHtml(l.title)}${
          l.optional ? "（选修）" : ""
        }</label>
        <button type="button" class="btn" data-lid="${l.id}">打开</button>
      </div>`
      )
      .join("");

    stage.innerHTML = `
      <section class="hero" style="margin-bottom:14px">
        <div class="formula">STATE · localStorage</div>
        <h1 style="font-size:1.75rem;max-width:none">进度台账</h1>
        <p class="lede">课程测验与资料已读分开存储。答对测验即记完成。</p>
        <div class="hero-actions">
          <button type="button" class="btn" id="reset-course">清空课程进度</button>
          <button type="button" class="btn" id="reset-progress">清空资料已读</button>
        </div>
      </section>
      <p class="section-label">课程</p>
      <div class="progress-panel">${courseRows}</div>
    `;

    stage.querySelectorAll("[data-lid]").forEach((btn) =>
      btn.addEventListener("click", () => {
        go("course", { lessonId: btn.dataset.lid });
      })
    );
    document.getElementById("reset-course")?.addEventListener("click", () => {
      if (confirm("清空课程测验进度？")) {
        state.course = {};
        saveCourse();
        render();
      }
    });
    document.getElementById("reset-progress")?.addEventListener("click", () => {
      if (confirm("清空资料已读标记？")) {
        state.progress = {};
        saveProgress();
        render();
      }
    });
  }

  function render() {
    updateProgressUI();
    const views = {
      course: viewCourse,
      home: viewHome,
      path: viewPath,
      map: viewMap,
      library: viewLibrary,
      terms: viewTerms,
      experiments: viewExperiments,
      progress: viewProgress,
    };
    (views[state.view] || viewCourse)();
  }

  /* wiring */
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.view === "course") {
        state.lessonIndex = firstIncompleteIndex();
      }
      go(btn.dataset.view);
    });
  });

  document.getElementById("menu-btn")?.addEventListener("click", () => {
    rail.classList.toggle("is-open");
  });

  themeToggle?.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });
  applyTheme(state.theme);

  let searchTimer;
  searchInput?.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = searchInput.value;
      if (state.view === "course" || state.view === "home") go("library");
      else render();
    }, 180);
  });

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea")) return;
    const map = {
      "1": "course",
      "2": "home",
      "3": "path",
      "4": "map",
      "5": "library",
      "6": "experiments",
      "7": "progress",
    };
    if (map[e.key]) {
      e.preventDefault();
      go(map[e.key]);
      return;
    }
    if (e.key === "t" || e.key === "T") {
      e.preventDefault();
      applyTheme(state.theme === "dark" ? "light" : "dark");
      return;
    }
    if (state.view === "course") {
      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        const next = state.lessonIndex + 1;
        if (next < lessons().length && lessonUnlocked(next)) {
          state.lessonIndex = next;
          state.quizAnswered = false;
          render();
        }
      }
      if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        state.lessonIndex = Math.max(0, state.lessonIndex - 1);
        state.quizAnswered = false;
        render();
      }
    }
    if (state.view === "path") {
      if (e.key === "j" || e.key === "J") {
        e.preventDefault();
        state.pathIndex = Math.min(
          orderedSources().length - 1,
          state.pathIndex + 1
        );
        render();
      }
      if (e.key === "k" || e.key === "K") {
        e.preventDefault();
        state.pathIndex = Math.max(0, state.pathIndex - 1);
        render();
      }
    }
  });

  updateProgressUI();
  render();
})();
