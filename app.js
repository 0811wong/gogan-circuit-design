/* ==========================================================================
   GOGAN 的電路設計 — Main Interactive Application
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    theme: 'gogan_circuit_theme_v1',
    notes: 'gogan_circuit_notes_v1',
    customTopics: 'gogan_circuit_custom_topics_v1',
    lastView: 'gogan_circuit_last_view_v1'
  };

  // ---- Application State ----
  const state = {
    activeView: 'rc', // 'overview' or topic id
    searchQuery: '',
    activeCategory: '全部',
    opaType: 'inv',
    bmsMode: 'normal',
    buckTopo: 'sync',
    buckState: 'on',
    ldoPass: 'pmos',
    notesMap: loadJSON(STORAGE_KEYS.notes, {}),
    customTopics: loadJSON(STORAGE_KEYS.customTopics, [])
  };

  // ---- Utilities ----
  function loadJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      showToast('儲存失敗：瀏覽器儲存空間不足或受限');
    }
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function getAllTopics() {
    const builtIn = (window.GOGAN_TOPICS && window.GOGAN_TOPICS.builtIn) || [];
    const extra = ((window.GOGAN_TOPICS && window.GOGAN_TOPICS.extra) || []).map((t, idx) => ({
      ...t,
      num: t.num || String(builtIn.length + idx + 1).padStart(2, '0'),
      interactive: false,
      source: 'repo'
    }));
    const custom = state.customTopics.map((t, idx) => ({
      ...t,
      num: String(builtIn.length + extra.length + idx + 1).padStart(2, '0'),
      interactive: false,
      source: 'custom'
    }));
    return [
      ...builtIn.map(t => ({ ...t, source: 'builtIn' })),
      ...extra,
      ...custom
    ];
  }

  function getFilteredTopics() {
    const q = state.searchQuery.trim().toLowerCase();
    return getAllTopics().filter(t => {
      if (state.activeCategory !== '全部' && t.category !== state.activeCategory) {
        return false;
      }
      if (!q) return true;
      const personalNote = (state.notesMap[t.id]?.text || '').toLowerCase();
      const haystack = [
        t.title,
        t.shortTitle,
        t.category,
        t.summary,
        t.keywords,
        (t.tags || []).join(' '),
        (t.formulas || []).join(' '),
        (t.notes || []).join(' '),
        (t.pitfalls || []).join(' '),
        personalNote
      ].join(' ').toLowerCase();
      return haystack.includes(q);
    });
  }

  function getCategories() {
    const cats = new Set(['全部']);
    getAllTopics().forEach(t => {
      if (t.category) cats.add(t.category);
    });
    return Array.from(cats);
  }

  // ---- Theme Management ----
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
    const desktopBtn = document.getElementById('btn-theme-toggle');
    const mobileBtn = document.getElementById('btn-theme-mobile');
    if (desktopBtn) desktopBtn.textContent = theme === 'dark' ? '切換淺色' : '切換深色';
    if (mobileBtn) mobileBtn.textContent = theme === 'dark' ? '淺色' : '深色';
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    applyTheme(current === 'dark' ? 'light' : 'dark');
  }

  // ---- Mobile Sidebar Drawer ----
  function openMobileMenu() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-backdrop').classList.add('open');
  }

  function closeMobileMenu() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.remove('open');
  }

  // ---- Sidebar Rendering ----
  function renderCategories() {
    const container = document.getElementById('category-pills');
    if (!container) return;
    const cats = getCategories();
    if (!cats.includes(state.activeCategory)) {
      state.activeCategory = '全部';
    }
    container.innerHTML = cats.map(cat => `
      <button type="button" class="cat-pill ${cat === state.activeCategory ? 'active' : ''}" data-cat="${esc(cat)}">
        ${esc(cat)}
      </button>
    `).join('');

    container.querySelectorAll('.cat-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeCategory = btn.getAttribute('data-cat');
        renderCategories();
        renderSidebarNav();
        if (state.activeView === 'overview') {
          renderMainStage();
        }
      });
    });
  }

  function renderSidebarNav() {
    const nav = document.getElementById('sidebar-nav');
    if (!nav) return;
    const topics = getFilteredTopics();

    let html = `
      <button type="button" class="nav-item ${state.activeView === 'overview' ? 'active' : ''}" data-view="overview">
        <span class="nav-num">IDX</span>
        <span class="nav-meta">
          <span class="nav-title">知識庫總覽</span>
          <span class="nav-sub">全部章節與個人筆記索引</span>
        </span>
      </button>
      <div class="nav-section-label">電路章節 (${topics.length})</div>
    `;

    if (topics.length === 0) {
      html += `<div style="padding: 12px 10px; font-size: 0.8rem; color: var(--ink-muted);">找不到符合條件的電路章節。</div>`;
    } else {
      topics.forEach(t => {
        const hasNote = Boolean(state.notesMap[t.id]?.text?.trim());
        html += `
          <button type="button" class="nav-item ${state.activeView === t.id ? 'active' : ''}" data-view="${esc(t.id)}">
            <span class="nav-num">${esc(t.num)}</span>
            <span class="nav-meta">
              <span class="nav-title">
                <span>${esc(t.shortTitle || t.title)}</span>
                ${hasNote ? '<span class="note-dot" title="已記錄個人筆記"></span>' : ''}
              </span>
              <span class="nav-sub">${esc(t.category)}${t.source === 'custom' ? ' · 自訂' : ''}</span>
            </span>
          </button>
        `;
      });
    }

    nav.innerHTML = html;
    nav.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => {
        const viewId = btn.getAttribute('data-view');
        navigateTo(viewId);
        closeMobileMenu();
      });
    });
  }

  function navigateTo(viewId) {
    state.activeView = viewId;
    localStorage.setItem(STORAGE_KEYS.lastView, viewId);
    if (window.location.hash !== '#' + viewId) {
      history.replaceState(null, '', '#' + viewId);
    }
    renderSidebarNav();
    renderMainStage();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  // ---- Main Stage Router ----
  function renderMainStage() {
    const stage = document.getElementById('stage-inner');
    if (!stage) return;

    if (state.activeView === 'overview') {
      stage.innerHTML = renderOverviewView();
      bindOverviewEvents();
      return;
    }

    const all = getAllTopics();
    const topic = all.find(t => t.id === state.activeView);
    if (!topic) {
      state.activeView = 'overview';
      renderSidebarNav();
      stage.innerHTML = renderOverviewView();
      bindOverviewEvents();
      return;
    }

    let bodyHtml = '';
    if (topic.id === 'rc') bodyHtml = renderChapterRC();
    else if (topic.id === 'opa') bodyHtml = renderChapterOPA();
    else if (topic.id === 'thevenin') bodyHtml = renderChapterThevenin();
    else if (topic.id === 'mosfet') bodyHtml = renderChapterMosfet();
    else if (topic.id === 'buck') bodyHtml = renderChapterBuck();
    else if (topic.id === 'ldo') bodyHtml = renderChapterLDO();
    else if (topic.id === 'buck-design') bodyHtml = renderChapterBuckDesign();
    else bodyHtml = renderCustomTopicBody(topic);

    const idx = all.findIndex(t => t.id === topic.id);
    const prevTopic = idx > 0 ? all[idx - 1] : null;
    const nextTopic = idx < all.length - 1 ? all[idx + 1] : null;

    stage.innerHTML = `
      <header class="chapter-header">
        <div>
          <div class="chapter-kicker">
            <span>CH ${esc(topic.num)}</span>
            <span class="chapter-category">${esc(topic.category)}</span>
            ${topic.source === 'custom' ? '<span class="chapter-category">自訂學習筆記</span>' : ''}
          </div>
          <h1 class="chapter-title">${esc(topic.title)}</h1>
          <p class="chapter-desc">${esc(topic.summary || '')}</p>
        </div>
        <div class="chapter-actions">
          ${topic.source === 'custom' ? `
            <button type="button" class="icon-btn" id="btn-edit-custom" data-id="${esc(topic.id)}">編輯此主題</button>
            <button type="button" class="btn-danger" id="btn-delete-custom" data-id="${esc(topic.id)}">刪除</button>
          ` : ''}
          <button type="button" class="icon-btn" id="btn-jump-notes">跳至個人筆記</button>
        </div>
      </header>

      ${bodyHtml}
      ${renderPersonalNotesSection(topic.id)}
      ${renderChapterPager(prevTopic, nextTopic)}
    `;

    // Initialize interactive widgets for the active chapter
    if (topic.id === 'rc') initChapterRC();
    else if (topic.id === 'opa') initChapterOPA();
    else if (topic.id === 'thevenin') initChapterThevenin();
    else if (topic.id === 'mosfet') initChapterMosfet();
    else if (topic.id === 'buck') initChapterBuck();
    else if (topic.id === 'ldo') initChapterLDO();
    else if (topic.id === 'buck-design') initChapterBuckDesign();

    bindCommonChapterEvents(topic);
  }

  // ---- Overview Catalog ----
  function renderOverviewView() {
    const all = getAllTopics();
    const filtered = getFilteredTopics();
    const noteCount = Object.values(state.notesMap).filter(n => n && n.text && n.text.trim()).length;

    return `
      <section class="overview-hero">
        <div class="chapter-kicker">
          <span>GOGAN CIRCUIT DESIGN</span>
          <span class="chapter-category">個人電子電路知識庫</span>
        </div>
        <h1 class="chapter-title">GOGAN 的電路設計與實驗室</h1>
        <p class="chapter-desc">集中整理類比濾波、運算放大器、電路等效分析、功率半導體與電源轉換等實務電路知識。每個核心章節皆附標準畫法、完整推導與互動模擬器，並可隨時擴充你未來學到的新電路。</p>
        <div class="overview-stats">
          <div class="stat-item">
            <span class="stat-val">${all.length}</span>
            <span class="stat-lbl">收錄電路主題</span>
          </div>
          <div class="stat-item">
            <span class="stat-val">${all.filter(t => t.interactive).length}</span>
            <span class="stat-lbl">互動模擬實驗室</span>
          </div>
          <div class="stat-item">
            <span class="stat-val">${state.customTopics.length}</span>
            <span class="stat-lbl">自訂新增章節</span>
          </div>
          <div class="stat-item">
            <span class="stat-val">${noteCount}</span>
            <span class="stat-lbl">已撰寫個人筆記</span>
          </div>
        </div>
      </section>

      <div class="topic-grid">
        ${filtered.map(t => `
          <button type="button" class="topic-card" data-open-topic="${esc(t.id)}">
            <div class="topic-card-top">
              <span class="nav-num">${esc(t.num)}</span>
              <span class="chapter-category">${esc(t.category)}</span>
            </div>
            <h2 class="topic-card-title">${esc(t.title)}</h2>
            <p class="topic-card-desc">${esc(t.summary || '點擊檢視詳細電路推導與筆記。')}</p>
            <div class="tag-row">
              ${(t.tags || []).slice(0, 4).map(tag => `<span class="tag-chip">${esc(tag)}</span>`).join('')}
            </div>
          </button>
        `).join('')}
      </div>
    `;
  }

  function bindOverviewEvents() {
    document.querySelectorAll('[data-open-topic]').forEach(card => {
      card.addEventListener('click', () => {
        navigateTo(card.getAttribute('data-open-topic'));
      });
    });
  }

  // ---- Personal Notes & Pager ----
  function renderPersonalNotesSection(topicId) {
    const saved = state.notesMap[topicId];
    const text = saved ? saved.text : '';
    const updated = saved && saved.updatedAt ? `上次儲存：${saved.updatedAt}` : '尚未撰寫筆記';
    return `
      <section id="personal-notes-section" class="notes-panel">
        <div class="card-head">
          <h2 class="card-title">GOGAN 的本章學習筆記</h2>
          <span id="notes-status" class="notes-status">${esc(updated)}</span>
        </div>
        <textarea id="chapter-note-input" class="field-textarea" placeholder="在這裡記錄你的實驗量測數據、料號（例如特定 MOSFET / OPA 規格）、面試考題補充或 Debug 心得（自動儲存在本機）...">${esc(text)}</textarea>
      </section>
    `;
  }

  function renderChapterPager(prevTopic, nextTopic) {
    return `
      <nav class="chapter-pager" aria-label="章節導覽">
        ${prevTopic ? `
          <button type="button" class="pager-btn prev" data-goto="${esc(prevTopic.id)}">
            <span class="pager-dir">← 上一章 CH ${esc(prevTopic.num)}</span>
            <span class="pager-title">${esc(prevTopic.shortTitle || prevTopic.title)}</span>
          </button>
        ` : '<span></span>'}
        ${nextTopic ? `
          <button type="button" class="pager-btn next" data-goto="${esc(nextTopic.id)}">
            <span class="pager-dir">下一章 CH ${esc(nextTopic.num)} →</span>
            <span class="pager-title">${esc(nextTopic.shortTitle || nextTopic.title)}</span>
          </button>
        ` : ''}
      </nav>
    `;
  }

  function bindCommonChapterEvents(topic) {
    const jumpBtn = document.getElementById('btn-jump-notes');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', () => {
        const sec = document.getElementById('personal-notes-section');
        if (sec) sec.scrollIntoView({ behavior: 'smooth' });
        const ta = document.getElementById('chapter-note-input');
        if (ta) ta.focus({ preventScroll: true });
      });
    }

    const noteInput = document.getElementById('chapter-note-input');
    const noteStatus = document.getElementById('notes-status');
    if (noteInput) {
      let timer;
      noteInput.addEventListener('input', () => {
        if (noteStatus) {
          noteStatus.textContent = '儲存中...';
          noteStatus.classList.remove('notes-saved');
        }
        clearTimeout(timer);
        timer = setTimeout(() => {
          const now = new Date().toLocaleString('zh-TW', { hour12: false });
          state.notesMap[topic.id] = { text: noteInput.value, updatedAt: now };
          saveJSON(STORAGE_KEYS.notes, state.notesMap);
          if (noteStatus) {
            noteStatus.textContent = `已自動儲存 · ${now}`;
            noteStatus.classList.add('notes-saved');
          }
          renderSidebarNav();
        }, 350);
      });
    }

    document.querySelectorAll('[data-goto]').forEach(btn => {
      btn.addEventListener('click', () => navigateTo(btn.getAttribute('data-goto')));
    });

    const editBtn = document.getElementById('btn-edit-custom');
    if (editBtn) {
      editBtn.addEventListener('click', () => openTopicModal(topic));
    }

    const delBtn = document.getElementById('btn-delete-custom');
    if (delBtn) {
      delBtn.addEventListener('click', () => {
        if (!window.confirm(`確定要刪除自訂主題「${topic.title}」嗎？`)) return;
        state.customTopics = state.customTopics.filter(t => t.id !== topic.id);
        saveJSON(STORAGE_KEYS.customTopics, state.customTopics);
        renderCategories();
        navigateTo('overview');
        showToast('已刪除自訂電路主題');
      });
    }
  }

  // ---- Custom / Extra Topic Renderer ----
  function renderCustomTopicBody(topic) {
    const formulas = (topic.formulas || []).filter(Boolean);
    const notes = (topic.notes || []).filter(Boolean);
    const pitfalls = (topic.pitfalls || []).filter(Boolean);

    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">核心公式與關係式</h2>
            <span class="card-hint">${esc(topic.updatedAt || '')}</span>
          </div>
          ${formulas.length ? `
            <div class="formula-box">
              ${formulas.map(f => `<div>${esc(f)}</div>`).join('')}
            </div>
          ` : `<p class="prose-sm" style="color:var(--ink-muted)">尚未填寫公式，可點擊右上角「編輯此主題」補充。</p>`}
          ${(topic.tags && topic.tags.length) ? `
            <div class="tag-row" style="margin-top:14px;">
              ${topic.tags.map(tag => `<span class="tag-chip">#${esc(tag)}</span>`).join('')}
            </div>
          ` : ''}
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">必防陷阱 / Debug 備忘</h2>
          </div>
          ${pitfalls.length ? `
            <div class="callout callout-warn prose-sm">
              <ul>${pitfalls.map(p => `<li>${esc(p)}</li>`).join('')}</ul>
            </div>
          ` : `<p class="prose-sm" style="color:var(--ink-muted)">尚未記錄陷阱項目。</p>`}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">原理推導與學習整理</h2>
        </div>
        ${notes.length ? `
          <div class="prose-sm">
            <ul>${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>
          </div>
        ` : `<p class="prose-sm" style="color:var(--ink-muted)">尚未填寫原理筆記。</p>`}
      </div>
    `;
  }

  // ========================================================================
  // CH 01: RC FILTER & INTERACTIVE BODE PLOT
  // ========================================================================
  function renderChapterRC() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">標準畫法：低通（LPF）vs 高通（HPF）</h2>
            <span class="card-hint">口訣：電容通高阻低</span>
          </div>
          <div class="svg-wrap">
            <svg viewBox="0 0 460 190" style="min-width: 360px;">
              <!-- LPF -->
              <text x="110" y="18" text-anchor="middle" class="lbl-accent">一階低通濾波器 (LPF)</text>
              <text x="15" y="65" class="lbl">V<tspan dy="3" font-size="10">in</tspan></text>
              <circle cx="38" cy="62" r="3.5" class="comp-fill"/>
              <line x1="42" y1="62" x2="72" y2="62" class="wire"/>
              <rect x="72" y="52" width="52" height="20" rx="2" class="comp-fill"/>
              <text x="98" y="45" text-anchor="middle" class="lbl">R</text>
              <line x1="124" y1="62" x2="188" y2="62" class="wire"/>
              <circle cx="156" cy="62" r="3" class="node-dot"/>
              <circle cx="192" cy="62" r="3.5" class="comp-fill"/>
              <text x="200" y="66" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
              <line x1="156" y1="62" x2="156" y2="96" class="wire"/>
              <line x1="140" y1="96" x2="172" y2="96" class="wire"/>
              <line x1="140" y1="106" x2="172" y2="106" class="wire"/>
              <text x="178" y="106" class="lbl">C</text>
              <line x1="156" y1="106" x2="156" y2="136" class="wire"/>
              <line x1="144" y1="136" x2="168" y2="136" class="wire"/>
              <line x1="148" y1="142" x2="164" y2="142" class="wire"/>
              <line x1="152" y1="148" x2="160" y2="148" class="wire"/>
              <text x="110" y="174" text-anchor="middle" class="lbl-sub">高頻被 C 旁路到地 → 保留低頻</text>

              <line x1="234" y1="12" x2="234" y2="178" stroke="var(--border-subtle)" stroke-width="1" stroke-dasharray="4 4"/>

              <!-- HPF -->
              <text x="348" y="18" text-anchor="middle" class="lbl-warn">一階高通濾波器 (HPF)</text>
              <text x="248" y="65" class="lbl">V<tspan dy="3" font-size="10">in</tspan></text>
              <circle cx="272" cy="62" r="3.5" class="comp-fill"/>
              <line x1="276" y1="62" x2="316" y2="62" class="wire"/>
              <line x1="316" y1="46" x2="316" y2="78" class="wire"/>
              <line x1="326" y1="46" x2="326" y2="78" class="wire"/>
              <text x="321" y="40" text-anchor="middle" class="lbl">C</text>
              <line x1="326" y1="62" x2="416" y2="62" class="wire"/>
              <circle cx="380" cy="62" r="3" class="node-dot"/>
              <circle cx="420" cy="62" r="3.5" class="comp-fill"/>
              <text x="428" y="66" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
              <line x1="380" y1="62" x2="380" y2="82" class="wire"/>
              <rect x="370" y="82" width="20" height="44" rx="2" class="comp-fill"/>
              <text x="398" y="109" class="lbl">R</text>
              <line x1="380" y1="126" x2="380" y2="136" class="wire"/>
              <line x1="368" y1="136" x2="392" y2="136" class="wire"/>
              <line x1="372" y1="142" x2="388" y2="142" class="wire"/>
              <line x1="376" y1="148" x2="384" y2="148" class="wire"/>
              <text x="348" y="174" text-anchor="middle" class="lbl-sub">直流被 C 阻隔 → 保留高頻（AC 耦合）</text>
            </svg>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">低通波德圖（Bode Plot）與即時工作點</h2>
            <span class="card-hint">-3 dB = 0.707 倍振幅</span>
          </div>
          <div class="svg-wrap">
            <svg id="rc-bode-svg" viewBox="0 0 430 190" style="min-width: 340px;"></svg>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">推導步驟（複數分壓 4 行完整版）</h2>
          </div>
          <div class="prose-sm">
            <p><strong>Step 1 寫複數分壓：</strong>電容阻抗 <code>Z<sub>C</sub> = 1 / (jωC)</code>，轉移函數為：</p>
            <div class="formula-box" style="margin-bottom: 10px;">
              H(jω) = <span class="frac"><span class="num">V<sub>out</sub></span><span class="den">V<sub>in</sub></span></span> = <span class="frac"><span class="num">1 / (jωC)</span><span class="den">R + 1 / (jωC)</span></span> = <span class="frac"><span class="num">1</span><span class="den">1 + jωRC</span></span>
            </div>
            <p><strong>Step 2 取振幅比：</strong><code>|H(f)| = 1 / √(1 + (2πfRC)²)</code></p>
            <p><strong>Step 3 令截止點振幅降為 1/√2（功率減半 = -3 dB）：</strong></p>
            <div class="formula-box" style="margin-bottom: 10px;">
              2π f<sub>c</sub> R C = 1 &nbsp;⇒&nbsp; <strong>f<sub>c</sub> = <span class="frac"><span class="num">1</span><span class="den">2π R C</span></span></strong> &nbsp;&nbsp;(心算：1 / 2π ≈ <strong>0.159</strong>)
            </div>
            <p style="color: var(--ink-secondary);"><strong>相位角：</strong><code>φ = −tan⁻¹(f / f<sub>c</sub>)</code>，在 <code>f = f<sub>c</sub></code> 處相移 <strong>−45°</strong>，遠高於 <code>f<sub>c</sub></code> 趨近 −90°。</p>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">RC 濾波互動驗算器</h2>
            <div class="seg-group">
              <button type="button" class="seg-btn" data-rc-preset="10,10,60">論文 60Hz</button>
              <button type="button" class="seg-btn" data-rc-preset="1,0.1,1000">1k + 0.1µF</button>
              <button type="button" class="seg-btn" data-rc-preset="10,0.1,1000">10k + 0.1µF</button>
            </div>
          </div>
          <div class="field-grid">
            <label class="field">
              <span class="field-label">電阻 R (kΩ)</span>
              <input id="rc-r" class="field-input mono" type="number" step="any" value="10" />
            </label>
            <label class="field">
              <span class="field-label">電容 C (µF)</span>
              <input id="rc-c" class="field-input mono" type="number" step="any" value="10" />
            </label>
            <label class="field">
              <span class="field-label">干擾頻率 f (Hz)</span>
              <input id="rc-f" class="field-input mono" type="number" step="any" value="60" />
            </label>
          </div>
          <div id="rc-out" class="readout-box"></div>
        </div>
      </div>
    `;
  }

  function initChapterRC() {
    const rEl = document.getElementById('rc-r');
    const cEl = document.getElementById('rc-c');
    const fEl = document.getElementById('rc-f');

    function calcRC() {
      const r_k = parseFloat(rEl.value) || 0;
      const c_u = parseFloat(cEl.value) || 0;
      const f = parseFloat(fEl.value) || 0;
      const out = document.getElementById('rc-out');
      if (r_k <= 0 || c_u <= 0) {
        out.innerHTML = '<span class="readout-err">請輸入大於 0 的 R 與 C</span>';
        drawBode(null, null, null);
        return;
      }
      const R = r_k * 1e3;
      const C = c_u * 1e-6;
      const tau_ms = R * C * 1e3;
      const fc = 1 / (2 * Math.PI * R * C);
      const ratio = 1 / Math.sqrt(1 + Math.pow(f / fc, 2));
      const db = 20 * Math.log10(ratio);
      const suppress = (1 - ratio) * 100;
      const phase = -Math.atan(f / fc) * 180 / Math.PI;
      const fcStr = fc >= 1000 ? `${(fc / 1000).toFixed(2)} kHz` : `${fc.toFixed(2)} Hz`;

      out.innerHTML = `
        <div>時間常數 τ = R·C = <strong>${tau_ms.toFixed(2)} ms</strong></div>
        <div>截止頻率 f<sub>c</sub> = 1/(2πRC) = <span class="readout-accent">${fcStr}</span></div>
        <div>在 f = ${f} Hz 處：剩餘振幅 <strong>${(ratio * 100).toFixed(2)}%</strong>（${db.toFixed(1)} dB），抑噪率 <span class="readout-ok">${suppress.toFixed(2)}%</span></div>
        <div>相位角 φ = <strong>${phase.toFixed(1)}°</strong></div>
      `;
      drawBode(f, fc, db);
    }

    function drawBode(f, fc, db) {
      const svg = document.getElementById('rc-bode-svg');
      if (!svg) return;
      // Log scale centered at fc: x = 200 is fc, 1 decade = 110px (from 0.1*fc at x=90 to 10*fc at x=310 to 30*fc at x=362)
      // Y scale: 0 dB = y 38, -20 dB = y 108 (3.5px per dB), -3 dB = y 48.5 -> let's use 3.2px per dB so -35dB fits cleanly
      const xFc = 195;
      const pxPerDec = 95;
      const y0 = 36;
      const pxPerDb = 3.1;

      const pts = [];
      for (let d = -1.4; d <= 2.1; d += 0.08) {
        const ratioF = Math.pow(10, d);
        const magDb = -10 * Math.log10(1 + ratioF * ratioF);
        const x = xFc + d * pxPerDec;
        const y = Math.min(156, y0 - magDb * pxPerDb);
        pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      }

      let markerHtml = '';
      if (f && fc && f > 0 && fc > 0) {
        const dec = Math.log10(f / fc);
        const clampedDec = Math.max(-1.4, Math.min(2.05, dec));
        const mx = xFc + clampedDec * pxPerDec;
        const my = Math.min(155, y0 - db * pxPerDb);
        // Place working point label cleanly under the curve, avoiding (-3 dB, -45°) above the knee
        const onSlope = clampedDec > -0.15;
        const anchor = onSlope ? 'end' : 'middle';
        const tx = onSlope ? Math.max(125, mx - 12) : Math.max(115, mx);
        const ty = onSlope ? Math.min(148, my + 16) : Math.min(148, my + 22);
        markerHtml = `
          <line x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${mx.toFixed(1)}" y2="156" stroke="var(--trace-on)" stroke-width="1.4" stroke-dasharray="3 3"/>
          <circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="5" fill="var(--trace-on)" stroke="var(--bg-surface)" stroke-width="2"/>
          <text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${anchor}" class="lbl-ok" font-size="11.5">工作點 ${db.toFixed(1)} dB</text>
        `;
      }

      const y3db = y0 + 3 * pxPerDb;
      const y20db = y0 + 20 * pxPerDb;

      svg.innerHTML = `
        <line x1="56" y1="18" x2="56" y2="156" class="wire"/>
        <line x1="56" y1="156" x2="408" y2="156" class="wire"/>
        <text x="50" y="${y0 + 3}" text-anchor="end" class="lbl-sub">0 dB</text>
        <text x="50" y="${y3db + 13}" text-anchor="end" class="lbl-accent" font-size="11">-3 dB</text>
        <text x="50" y="${y20db + 4}" text-anchor="end" class="lbl-sub">-20 dB</text>
        <text x="392" y="176" class="lbl-sub">log f</text>
        <text x="${xFc - pxPerDec}" y="176" text-anchor="middle" class="lbl-sub">0.1 f<tspan dy="3" font-size="9">c</tspan></text>
        <text x="${xFc}" y="176" text-anchor="middle" class="lbl-accent">f<tspan dy="3" font-size="9">c</tspan></text>
        <text x="${xFc + pxPerDec}" y="176" text-anchor="middle" class="lbl-sub">10 f<tspan dy="3" font-size="9">c</tspan></text>

        <line x1="56" y1="${y0}" x2="404" y2="${y0}" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
        <line x1="56" y1="${y20db}" x2="404" y2="${y20db}" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
        <line x1="${xFc}" y1="${y0}" x2="${xFc}" y2="156" class="wire-muted"/>

        <!-- Asymptote -->
        <polyline points="56,${y0} ${xFc},${y0} ${xFc + 1.9 * pxPerDec},${(y0 + 38 * pxPerDb).toFixed(1)}" stroke="var(--ink-muted)" stroke-width="1.3" stroke-dasharray="5 4" fill="none"/>

        <!-- Actual Curve -->
        <polyline points="${pts.join(' ')}" class="wire-accent"/>
        <circle cx="${xFc}" cy="${y3db.toFixed(1)}" r="4" fill="var(--trace-accent)"/>

        <text x="122" y="26" text-anchor="middle" class="lbl-ok">通帶 Passband</text>
        <text x="${xFc + 10}" y="${(y3db - 10).toFixed(1)}" class="lbl-accent" font-size="12">(-3 dB, -45°)</text>
        <text x="312" y="84" class="lbl-warn" font-size="12">-20 dB/dec</text>
        <text x="312" y="99" class="lbl-sub">頻率 ×10，振幅 ÷10</text>
        ${markerHtml}
      `;
    }

    [rEl, cEl, fEl].forEach(el => el.addEventListener('input', calcRC));
    document.querySelectorAll('[data-rc-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [r, c, f] = btn.getAttribute('data-rc-preset').split(',');
        rEl.value = r;
        cEl.value = c;
        fEl.value = f;
        calcRC();
      });
    });

    calcRC();
  }

  // ========================================================================
  // CH 02: OPA VIRTUAL SHORT / VIRTUAL OPEN + LIVE GAIN CALCULATOR
  // ========================================================================
  const OPA_DATA = {
    inv: {
      title: '反相放大器（Inverting Amplifier）',
      svg: `<svg viewBox="0 0 430 190" style="min-width:340px;">
        <text x="14" y="102" class="lbl">V<tspan dy="3" font-size="10">in</tspan></text>
        <circle cx="38" cy="98" r="3.5" class="comp-fill"/>
        <line x1="42" y1="98" x2="72" y2="98" class="wire"/>
        <rect x="72" y="88" width="48" height="20" rx="2" class="comp-fill"/>
        <text x="96" y="81" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">1</tspan></text>
        <line x1="120" y1="98" x2="195" y2="98" class="wire"/>
        <circle cx="152" cy="98" r="3.5" class="node-dot"/>
        <text x="152" y="122" text-anchor="middle" class="lbl-accent">V<tspan dy="3" font-size="10">-</tspan><tspan dy="-3"> ≈ 0V</tspan></text>
        <polyline points="152,98 152,42 208,42" class="wire"/>
        <rect x="208" y="32" width="52" height="20" rx="2" class="comp-fill"/>
        <text x="234" y="25" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">f</tspan></text>
        <polyline points="260,42 332,42 332,115" class="wire"/>
        <polygon points="195,78 195,152 292,115" class="comp-fill"/>
        <text x="205" y="103" class="lbl" font-size="16">−</text>
        <text x="205" y="138" class="lbl" font-size="16">+</text>
        <polyline points="195,132 162,132 162,158" class="wire"/>
        <line x1="150" y1="158" x2="174" y2="158" class="wire"/>
        <line x1="154" y1="164" x2="170" y2="164" class="wire"/>
        <line x1="158" y1="170" x2="166" y2="170" class="wire"/>
        <line x1="292" y1="115" x2="375" y2="115" class="wire"/>
        <circle cx="332" cy="115" r="3.5" class="node-dot"/>
        <circle cx="379" cy="115" r="3.5" class="comp-fill"/>
        <text x="388" y="119" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
        <text x="128" y="88" class="lbl-ok">i →</text>
        <text x="275" y="34" class="lbl-ok">i →</text>
      </svg>`,
      steps: `
        <p><strong>1. 虛短：</strong><code>+</code> 端接地 ⇒ <code>V<sub>-</sub> = V<sub>+</sub> = 0 V</code>（稱為<strong>虛地 Virtual Ground</strong>）。</p>
        <p><strong>2. 虛斷：</strong>流入 <code>-</code> 端電流為 0，流過 <code>R<sub>1</sub></code> 的電流全部流過 <code>R<sub>f</sub></code>：</p>
        <div class="formula-box" style="margin-bottom:10px;">
          <span class="frac"><span class="num">V<sub>in</sub> − 0</span><span class="den">R<sub>1</sub></span></span> = <span class="frac"><span class="num">0 − V<sub>out</sub></span><span class="den">R<sub>f</sub></span></span> &nbsp;⇒&nbsp; <span class="readout-accent">V<sub>out</sub> = − <span class="frac"><span class="num">R<sub>f</sub></span><span class="den">R<sub>1</sub></span></span> · V<sub>in</sub></span>
        </div>
        <p><strong>3. 關鍵特性：</strong>輸入阻抗 <code>R<sub>in</sub> = R<sub>1</sub></code>（有限，不如非反相高）；因反相端為虛地，共模電壓為 0，不受共模抑制比（CMRR）限制。</p>
      `
    },
    noninv: {
      title: '非反相放大器（Non-Inverting Amplifier）',
      svg: `<svg viewBox="0 0 430 190" style="min-width:340px;">
        <text x="72" y="84" class="lbl">V<tspan dy="3" font-size="10">in</tspan></text>
        <circle cx="96" cy="80" r="3.5" class="comp-fill"/>
        <line x1="100" y1="80" x2="185" y2="80" class="wire"/>
        <polygon points="185,60 185,134 282,97" class="comp-fill"/>
        <text x="195" y="85" class="lbl" font-size="16">+</text>
        <text x="195" y="120" class="lbl" font-size="16">−</text>
        <line x1="282" y1="97" x2="375" y2="97" class="wire"/>
        <circle cx="332" cy="97" r="3.5" class="node-dot"/>
        <circle cx="379" cy="97" r="3.5" class="comp-fill"/>
        <text x="388" y="101" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
        <polyline points="332,97 332,155 276,155" class="wire"/>
        <rect x="224" y="145" width="52" height="20" rx="2" class="comp-fill"/>
        <text x="250" y="181" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">f</tspan></text>
        <line x1="224" y1="155" x2="148" y2="155" class="wire"/>
        <circle cx="155" cy="155" r="3.5" class="node-dot"/>
        <polyline points="155,155 155,114 185,114" class="wire"/>
        <text x="148" y="110" text-anchor="end" class="lbl-accent">V<tspan dy="3" font-size="10">-</tspan><tspan dy="-3"> = V</tspan><tspan dy="3" font-size="10">in</tspan></text>
        <rect x="96" y="145" width="52" height="20" rx="2" class="comp-fill"/>
        <text x="122" y="181" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">1</tspan></text>
        <polyline points="96,155 62,155 62,168" class="wire"/>
        <line x1="50" y1="168" x2="74" y2="168" class="wire"/>
        <line x1="54" y1="174" x2="70" y2="174" class="wire"/>
        <line x1="58" y1="180" x2="66" y2="180" class="wire"/>
      </svg>`,
      steps: `
        <p><strong>1. 虛短：</strong><code>V<sub>-</sub> = V<sub>+</sub> = V<sub>in</sub></code>。</p>
        <p><strong>2. 虛斷：</strong><code>-</code> 端無電流，<code>R<sub>f</sub></code> 與 <code>R<sub>1</sub></code> 構成單純分壓電路：</p>
        <div class="formula-box" style="margin-bottom:10px;">
          V<sub>-</sub> = V<sub>out</sub> · <span class="frac"><span class="num">R<sub>1</sub></span><span class="den">R<sub>1</sub> + R<sub>f</sub></span></span> = V<sub>in</sub> &nbsp;⇒&nbsp; <span class="readout-accent">V<sub>out</sub> = (1 + <span class="frac"><span class="num">R<sub>f</sub></span><span class="den">R<sub>1</sub></span></span>) · V<sub>in</sub></span>
        </div>
        <p><strong>3. 關鍵特性：</strong>輸入直接進 <code>+</code> 端，輸入阻抗 <code>R<sub>in</sub> → ∞</code>（不拉垮前級感測器）；增益恆 <code>≥ 1</code> 且與輸入同相。</p>
      `
    },
    buf: {
      title: '電壓隨耦器（Voltage Follower / 論文 MCP6002）',
      svg: `<svg viewBox="0 0 430 190" style="min-width:340px;">
        <text x="58" y="84" class="lbl">V<tspan dy="3" font-size="10">in</tspan></text>
        <text x="54" y="102" class="lbl-sub">(高阻抗)</text>
        <circle cx="96" cy="80" r="3.5" class="comp-fill"/>
        <line x1="100" y1="80" x2="180" y2="80" class="wire"/>
        <polygon points="180,60 180,134 277,97" class="comp-fill"/>
        <text x="190" y="85" class="lbl" font-size="16">+</text>
        <text x="190" y="120" class="lbl" font-size="16">−</text>
        <text x="228" y="103" text-anchor="middle" class="lbl-accent" font-size="11">MCP6002</text>
        <line x1="277" y1="97" x2="365" y2="97" class="wire"/>
        <circle cx="320" cy="97" r="3.5" class="node-dot"/>
        <polyline points="320,97 320,152 150,152 150,114 180,114" class="wire-accent"/>
        <circle cx="369" cy="97" r="3.5" class="comp-fill"/>
        <text x="378" y="101" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
        <text x="374" y="118" class="lbl-ok">(低阻抗)</text>
      </svg>`,
      steps: `
        <p><strong>1. 本質：</strong>非反相放大器的特例（<code>R<sub>f</sub> = 0</code> 短路、<code>R<sub>1</sub> = ∞</code> 開路）。</p>
        <p><strong>2. 虛短直接得解：</strong><code>V<sub>out</sub> = V<sub>-</sub> = V<sub>+</sub> = V<sub>in</sub></code>，增益 <code>Gain = 1</code>。</p>
        <p><strong>3. 為什麼需要它（核心價值）：</strong>雖然增益為 1，但能把前端 MΩ 級感測器或 10 kΩ RC 濾波器的<strong>高輸出阻抗</strong>轉換成 <code>&lt; 1 Ω</code> 的<strong>極低輸出阻抗</strong>，避免後端 ADC 取樣電容抽取電流造成壓降（Charge Injection）。</p>
      `
    },
    diff: {
      title: '差動放大器（Differential Amplifier / BMS Shunt 電流採樣）',
      svg: `<svg viewBox="0 0 430 195" style="min-width:340px;">
        <text x="14" y="82" class="lbl">V<tspan dy="3" font-size="10">1</tspan></text>
        <circle cx="38" cy="78" r="3.5" class="comp-fill"/>
        <line x1="42" y1="78" x2="68" y2="78" class="wire"/>
        <rect x="68" y="68" width="44" height="20" rx="2" class="comp-fill"/>
        <text x="90" y="62" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">1</tspan></text>
        <line x1="112" y1="78" x2="190" y2="78" class="wire"/>
        <circle cx="148" cy="78" r="3.5" class="node-dot"/>
        <polyline points="148,78 148,28 205,28" class="wire"/>
        <rect x="205" y="18" width="48" height="20" rx="2" class="comp-fill"/>
        <text x="229" y="13" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">2</tspan></text>
        <polyline points="253,28 326,28 326,95" class="wire"/>
        <polygon points="190,58 190,132 287,95" class="comp-fill"/>
        <text x="200" y="83" class="lbl" font-size="16">−</text>
        <text x="200" y="118" class="lbl" font-size="16">+</text>
        <text x="14" y="116" class="lbl">V<tspan dy="3" font-size="10">2</tspan></text>
        <circle cx="38" cy="112" r="3.5" class="comp-fill"/>
        <line x1="42" y1="112" x2="68" y2="112" class="wire"/>
        <rect x="68" y="102" width="44" height="20" rx="2" class="comp-fill"/>
        <text x="90" y="138" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">3</tspan></text>
        <line x1="112" y1="112" x2="190" y2="112" class="wire"/>
        <circle cx="148" cy="112" r="3.5" class="node-dot"/>
        <line x1="148" y1="112" x2="148" y2="132" class="wire"/>
        <rect x="138" y="132" width="20" height="36" rx="2" class="comp-fill"/>
        <text x="166" y="155" class="lbl">R<tspan dy="3" font-size="10">4</tspan></text>
        <line x1="148" y1="168" x2="148" y2="178" class="wire"/>
        <line x1="138" y1="178" x2="158" y2="178" class="wire"/>
        <line x1="142" y1="184" x2="154" y2="184" class="wire"/>
        <line x1="287" y1="95" x2="368" y2="95" class="wire"/>
        <circle cx="326" cy="95" r="3.5" class="node-dot"/>
        <circle cx="372" cy="95" r="3.5" class="comp-fill"/>
        <text x="380" y="99" class="lbl">V<tspan dy="3" font-size="10">out</tspan></text>
      </svg>`,
      steps: `
        <p><strong>1. 求 <code>V<sub>+</sub></code>（分壓）：</strong><code>V<sub>+</sub> = V<sub>2</sub> · R<sub>4</sub> / (R<sub>3</sub> + R<sub>4</sub>)</code>，由虛短得 <code>V<sub>-</sub> = V<sub>+</sub></code>。</p>
        <p><strong>2. 對 <code>V<sub>-</sub></code> 列 KCL（虛斷）：</strong><code>(V<sub>1</sub> − V<sub>-</sub>)/R<sub>1</sub> = (V<sub>-</sub> − V<sub>out</sub>)/R<sub>2</sub></code>。</p>
        <p><strong>3. 設電阻對稱匹配 <code>R<sub>1</sub> = R<sub>3</sub></code> 且 <code>R<sub>2</sub> = R<sub>4</sub></code>（或 <code>R<sub>2</sub>/R<sub>1</sub> = R<sub>4</sub>/R<sub>3</sub></code>）：</strong></p>
        <div class="formula-box" style="margin-bottom:10px;">
          <span class="readout-accent">V<sub>out</sub> = <span class="frac"><span class="num">R<sub>2</sub></span><span class="den">R<sub>1</sub></span></span> · (V<sub>2</sub> − V<sub>1</sub>)</span>
        </div>
        <p><strong>4. BMS 實務重點：</strong><code>R<sub>1</sub>~R<sub>4</sub></code> 阻值精準度（常選 0.1%）直接決定 <strong>CMRR（共模抑制比）</strong>，用來把 Shunt 電阻兩端幾 mV 的壓差放大並抑制高壓共模電位。</p>
      `
    }
  };

  function renderChapterOPA() {
    return `
      <div class="grid-2">
        <div class="callout callout-info">
          <div style="font-weight:700; color:var(--trace-accent); margin-bottom:4px;">① 虛斷（Virtual Open）</div>
          理想 OPA 輸入阻抗 <code>R<sub>in</sub> → ∞</code>，兩輸入端幾乎不抽取電流：<strong><code>i<sub>+</sub> = i<sub>-</sub> = 0</code></strong>（無論有無負回授皆成立）。
        </div>
        <div class="callout callout-ok">
          <div style="font-weight:700; color:var(--trace-on); margin-bottom:4px;">② 虛短（Virtual Short）</div>
          只在<strong>負回授（輸出拉回 <code>-</code> 端）</strong>且未飽和時成立！開迴路增益 <code>A<sub>OL</sub> → ∞</code>，故 <strong><code>V<sub>+</sub> = V<sub>-</sub></code></strong>。
        </div>
      </div>

      <div style="margin-bottom: 16px;">
        <div class="seg-group" role="tablist" aria-label="OPA 電路拓撲">
          <button type="button" class="seg-btn ${state.opaType === 'inv' ? 'active' : ''}" data-opa="inv">反相放大器</button>
          <button type="button" class="seg-btn ${state.opaType === 'noninv' ? 'active' : ''}" data-opa="noninv">非反相放大器</button>
          <button type="button" class="seg-btn ${state.opaType === 'buf' ? 'active' : ''}" data-opa="buf">電壓隨耦器 (MCP6002)</button>
          <button type="button" class="seg-btn ${state.opaType === 'diff' ? 'active' : ''}" data-opa="diff">差動放大器 (BMS Shunt)</button>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 id="opa-title" class="card-title"></h2>
          </div>
          <div id="opa-svg" class="svg-wrap"></div>
        </div>
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">標準推導步驟</h2>
          </div>
          <div id="opa-steps" class="prose-sm"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">OPA 增益與輸出電壓即時驗算</h2>
          <span class="card-hint">切換上方拓撲自動對應參數</span>
        </div>
        <div id="opa-calc-fields" class="field-grid"></div>
        <div id="opa-calc-out" class="readout-box"></div>
      </div>
    `;
  }

  function initChapterOPA() {
    function renderOPAView(type) {
      state.opaType = type;
      document.querySelectorAll('[data-opa]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-opa') === type);
      });
      const d = OPA_DATA[type];
      document.getElementById('opa-title').textContent = d.title;
      document.getElementById('opa-svg').innerHTML = d.svg;
      document.getElementById('opa-steps').innerHTML = d.steps;
      renderOPACalc(type);
    }

    function renderOPACalc(type) {
      const fields = document.getElementById('opa-calc-fields');
      if (type === 'inv' || type === 'noninv') {
        fields.innerHTML = `
          <label class="field"><span class="field-label">R<sub>1</sub> (kΩ)</span><input id="opa-r1" class="field-input mono" type="number" step="any" value="10"/></label>
          <label class="field"><span class="field-label">R<sub>f</sub> (kΩ)</span><input id="opa-rf" class="field-input mono" type="number" step="any" value="47"/></label>
          <label class="field"><span class="field-label">V<sub>in</sub> (V)</span><input id="opa-vin" class="field-input mono" type="number" step="any" value="0.5"/></label>
        `;
      } else if (type === 'buf') {
        fields.innerHTML = `
          <label class="field"><span class="field-label">感測器開路電壓 V<sub>in</sub> (V)</span><input id="opa-vin" class="field-input mono" type="number" step="any" value="1.65"/></label>
          <label class="field"><span class="field-label">前級內阻 R<sub>src</sub> (kΩ)</span><input id="opa-rsrc" class="field-input mono" type="number" step="any" value="50"/></label>
          <label class="field"><span class="field-label">後端負載 R<sub>load</sub> (kΩ)</span><input id="opa-rload" class="field-input mono" type="number" step="any" value="10"/></label>
        `;
      } else {
        fields.innerHTML = `
          <label class="field"><span class="field-label">R<sub>1</sub> = R<sub>3</sub> (kΩ)</span><input id="opa-r1" class="field-input mono" type="number" step="any" value="1"/></label>
          <label class="field"><span class="field-label">R<sub>2</sub> = R<sub>4</sub> (kΩ)</span><input id="opa-r2" class="field-input mono" type="number" step="any" value="50"/></label>
          <label class="field"><span class="field-label">Shunt 壓差 V<sub>2</sub>−V<sub>1</sub> (mV)</span><input id="opa-vdiff" class="field-input mono" type="number" step="any" value="30"/></label>
        `;
      }

      fields.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => updateOPACalc(type)));
      updateOPACalc(type);
    }

    function updateOPACalc(type) {
      const out = document.getElementById('opa-calc-out');
      if (type === 'inv') {
        const r1 = parseFloat(document.getElementById('opa-r1').value) || 0;
        const rf = parseFloat(document.getElementById('opa-rf').value) || 0;
        const vin = parseFloat(document.getElementById('opa-vin').value) || 0;
        if (r1 <= 0) { out.innerHTML = '<span class="readout-err">R1 需大於 0</span>'; return; }
        const gain = -(rf / r1);
        const vout = gain * vin;
        const db = 20 * Math.log10(Math.abs(gain) || 1e-9);
        out.innerHTML = `
          <div>閉迴路增益 A<sub>v</sub> = −R<sub>f</sub> / R<sub>1</sub> = <span class="readout-accent">${gain.toFixed(2)} V/V</span>（${db.toFixed(1)} dB）</div>
          <div>輸出電壓 V<sub>out</sub> = <strong>${vout.toFixed(3)} V</strong>（反相，注意負電源軌或共模偏壓）</div>
        `;
      } else if (type === 'noninv') {
        const r1 = parseFloat(document.getElementById('opa-r1').value) || 0;
        const rf = parseFloat(document.getElementById('opa-rf').value) || 0;
        const vin = parseFloat(document.getElementById('opa-vin').value) || 0;
        if (r1 <= 0) { out.innerHTML = '<span class="readout-err">R1 需大於 0</span>'; return; }
        const gain = 1 + rf / r1;
        const vout = gain * vin;
        const db = 20 * Math.log10(gain);
        out.innerHTML = `
          <div>閉迴路增益 A<sub>v</sub> = 1 + R<sub>f</sub> / R<sub>1</sub> = <span class="readout-accent">${gain.toFixed(2)} V/V</span>（${db.toFixed(1)} dB）</div>
          <div>輸出電壓 V<sub>out</sub> = <strong>${vout.toFixed(3)} V</strong>（同相，高輸入阻抗）</div>
        `;
      } else if (type === 'buf') {
        const vin = parseFloat(document.getElementById('opa-vin').value) || 0;
        const rsrc = parseFloat(document.getElementById('opa-rsrc').value) || 0;
        const rload = parseFloat(document.getElementById('opa-rload').value) || 0;
        if (rload <= 0) { out.innerHTML = '<span class="readout-err">Rload 需大於 0</span>'; return; }
        const directV = vin * (rload / (rsrc + rload));
        const dropPct = vin ? ((vin - directV) / vin) * 100 : 0;
        out.innerHTML = `
          <div><span class="readout-err">不加隨耦器直接接負載：</span>V<sub>load</sub> = <strong>${directV.toFixed(3)} V</strong>（誤差達 ${dropPct.toFixed(1)}%）</div>
          <div><span class="readout-ok">加入 MCP6002 電壓隨耦器後：</span>V<sub>out</sub> ≈ <strong>${vin.toFixed(3)} V</strong>（幾乎零負載效應）</div>
        `;
      } else {
        const r1 = parseFloat(document.getElementById('opa-r1').value) || 0;
        const r2 = parseFloat(document.getElementById('opa-r2').value) || 0;
        const vdiffMv = parseFloat(document.getElementById('opa-vdiff').value) || 0;
        if (r1 <= 0) { out.innerHTML = '<span class="readout-err">R1 需大於 0</span>'; return; }
        const gain = r2 / r1;
        const vout = gain * (vdiffMv / 1000);
        out.innerHTML = `
          <div>差動增益 A<sub>d</sub> = R<sub>2</sub> / R<sub>1</sub> = <span class="readout-accent">${gain.toFixed(1)}×</span></div>
          <div>輸出電壓 V<sub>out</sub> = <strong>${vout.toFixed(3)} V</strong>（例：若使用 1 mΩ Shunt，30 mV 對應電流 30 A）</div>
        `;
      }
    }

    document.querySelectorAll('[data-opa]').forEach(btn => {
      btn.addEventListener('click', () => renderOPAView(btn.getAttribute('data-opa')));
    });

    renderOPAView(state.opaType);
  }

  // ========================================================================
  // CH 03: THEVENIN EQUIVALENT & LOADING EFFECT
  // ========================================================================
  function renderChapterThevenin() {
    return `
      <div class="card">
        <div class="card-head">
          <h2 class="card-title">戴維寧等效（Thevenin Equivalent）三步驟圖解</h2>
          <span class="card-hint">電源歸零口訣：電壓源「短路」、電流源「開路」</span>
        </div>
        <div class="svg-wrap">
          <svg viewBox="0 0 730 190" style="min-width: 580px;">
            <!-- Step 1 -->
            <text x="108" y="18" text-anchor="middle" class="lbl-accent">原電路（拆掉負載 R<tspan dy="3" font-size="10">L</tspan><tspan dy="-3">）</tspan></text>
            <circle cx="48" cy="100" r="18" class="comp-fill"/>
            <text x="48" y="96" text-anchor="middle" class="lbl">+</text>
            <text x="48" y="112" text-anchor="middle" class="lbl">-</text>
            <text x="22" y="104" text-anchor="end" class="lbl">V<tspan dy="3" font-size="10">S</tspan></text>
            <polyline points="48,82 48,48 74,48" class="wire"/>
            <rect x="74" y="38" width="44" height="20" rx="2" class="comp-fill"/>
            <text x="96" y="32" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">1</tspan></text>
            <line x1="118" y1="48" x2="178" y2="48" class="wire"/>
            <circle cx="146" cy="48" r="3" class="node-dot"/>
            <line x1="146" y1="48" x2="146" y2="74" class="wire"/>
            <rect x="136" y="74" width="20" height="46" rx="2" class="comp-fill"/>
            <text x="164" y="102" class="lbl">R<tspan dy="3" font-size="10">2</tspan></text>
            <polyline points="146,120 146,148 48,148 48,118" class="wire"/>
            <line x1="146" y1="148" x2="178" y2="148" class="wire"/>
            <circle cx="182" cy="48" r="3.5" class="comp-fill"/>
            <circle cx="182" cy="148" r="3.5" class="comp-fill"/>
            <text x="192" y="52" class="lbl-accent">A</text>
            <text x="192" y="152" class="lbl-accent">B</text>
            <text x="108" y="178" text-anchor="middle" class="lbl-sub">Step 1: V<tspan dy="2" font-size="10">th</tspan><tspan dy="-2"> = V</tspan><tspan dy="2" font-size="10">S</tspan><tspan dy="-2">·R</tspan><tspan dy="2" font-size="10">2</tspan><tspan dy="-2">/(R</tspan><tspan dy="2" font-size="10">1</tspan><tspan dy="-2">+R</tspan><tspan dy="2" font-size="10">2</tspan><tspan dy="-2">)</tspan></text>

            <!-- Arrow 1 -->
            <line x1="214" y1="98" x2="240" y2="98" class="wire-accent"/>
            <polygon points="240,93 250,98 240,103" fill="var(--trace-accent)"/>

            <!-- Step 2 -->
            <text x="366" y="18" text-anchor="middle" class="lbl-warn">求 R<tspan dy="3" font-size="10">th</tspan><tspan dy="-3">（V</tspan><tspan dy="3" font-size="10">S</tspan><tspan dy="-3"> 變短路！）</tspan></text>
            <line x1="298" y1="48" x2="298" y2="148" class="wire-off"/>
            <text x="290" y="102" text-anchor="end" class="lbl-warn" font-size="12">短路</text>
            <line x1="298" y1="48" x2="324" y2="48" class="wire"/>
            <rect x="324" y="38" width="44" height="20" rx="2" class="comp-fill"/>
            <text x="346" y="32" text-anchor="middle" class="lbl">R<tspan dy="3" font-size="10">1</tspan></text>
            <line x1="368" y1="48" x2="428" y2="48" class="wire"/>
            <circle cx="396" cy="48" r="3" class="node-dot"/>
            <line x1="396" y1="48" x2="396" y2="74" class="wire"/>
            <rect x="386" y="74" width="20" height="46" rx="2" class="comp-fill"/>
            <text x="414" y="102" class="lbl">R<tspan dy="3" font-size="10">2</tspan></text>
            <polyline points="396,120 396,148 298,148" class="wire"/>
            <line x1="396" y1="148" x2="428" y2="148" class="wire"/>
            <circle cx="432" cy="48" r="3.5" class="comp-fill"/>
            <circle cx="432" cy="148" r="3.5" class="comp-fill"/>
            <text x="440" y="102" class="lbl-warn" font-size="12">← 往內看</text>
            <text x="366" y="178" text-anchor="middle" class="lbl-sub">Step 2: R<tspan dy="2" font-size="10">th</tspan><tspan dy="-2"> = R</tspan><tspan dy="2" font-size="10">1</tspan><tspan dy="-2"> ∥ R</tspan><tspan dy="2" font-size="10">2</tspan><tspan dy="-2"> = (R</tspan><tspan dy="2" font-size="10">1</tspan><tspan dy="-2">R</tspan><tspan dy="2" font-size="10">2</tspan><tspan dy="-2">)/(R</tspan><tspan dy="2" font-size="10">1</tspan><tspan dy="-2">+R</tspan><tspan dy="2" font-size="10">2</tspan><tspan dy="-2">)</tspan></text>

            <!-- Arrow 2 -->
            <line x1="504" y1="98" x2="528" y2="98" class="wire-accent"/>
            <polygon points="528,93 538,98 528,103" fill="var(--trace-accent)"/>

            <!-- Step 3 -->
            <text x="635" y="18" text-anchor="middle" class="lbl-ok">戴維寧等效＋接回 R<tspan dy="3" font-size="10">L</tspan></text>
            <circle cx="582" cy="100" r="18" class="comp-fill"/>
            <text x="582" y="96" text-anchor="middle" class="lbl">+</text>
            <text x="582" y="112" text-anchor="middle" class="lbl">-</text>
            <text x="558" y="104" text-anchor="end" class="lbl-ok">V<tspan dy="3" font-size="10">th</tspan></text>
            <polyline points="582,82 582,48 608,48" class="wire"/>
            <rect x="608" y="38" width="46" height="20" rx="2" class="comp-fill"/>
            <text x="631" y="32" text-anchor="middle" class="lbl-ok">R<tspan dy="3" font-size="10">th</tspan></text>
            <line x1="654" y1="48" x2="688" y2="48" class="wire"/>
            <line x1="688" y1="48" x2="688" y2="74" class="wire-accent"/>
            <rect x="678" y="74" width="20" height="46" rx="2" class="comp-fill" style="stroke:var(--trace-accent)"/>
            <text x="704" y="102" class="lbl-accent">R<tspan dy="3" font-size="10">L</tspan></text>
            <polyline points="688,120 688,148 582,148 582,118" class="wire"/>
            <text x="635" y="178" text-anchor="middle" class="lbl-sub">Step 3: V<tspan dy="2" font-size="10">L</tspan><tspan dy="-2"> = V</tspan><tspan dy="2" font-size="10">th</tspan><tspan dy="-2">·R</tspan><tspan dy="2" font-size="10">L</tspan><tspan dy="-2">/(R</tspan><tspan dy="2" font-size="10">th</tspan><tspan dy="-2">+R</tspan><tspan dy="2" font-size="10">L</tspan><tspan dy="-2">)</tspan></text>
          </svg>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">戴維寧＆負載效應（Loading Effect）計算器</h2>
          </div>
          <div class="field-grid">
            <label class="field"><span class="field-label">V<sub>S</sub> (V)</span><input id="th-vs" class="field-input mono" type="number" step="any" value="3.3"/></label>
            <label class="field"><span class="field-label">R<sub>1</sub> (kΩ)</span><input id="th-r1" class="field-input mono" type="number" step="any" value="100"/></label>
            <label class="field"><span class="field-label">R<sub>2</sub> (kΩ)</span><input id="th-r2" class="field-input mono" type="number" step="any" value="100"/></label>
            <label class="field"><span class="field-label">負載 R<sub>L</sub> (kΩ)</span><input id="th-rl" class="field-input mono" type="number" step="any" value="50"/></label>
          </div>
          <div id="th-out" class="readout-box"></div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">延伸重點與實務陷阱</h2>
          </div>
          <div class="prose-sm">
            <ul>
              <li><strong>最大功率轉移定理：</strong>當負載電阻 <code>R<sub>L</sub> = R<sub>th</sub></code> 時，負載獲得最大功率 <code>P<sub>max</sub> = V<sub>th</sub>² / (4 R<sub>th</sub>)</code>。</li>
              <li><strong>負載效應（Loading Effect）：</strong>如果要「精準量測電壓」（如 ADC 讀分壓），必須讓 <code>R<sub>L</sub> ≫ R<sub>th</sub></code>（至少 10–100 倍），否則電壓會被拉垮！這也是使用 <strong><code>MCP6002</code> 電壓隨耦器</strong> 與 <strong>DMM6500 &gt;10 GΩ 模式</strong> 的根本原因。</li>
              <li><strong>分壓＋RC 濾波串聯陷阱：</strong>分壓電路等效成 <code>V<sub>th</sub></code> 串聯 <code>R<sub>th</sub> = R<sub>s</sub> ∥ R<sub>load</sub></code>，再串聯 <code>R<sub>1</sub>=10 kΩ</code> 與 <code>C<sub>5</sub>=10 µF</code>，實際決定截止頻率的總電阻是 <strong><code>R<sub>th</sub> + R<sub>1</sub></code></strong>！</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function initChapterThevenin() {
    const ids = ['th-vs', 'th-r1', 'th-r2', 'th-rl'];
    function calcTh() {
      const vs = parseFloat(document.getElementById('th-vs').value) || 0;
      const r1 = parseFloat(document.getElementById('th-r1').value) || 0;
      const r2 = parseFloat(document.getElementById('th-r2').value) || 0;
      const rl = parseFloat(document.getElementById('th-rl').value) || 0;
      const out = document.getElementById('th-out');
      if (r1 <= 0 || r2 <= 0 || rl <= 0) {
        out.innerHTML = '<span class="readout-err">電阻需大於 0</span>';
        return;
      }
      const vth = vs * r2 / (r1 + r2);
      const rth = (r1 * r2) / (r1 + r2);
      const vl = vth * rl / (rth + rl);
      const retainPct = vth ? (vl / vth) * 100 : 100;
      const errPct = 100 - retainPct;
      const pMaxUw = ((vth * vth) / (4 * rth * 1e3)) * 1e6;
      const barColor = errPct > 10 ? 'var(--trace-err)' : errPct > 3 ? 'var(--trace-off)' : 'var(--trace-on)';

      out.innerHTML = `
        <div>空載開路電壓 V<sub>th</sub> = <strong>${vth.toFixed(3)} V</strong></div>
        <div>戴維寧內阻 R<sub>th</sub> = R<sub>1</sub> ∥ R<sub>2</sub> = <strong>${rth.toFixed(2)} kΩ</strong>（最大可傳遞功率 P<sub>max</sub> = ${pMaxUw.toFixed(2)} µW）</div>
        <div>接上 R<sub>L</sub> 後實測 V<sub>L</sub> = <span class="readout-accent">${vl.toFixed(3)} V</span>（被拉低 <strong style="color:${barColor}">${errPct.toFixed(1)}%</strong>）</div>
        <div class="meter-track"><div class="meter-fill" style="width:${Math.max(0, Math.min(100, retainPct)).toFixed(1)}%; background:${barColor};"></div></div>
      `;
    }
    ids.forEach(id => document.getElementById(id).addEventListener('input', calcTh));
    calcTh();
  }

  // ========================================================================
  // CH 04: MOSFET LOSS & BMS BACK-TO-BACK SWITCH
  // ========================================================================
  function renderChapterMosfet() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">增強型 N-MOS vs P-MOS 符號（含寄生體二極體）</h2>
          </div>
          <div class="svg-wrap">
            <svg viewBox="0 0 460 190" style="min-width: 360px;">
              <!-- N-MOS -->
              <text x="112" y="18" text-anchor="middle" class="lbl-accent">N-MOS（常見功率開關）</text>
              <line x1="40" y1="95" x2="78" y2="95" class="wire"/>
              <line x1="78" y1="62" x2="78" y2="128" class="wire"/>
              <text x="26" y="100" class="lbl">G</text>
              <line x1="88" y1="62" x2="88" y2="78" class="wire"/>
              <line x1="88" y1="87" x2="88" y2="103" class="wire"/>
              <line x1="88" y1="112" x2="88" y2="128" class="wire"/>
              <polyline points="88,70 120,70 120,38" class="wire"/>
              <text x="115" y="33" class="lbl">D</text>
              <polyline points="88,120 120,120 120,152" class="wire"/>
              <line x1="88" y1="95" x2="120" y2="95" class="wire"/>
              <line x1="120" y1="95" x2="120" y2="120" class="wire"/>
              <polygon points="89,95 101,90 101,100" fill="var(--trace-accent)"/>
              <text x="115" y="168" class="lbl">S</text>
              <polyline points="120,120 156,120 156,104" class="wire-muted"/>
              <polygon points="148,104 164,104 156,88" fill="none" stroke="var(--trace-err)" stroke-width="2"/>
              <line x1="148" y1="88" x2="164" y2="88" stroke="var(--trace-err)" stroke-width="2"/>
              <polyline points="156,88 156,70 120,70" class="wire-muted"/>
              <text x="168" y="96" class="lbl-err">體二極體</text>
              <text x="168" y="112" class="lbl-sub">S → D</text>

              <line x1="232" y1="12" x2="232" y2="180" stroke="var(--border-subtle)" stroke-dasharray="4 4"/>

              <!-- P-MOS -->
              <text x="348" y="18" text-anchor="middle" class="lbl-warn">P-MOS（高邊簡易開關）</text>
              <line x1="274" y1="95" x2="312" y2="95" class="wire"/>
              <line x1="312" y1="62" x2="312" y2="128" class="wire"/>
              <text x="260" y="100" class="lbl">G</text>
              <line x1="322" y1="62" x2="322" y2="78" class="wire"/>
              <line x1="322" y1="87" x2="322" y2="103" class="wire"/>
              <line x1="322" y1="112" x2="322" y2="128" class="wire"/>
              <polyline points="322,70 354,70 354,38" class="wire"/>
              <text x="349" y="33" class="lbl">S</text>
              <polyline points="322,120 354,120 354,152" class="wire"/>
              <line x1="322" y1="95" x2="354" y2="95" class="wire"/>
              <line x1="354" y1="70" x2="354" y2="95" class="wire"/>
              <polygon points="342,95 330,90 330,100" fill="var(--trace-off)"/>
              <text x="349" y="168" class="lbl">D</text>
              <polyline points="354,120 390,120 390,104" class="wire-muted"/>
              <polygon points="382,104 398,104 390,88" fill="none" stroke="var(--trace-err)" stroke-width="2"/>
              <line x1="382" y1="88" x2="398" y2="88" stroke="var(--trace-err)" stroke-width="2"/>
              <polyline points="390,88 390,70 354,70" class="wire-muted"/>
              <text x="402" y="96" class="lbl-err">體二極體</text>
              <text x="402" y="112" class="lbl-sub">D → S</text>
            </svg>
          </div>
          <div class="callout callout-warn" style="margin-top: 10px;">
            <strong style="color:var(--trace-err);">⚠️ 關鍵觀念陷阱：</strong>MOSFET 當「<strong>功率開關</strong>」導通時，工作在 <strong>線性區（歐姆區 / Triode）</strong>（<code>V<sub>GS</sub> &gt; V<sub>th</sub></code> 且 <code>V<sub>DS</sub> &lt; V<sub>GS</sub> − V<sub>th</sub></code>），此時等效為極小電阻 <code>R<sub>DS(on)</sub></code>。千萬別誤寫成飽和區——飽和區用於類比放大器，壓降大、當開關會燒毀（與 BJT 剛好相反）。
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">BMS 背對背 MOSFET 雙向保護模擬</h2>
            <div class="seg-group">
              <button type="button" class="seg-btn ${state.bmsMode === 'normal' ? 'active' : ''}" data-bms="normal">正常充放</button>
              <button type="button" class="seg-btn ${state.bmsMode === 'ovp' ? 'active' : ''}" data-bms="ovp">OVP 禁充</button>
              <button type="button" class="seg-btn ${state.bmsMode === 'uvp' ? 'active' : ''}" data-bms="uvp">UVP 禁放</button>
            </div>
          </div>
          <div class="svg-wrap">
            <svg id="bms-svg" viewBox="0 0 496 164" style="min-width: 360px;"></svg>
          </div>
          <p id="bms-desc" class="prose-sm" style="color:var(--ink-secondary); margin-top: 10px;"></p>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">導通損耗 <code>P<sub>cond</sub> = I² · R<sub>DS(on)</sub></code> 與切換損耗 <code>P<sub>sw</sub></code> 計算器</h2>
          <span class="card-hint">P<sub>sw</sub> ≈ ½ · V<sub>DS</sub> · I<sub>D</sub> · (t<sub>on</sub> + t<sub>off</sub>) · f<sub>sw</sub></span>
        </div>
        <div class="field-grid">
          <label class="field"><span class="field-label">負載電流 I (A)</span><input id="mos-i" class="field-input mono" type="number" step="any" value="30"/></label>
          <label class="field"><span class="field-label">單顆 R<sub>DS(on)</sub> (mΩ)</span><input id="mos-r" class="field-input mono" type="number" step="any" value="5"/></label>
          <label class="field"><span class="field-label">並聯顆數 N</span><input id="mos-n" class="field-input mono" type="number" min="1" max="16" value="2"/></label>
          <label class="field"><span class="field-label">切換電壓 V<sub>DS</sub> (V)</span><input id="mos-vds" class="field-input mono" type="number" step="any" value="48"/></label>
          <label class="field"><span class="field-label">t<sub>on</sub>+t<sub>off</sub> (ns)</span><input id="mos-t" class="field-input mono" type="number" step="any" value="60"/></label>
          <label class="field"><span class="field-label">切換頻率 f<sub>sw</sub> (kHz)</span><input id="mos-fsw" class="field-input mono" type="number" step="any" value="100"/></label>
        </div>
        <div id="mos-out" class="readout-box"></div>
      </div>
    `;
  }

  function initChapterMosfet() {
    function setBmsMode(mode) {
      state.bmsMode = mode;
      document.querySelectorAll('[data-bms]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-bms') === mode);
      });
      const chgOn = mode !== 'ovp';
      const dsgOn = mode !== 'uvp';
      const chgColor = chgOn ? 'var(--trace-on)' : 'var(--trace-err)';
      const dsgColor = dsgOn ? 'var(--trace-on)' : 'var(--trace-err)';

      document.getElementById('bms-svg').innerHTML = `
        <rect x="8" y="38" width="66" height="44" rx="6" class="comp-fill"/>
        <text x="41" y="58" text-anchor="middle" class="lbl">電池組</text>
        <text x="41" y="74" text-anchor="middle" class="lbl-sub">Cell +</text>
        <line x1="74" y1="60" x2="116" y2="60" class="wire"/>

        <rect x="116" y="28" width="112" height="64" rx="8" fill="var(--bg-subtle)" stroke="${dsgColor}" stroke-width="2.5"/>
        <text x="172" y="48" text-anchor="middle" class="lbl" style="fill:${dsgColor}">DSG-MOS</text>
        <text x="172" y="65" text-anchor="middle" class="lbl-sub">${dsgOn ? 'ON (導通)' : 'OFF (關斷)'}</text>
        <text x="172" y="82" text-anchor="middle" class="lbl-sub" font-size="10.5">體二極體 ◄ (允充)</text>

        <line x1="228" y1="60" x2="268" y2="60" class="wire"/>

        <rect x="268" y="28" width="112" height="64" rx="8" fill="var(--bg-subtle)" stroke="${chgColor}" stroke-width="2.5"/>
        <text x="324" y="48" text-anchor="middle" class="lbl" style="fill:${chgColor}">CHG-MOS</text>
        <text x="324" y="65" text-anchor="middle" class="lbl-sub">${chgOn ? 'ON (導通)' : 'OFF (關斷)'}</text>
        <text x="324" y="82" text-anchor="middle" class="lbl-sub" font-size="10.5">體二極體 ► (允放)</text>

        <line x1="380" y1="60" x2="422" y2="60" class="wire"/>
        <rect x="422" y="38" width="66" height="44" rx="6" class="comp-fill"/>
        <text x="455" y="58" text-anchor="middle" class="lbl">輸出端</text>
        <text x="455" y="74" text-anchor="middle" class="lbl-sub">P+ / 負載</text>

        ${mode === 'normal' ? `
          <line x1="100" y1="122" x2="396" y2="122" class="wire-on"/>
          <polygon points="396,117 406,122 396,127" fill="var(--trace-on)"/>
          <polygon points="100,117 90,122 100,127" fill="var(--trace-on)"/>
          <text x="248" y="148" text-anchor="middle" class="lbl-ok">雙向導通（電流走低阻通道 R_DS(on)，不經過體二極體）</text>
        ` : mode === 'ovp' ? `
          <line x1="396" y1="116" x2="324" y2="116" class="wire-err"/>
          <text x="360" y="109" text-anchor="middle" class="lbl-err">充電 ✕ 被阻斷</text>
          <line x1="100" y1="140" x2="396" y2="140" class="wire-on"/>
          <polygon points="396,135 406,140 396,145" fill="var(--trace-on)"/>
          <text x="248" y="158" text-anchor="middle" class="lbl-ok">放電仍可通過 DSG 通道 + CHG 體二極體（安全降壓）</text>
        ` : `
          <line x1="100" y1="116" x2="172" y2="116" class="wire-err"/>
          <text x="136" y="109" text-anchor="middle" class="lbl-err">放電 ✕ 被阻斷</text>
          <line x1="396" y1="140" x2="100" y2="140" class="wire-on"/>
          <polygon points="100,135 90,140 100,145" fill="var(--trace-on)"/>
          <text x="248" y="158" text-anchor="middle" class="lbl-ok">充電仍可通過 CHG 通道 + DSG 體二極體（喚醒回充）</text>
        `}
      `;

      const desc = {
        normal: '正常運作時，DSG-MOS 與 CHG-MOS 皆導通於線性區，充放電電流都走極低阻抗通道，發熱最小。',
        ovp: '觸發過充保護（OVP）時，關斷 CHG-MOS：充電電流（右→左）被反向的 CHG 體二極體徹底阻斷；但仍允許放電（左→右）讓電池恢復安全電壓。',
        uvp: '觸發過放／過流保護（UVP/OCP）時，關斷 DSG-MOS：放電電流（左→右）被反向的 DSG 體二極體徹底阻斷；接上充電器仍可充電（右→左）喚醒電池。'
      };
      document.getElementById('bms-desc').textContent = desc[mode];
    }

    function calcMos() {
      const I = parseFloat(document.getElementById('mos-i').value) || 0;
      const r_m = parseFloat(document.getElementById('mos-r').value) || 0;
      const N = Math.max(1, parseInt(document.getElementById('mos-n').value, 10) || 1);
      const vds = parseFloat(document.getElementById('mos-vds').value) || 0;
      const t_ns = parseFloat(document.getElementById('mos-t').value) || 0;
      const fsw_k = parseFloat(document.getElementById('mos-fsw').value) || 0;

      const req = r_m / N;
      const pCondTotal = I * I * (req / 1000);
      const pCondEach = pCondTotal / N;
      const pSwTotal = 0.5 * vds * I * (t_ns * 1e-9) * (fsw_k * 1e3);

      document.getElementById('mos-out').innerHTML = `
        <div>並聯等效 R<sub>eq</sub> = <strong>${req.toFixed(2)} mΩ</strong>（單顆分流 ${(I / N).toFixed(1)} A）</div>
        <div>靜態導通損耗 P<sub>cond</sub> = <span class="readout-accent">${pCondTotal.toFixed(2)} W</span>（單顆 <strong>${pCondEach.toFixed(2)} W</strong>）</div>
        <div>高頻切換損耗參考 P<sub>sw</sub> = <span class="readout-warn">${pSwTotal.toFixed(2)} W</span>（若用於 DC-DC 切換；純 BMS 靜態開關 f<sub>sw</sub> ≈ 0 時可忽略）</div>
      `;
    }

    document.querySelectorAll('[data-bms]').forEach(btn => {
      btn.addEventListener('click', () => setBmsMode(btn.getAttribute('data-bms')));
    });
    ['mos-i', 'mos-r', 'mos-n', 'mos-vds', 'mos-t', 'mos-fsw'].forEach(id => {
      document.getElementById(id).addEventListener('input', calcMos);
    });

    setBmsMode(state.bmsMode);
    calcMos();
  }

  // ========================================================================
  // CH 05: BUCK CONVERTER — TOPOLOGY, HOT LOOP, CONTROL & PROTECTION
  // ========================================================================
  function renderChapterBuck() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Buck 拓撲與電流路徑（含 PCB 高 di/dt 熱迴路）</h2>
          </div>
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; gap:8px; margin-bottom:10px;">
            <div class="seg-group" aria-label="整流拓撲">
              <button type="button" class="seg-btn ${state.buckTopo === 'async' ? 'active' : ''}" data-buck-topo="async">非同步 (二極體)</button>
              <button type="button" class="seg-btn ${state.buckTopo === 'sync' ? 'active' : ''}" data-buck-topo="sync">同步整流 (雙 MOS)</button>
            </div>
            <div class="seg-group" aria-label="開關階段">
              <button type="button" class="seg-btn ${state.buckState === 'on' ? 'active' : ''}" data-buck="on">Switch ON</button>
              <button type="button" class="seg-btn ${state.buckState === 'off' ? 'active' : ''}" data-buck="off">Switch OFF</button>
              <button type="button" class="seg-btn ${state.buckState === 'hotloop' ? 'active' : ''}" data-buck="hotloop">PCB 熱迴路 ΔI</button>
            </div>
          </div>
          <div class="svg-wrap">
            <svg id="buck-svg" viewBox="0 0 520 216" style="min-width: 370px;"></svg>
          </div>
          <p id="buck-state-desc" class="prose-sm" style="margin-top: 10px;"></p>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">關鍵波形模擬（CCM / DCM / Forced-CCM）</h2>
            <span id="buck-readout" class="card-hint" style="color:var(--trace-accent); font-weight:700;"></span>
          </div>
          <div class="field-grid">
            <label class="field"><span class="field-label">V<sub>in</sub> (V)</span><input id="buck-vin" class="field-input mono" type="number" step="1" min="1" value="48"/></label>
            <label class="field"><span class="field-label">電感 L (µH)</span><input id="buck-l" class="field-input mono" type="number" step="any" min="0.5" value="22"/></label>
            <label class="field"><span class="field-label">頻率 f<sub>sw</sub> (kHz)</span><input id="buck-fsw" class="field-input mono" type="number" step="10" min="10" value="200"/></label>
            <label class="field"><span class="field-label">負載 I<sub>out</sub> (A)</span><input id="buck-iout" class="field-input mono" type="number" step="0.2" min="0.1" value="2.0"/></label>
          </div>
          <div class="range-row">
            <span style="color:var(--ink-secondary); font-weight:600;">目標佔空比 D：</span>
            <input id="buck-d" class="range-slider" type="range" min="10" max="90" value="25" />
            <span id="buck-d-lbl" style="font-family:var(--font-mono); font-weight:700; min-width:38px; text-align:right;">25%</span>
          </div>
          <div class="svg-wrap">
            <svg id="buck-wave" viewBox="0 0 430 192" style="min-width: 340px;"></svg>
          </div>
          <div id="buck-ripple-out" class="readout-box" style="margin-top: 8px; padding: 10px 12px;"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">電感伏秒平衡推導（Volt-Second Balance）→ <code>V<sub>out</sub> = D · V<sub>in</sub></code></h2>
          <span class="card-hint">高降壓比時低側導通佔比 (1 − D) 極大</span>
        </div>
        <div class="grid-2" style="margin-bottom:0;">
          <div class="formula-box">
            <div>1. ON 期間 (D·T<sub>s</sub>)： V<sub>L,on</sub> = V<sub>in</sub> − V<sub>out</sub> &gt; 0 (電流線性上升)</div>
            <div>2. OFF 期間 ((1−D)·T<sub>s</sub>)：V<sub>L,off</sub> = −V<sub>out</sub> &lt; 0 (電流線性下降)</div>
            <div>3. 穩態下電感平均電壓 = 0（正負伏秒面積相等）：</div>
            <div class="readout-accent" style="margin-top:4px;">(V<sub>in</sub> − V<sub>out</sub>)·D·T<sub>s</sub> + (−V<sub>out</sub>)·(1 − D)·T<sub>s</sub> = 0</div>
            <div><strong>⇒ D·V<sub>in</sub> − V<sub>out</sub> = 0 &nbsp;⇒&nbsp; V<sub>out</sub> = D · V<sub>in</sub></strong></div>
          </div>
          <div class="prose-sm">
            <ul>
              <li><strong>同步整流 vs 非同步（高降壓比關鍵）：</strong>例如 <code>12 V → 1.5 V</code> 時低側導通時間佔 <strong>87.5%</strong>。若用蕭特基二極體（<code>V<sub>F</sub> ≈ 0.4–0.5 V</code>），相對於 1.5 V 輸出壓降損失極大；改用低 <code>R<sub>DS(on)</sub></code> N-MOS（如 50 mΩ @ 1 A 僅 50 mV）效率可衝至近 95%，但上下管間必須保留 <strong>Dead Time（死區時間）</strong> 防止直通短路（Shoot-Through）。</li>
              <li><strong>輕載動作差異：</strong>當負載低於 <code>I<sub>crit</sub> = ΔI<sub>L</sub>/2</code>，非同步因二極體單向性進入 <strong>DCM</strong>（電感歸零並伴隨 SW 振鈴）；同步 MOS 可允許反向電流維持 <strong>Forced-CCM</strong>（頻率固定、雜訊低，但輕載效率略降）。</li>
              <li><strong>電感 L 與輸出電容 C：</strong>L 太小 → <code>ΔI<sub>L</sub></code> 變大、易飽和；L 太大 → DCR 損耗高、暫態變慢。輸出紋波主要由 <code>C<sub>o</sub></code> 的 <strong>ESR</strong> 與容值決定。</li>
            </ul>
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">PWM vs PFM 調變與開關頻率 f<sub>sw</sub> 權衡</h2>
          </div>
          <div class="prose-sm" style="margin-bottom:12px;">
            <ul>
              <li><strong>PWM（脈寬調變）：</strong>頻率固定、調整 Duty。雜訊頻譜集中好濾波，但輕載仍固定切換導致切換損耗佔比變高、效率下滑。</li>
              <li><strong>PFM（脈頻調變）：</strong>固定導通時間、降低頻率以維持輕載高效率。缺點是雜訊頻率隨負載漂移難以濾除，若掉入 <code>&lt; 20 kHz</code> 可能產生可聽見的電感嘯叫（Acoustic Whine）。</li>
            </ul>
          </div>
          <div class="eng-table-wrap" style="margin-bottom:12px;">
            <table class="eng-table">
              <thead>
                <tr><th>考量面向</th><th>~數百 kHz</th><th>≥ 1 MHz</th></tr>
              </thead>
              <tbody>
                <tr><td>電感 / 電容尺寸</td><td>較大</td><td>較小（省 PCB 面積）</td></tr>
                <tr><td>轉換效率</td><td>較高（切換損耗小）</td><td>略降（切換損耗增）</td></tr>
                <tr><td>EMI 高頻雜訊</td><td>較小</td><td>較大</td></tr>
                <tr><td>輸出漣波 / 暫態</td><td>漣波較大、暫態較慢</td><td>漣波較小、暫態較快</td></tr>
              </tbody>
            </table>
          </div>
          <div class="callout callout-info">
            <strong>實務避頻提醒：</strong>車用電子必須避開 <strong>AM 廣播頻段（500 kHz – 1.8 MHz）</strong>，以免開關諧波劣化收音靈敏度與 S/N 比。每次變更 f<sub>sw</sub> 都需重新計算 L 與 C。
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">三大回饋控制方式比較</h2>
            <span class="card-hint">依暫態與補償複雜度選型</span>
          </div>
          <div class="eng-table-wrap" style="margin-bottom:12px;">
            <table class="eng-table">
              <thead>
                <tr>
                  <th>項目</th>
                  <th>電壓模式<br/><span style="font-weight:400;">Voltage Mode</span></th>
                  <th>電流模式<br/><span style="font-weight:400;">Current Mode</span></th>
                  <th>滯回／漣波控制<br/><span style="font-weight:400;">Hysteretic / COT</span></th>
                </tr>
              </thead>
              <tbody>
                <tr><td>回饋訊號</td><td>僅 V<sub>out</sub> vs 三角波</td><td>V<sub>out</sub> 外環＋I<sub>L</sub> 內環</td><td>比較器直接盯輸出漣波</td></tr>
                <tr><td>負載瞬態響應</td><td>較慢（△）</td><td>快（○）</td><td>極快（◎，適合 CPU/FPGA）</td></tr>
                <tr><td>開關頻率</td><td>恒定</td><td>恒定</td><td>隨負載波動（抖動大）</td></tr>
                <tr><td>相位補償設計</td><td>複雜（雙極點難補）</td><td>容易（主流方案）</td><td>不需誤差放大器補償</td></tr>
                <tr><td>陶瓷電容相容</td><td>依 IC 設計</td><td>支援佳</td><td>傳統需較大 ESR（新版已改善）</td></tr>
                <tr><td>多相並聯</td><td>容易</td><td>容易（天然均流）</td><td>困難</td></tr>
              </tbody>
            </table>
          </div>
          <div class="callout callout-ok">
            <strong>選型口訣：</strong>一般工業與嵌入式電源首選<strong>電流模式</strong>；高動態壓擺負載（SoC / FPGA 核心電源）優先考慮改良型 <strong>COT（恒定導通時間）漣波控制</strong>。
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">電源 IC 保護機制、上電時序與輸入瞬跌過衝陷阱</h2>
          <span class="card-hint">保護對象區分：IC 本身 vs 輸入 vs 負載</span>
        </div>
        <div class="grid-2" style="margin-bottom:0;">
          <div class="prose-sm">
            <p><strong>核心保護機制：</strong></p>
            <ul>
              <li><strong>TSD（熱關斷）：</strong>接面溫度達 T<sub>jmax</sub> 強制停止切換（分<strong>自動恢復</strong>與<strong>鎖存 Latch-off</strong>），目的是防止 IC 本身冒煙著火。</li>
              <li><strong>UVLO（欠壓鎖定）：</strong>V<sub>in</sub> 低於門檻時強制關閉，防止異常誤動作造成不穩定輸出。</li>
              <li><strong>OCP（過電流）與 SCP（短路保護）：</strong>OCP 逐週期縮短高側 ON 時間限制電流；若輸出電壓長期低於短路門檻，SCP 停止開關輸出歸零。</li>
              <li><strong>OVP（過電壓保護）：</strong>除了關斷高側開關，同步式還會<strong>打開低側開關</strong>將電感殘留能量洩放至 GND，避免 V<sub>out</sub> 持續抬升。</li>
              <li><strong>輸出預偏置保護（Pre-bias）：</strong>啟動前若輸出電容或上拉路徑有殘留電壓，在輸出高於目標前<strong>禁止低側同步 MOS 導通</strong>，避免反向吸入大電流燒毀 MOS。</li>
            </ul>
          </div>
          <div class="prose-sm" style="display:flex; flex-direction:column; gap:12px;">
            <div>
              <p><strong>上電時序與跟蹤（Sequencing &amp; Tracking）：</strong></p>
              <ul>
                <li><strong>Soft-Start（軟啟動）：</strong>線性拉升參考電壓限制對 C<sub>out</sub> 的突波充電電流，避免開機誤觸發 OCP。</li>
                <li><strong>Power Good（PG）：</strong>輸出進入穩壓窗後送出旗標，串接下一級 EN 實現依序上電。</li>
                <li><strong>三種跟蹤模式：</strong><strong>同步跟蹤</strong>（同斜率上升，適合 FPGA Core 先於 I/O 到位）、<strong>比率跟蹤</strong>（同時起降、不同斜率）、<strong>偏移跟蹤</strong>（維持固定壓差）。</li>
              </ul>
            </div>
            <div class="callout callout-warn">
              <strong style="color:var(--trace-err);">⚠️ 關鍵陷阱：輸入瞬跌恢復過衝（V<sub>UVLO</sub> &lt; V<sub>in</sub> &lt; V<sub>out,set</sub>）</strong><br/>
              當 V<sub>in</sub> 短暫跌破 V<sub>out</sub> 設定值但<strong>未低至 UVLO 門檻</strong>時，Error Amp 判定輸出不足會飽和輸出 High、將高側開關維持全開；此時若 V<sub>in</sub> 瞬間恢復，能量急遽灌入將導致 <strong>V<sub>out</sub> 危險暴衝（Overshoot）</strong>！設計時務必實測瞬跌波形或合理設定 UVLO 門檻。
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function initChapterBuck() {
    function renderBuckSchematic() {
      const topo = state.buckTopo;
      const st = state.buckState;
      const isSync = topo === 'sync';
      const isOn = st === 'on';
      const isOff = st === 'off';
      const isHot = st === 'hotloop';

      document.querySelectorAll('[data-buck-topo]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-buck-topo') === topo);
      });
      document.querySelectorAll('[data-buck]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-buck') === st);
      });

      const inCls = isHot ? 'wire-dim' : (isOn ? 'wire-on' : 'wire');
      const hotTopCls = isHot ? 'wire-hot' : (isOn ? 'wire-on' : 'wire');
      const hotLowCls = isHot ? 'wire-hot' : (isOff ? 'wire-off' : 'wire');
      const hotGndCls = isHot ? 'wire-hot' : (isOn ? 'wire-on' : (isOff ? 'wire-off' : 'wire'));
      const outCls = isHot ? 'wire-dim' : (isOn ? 'wire-on' : 'wire-off');
      const cbyCls = isHot ? 'wire-hot' : (isOn ? 'wire-on' : 'wire');

      const lowSideSvg = isSync ? `
        <rect x="226" y="96" width="52" height="44" rx="5" class="comp-fill" style="stroke:${isHot ? 'var(--trace-err)' : (isOff ? 'var(--trace-off)' : 'var(--ink-muted)')}"/>
        <text x="252" y="114" text-anchor="middle" class="lbl" font-size="11" style="fill:${isHot ? 'var(--trace-err)' : (isOff ? 'var(--trace-off)' : 'var(--ink-muted)')}">Q<tspan dy="2" font-size="9">2</tspan></text>
        <text x="252" y="131" text-anchor="middle" class="lbl-sub" font-size="10">${isOff ? 'ON' : (isHot ? 'ΔI' : 'OFF')}</text>
      ` : `
        <polygon points="239,128 265,128 252,104" fill="var(--bg-surface)" stroke="${isHot ? 'var(--trace-err)' : (isOff ? 'var(--trace-off)' : 'var(--ink-primary)')}" stroke-width="2.2"/>
        <line x1="239" y1="104" x2="265" y2="104" stroke="${isHot ? 'var(--trace-err)' : (isOff ? 'var(--trace-off)' : 'var(--ink-primary)')}" stroke-width="2.2"/>
        <text x="232" y="120" text-anchor="end" class="lbl" font-size="11.5" style="fill:${isHot ? 'var(--trace-err)' : (isOff ? 'var(--trace-off)' : 'var(--ink-muted)')}">D<tspan dy="2" font-size="9">1</tspan></text>
      `;

      const footerText = isHot
        ? '熱迴路：C_bypass → Q1 → Q2/D1 → GND（高 di/dt 面積最小化）'
        : isOn
          ? 'ON 路徑：C_bypass / C_in → Q1 → L → 負載 → GND（L 儲能）'
          : isSync
            ? 'OFF 續流：GND → Q2 → L → 負載 → GND（低壓降，需 Dead Time）'
            : 'OFF 續流：GND → 二極體 D1 → L → 負載 → GND（存在 V_F 損耗）';
      const footerCls = isHot ? 'lbl-err' : (isOn ? 'lbl-ok' : 'lbl-warn');

      document.getElementById('buck-svg').innerHTML = `
        <!-- Hot Loop Highlight Box -->
        ${isHot ? `<rect x="128" y="30" width="158" height="150" rx="10" fill="var(--trace-err-soft)" stroke="var(--trace-err)" stroke-width="1.5" stroke-dasharray="4 3"/>` : ''}

        <!-- Vin Source -->
        <circle cx="46" cy="108" r="18" class="comp-fill" style="opacity:${isHot ? 0.55 : 1};"/>
        <text x="46" y="104" text-anchor="middle" class="lbl" style="opacity:${isHot ? 0.55 : 1};">+</text>
        <text x="46" y="120" text-anchor="middle" class="lbl" style="opacity:${isHot ? 0.55 : 1};">-</text>
        <text x="22" y="112" text-anchor="end" class="lbl" style="opacity:${isHot ? 0.55 : 1};">V<tspan dy="2" font-size="10">in</tspan></text>
        <polyline points="46,90 46,48 144,48" class="${inCls}"/>
        <polyline points="46,126 46,168 144,168" class="${inCls}"/>

        <!-- Cin Bulk Cap -->
        <line x1="100" y1="48" x2="100" y2="98" class="${inCls}"/>
        <line x1="90" y1="98" x2="110" y2="98" class="${inCls}"/>
        <line x1="90" y1="108" x2="110" y2="108" class="${inCls}"/>
        <line x1="100" y1="108" x2="100" y2="168" class="${inCls}"/>
        <text x="86" y="107" text-anchor="end" class="lbl-sub" font-size="10">C<tspan dy="2" font-size="8">in</tspan></text>

        <!-- Cbypass HF Decoupling Cap -->
        <line x1="144" y1="48" x2="144" y2="98" class="${cbyCls}"/>
        <line x1="134" y1="98" x2="154" y2="98" class="${cbyCls}"/>
        <line x1="134" y1="108" x2="154" y2="108" class="${cbyCls}"/>
        <line x1="144" y1="108" x2="144" y2="168" class="${cbyCls}"/>
        <text x="158" y="107" text-anchor="start" class="${isHot ? 'lbl-err' : 'lbl-sub'}" font-size="10">C<tspan dy="2" font-size="7.5">bypass</tspan></text>

        <!-- Top rail Cbypass -> Q1 -->
        <line x1="144" y1="48" x2="178" y2="48" class="${hotTopCls}"/>
        <rect x="178" y="32" width="52" height="32" rx="5" class="comp-fill" style="stroke:${isHot ? 'var(--trace-err)' : (isOn ? 'var(--trace-on)' : 'var(--ink-muted)')}"/>
        <text x="204" y="47" text-anchor="middle" class="lbl" font-size="11" style="fill:${isHot ? 'var(--trace-err)' : (isOn ? 'var(--trace-on)' : 'var(--ink-muted)')}">Q<tspan dy="2" font-size="9">1</tspan></text>
        <text x="204" y="59" text-anchor="middle" class="lbl-sub" font-size="9.5">${isOn ? 'ON' : (isHot ? 'ΔI' : 'OFF')}</text>
        <line x1="230" y1="48" x2="252" y2="48" class="${hotTopCls}"/>

        <!-- SW Node -->
        <circle cx="252" cy="48" r="4" fill="var(--trace-accent)"/>
        <text x="252" y="25" text-anchor="middle" class="lbl-accent" font-size="11.5">SW</text>

        <!-- Low-side branch -->
        <line x1="252" y1="48" x2="252" y2="${isSync ? 96 : 104}" class="${hotLowCls}"/>
        ${lowSideSvg}
        <line x1="252" y1="${isSync ? 140 : 128}" x2="252" y2="168" class="${hotLowCls}"/>

        <!-- GND bottom rail in hot loop -->
        <line x1="144" y1="168" x2="252" y2="168" class="${hotGndCls}"/>

        <!-- Inductor L -->
        <line x1="252" y1="48" x2="294" y2="48" class="${outCls}"/>
        <path d="M 294 48 Q 303 28 312 48 Q 321 28 330 48 Q 339 28 348 48 Q 357 28 366 48" class="${outCls}"/>
        <text x="330" y="24" text-anchor="middle" class="lbl" style="opacity:${isHot ? 0.55 : 1};">電感 L</text>
        <text x="334" y="69" text-anchor="middle" class="${isHot ? 'lbl-sub' : (isOn ? 'lbl-ok' : 'lbl-warn')}" font-size="10.5">${isHot ? '高頻 ΔI 被 L 平滑' : (isOn ? '+ V_L = V_in − V_out −' : '− V_L = −V_out +')}</text>

        <!-- Output Cap & Load -->
        <line x1="366" y1="48" x2="466" y2="48" class="${outCls}"/>
        <circle cx="404" cy="48" r="3.5" class="node-dot" style="opacity:${isHot ? 0.55 : 1};"/>
        <text x="476" y="52" class="lbl" style="opacity:${isHot ? 0.55 : 1};">V<tspan dy="2" font-size="10">out</tspan></text>

        <line x1="404" y1="48" x2="404" y2="98" class="${isHot ? 'wire-dim' : 'wire'}"/>
        <line x1="391" y1="98" x2="417" y2="98" class="${isHot ? 'wire-dim' : 'wire'}"/>
        <line x1="391" y1="108" x2="417" y2="108" class="${isHot ? 'wire-dim' : 'wire'}"/>
        <text x="422" y="107" class="lbl" font-size="11.5" style="opacity:${isHot ? 0.55 : 1};">C<tspan dy="2" font-size="9">o</tspan></text>
        <line x1="404" y1="108" x2="404" y2="168" class="${isHot ? 'wire-dim' : 'wire'}"/>

        <line x1="462" y1="48" x2="462" y2="82" class="${outCls}"/>
        <rect x="452" y="82" width="20" height="48" rx="2" class="comp-fill" style="opacity:${isHot ? 0.55 : 1};"/>
        <text x="480" y="110" class="lbl" font-size="11.5" style="opacity:${isHot ? 0.55 : 1};">R<tspan dy="2" font-size="10">L</tspan></text>
        <line x1="462" y1="130" x2="462" y2="168" class="${outCls}"/>
        <line x1="252" y1="168" x2="462" y2="168" class="${outCls}"/>

        <text x="260" y="201" text-anchor="middle" class="${footerCls}" font-size="11">${footerText}</text>
      `;

      const descMap = {
        on: `<strong style="color:var(--trace-on);">ON 階段（D·T<sub>s</sub>）：</strong>高側 Q<sub>1</sub> 導通，瞬間急遽電流主要來自緊鄰的高頻去耦電容 <code>C<sub>bypass</sub></code>，其次才是大容量 <code>C<sub>in</sub></code>。電感跨壓 <code>V<sub>L</sub> = V<sub>in</sub> − V<sub>out</sub> &gt; 0</code>，電流線性上升儲能。`,
        off: isSync
          ? `<strong style="color:var(--trace-off);">OFF 續流（同步整流）：</strong>Q<sub>1</sub> 關斷、經過 <strong>Dead Time</strong> 後低側 Q<sub>2</sub> 導通，電流由 GND 經低阻抗 <code>R<sub>DS(on)</sub></code> 通道續流給 L 與負載，大幅降低二極體 V<sub>F</sub> 損耗。`
          : `<strong style="color:var(--trace-off);">OFF 續流（非同步二極體）：</strong>Q<sub>1</sub> 關斷，電感極性反轉拉低 SW 節點使二極體 D<sub>1</sub> 正偏導通續流。高降壓比時 <code>V<sub>F</sub>·I<sub>out</sub>·(1−D)</code> 損耗將非常顯著。`,
        hotloop: `<strong style="color:var(--trace-err);">PCB 佈局第一鐵律（高 di/dt 熱迴路）：</strong>比對 ON 與 OFF 電流差異，唯有 <code>C<sub>bypass</sub> → Q<sub>1</sub> → ${isSync ? 'Q<sub>2</sub>' : 'D<sub>1</sub>'} → GND</code> 這條迴路的電流會在每個切換瞬間從 0 跳變至峰值（含大量高次諧波）！Layout 必須讓 <code>C<sub>bypass</sub></code> 緊貼上下管腳位並縮短迴路面積以抑制振鈴與 EMI。`
      };
      document.getElementById('buck-state-desc').innerHTML = descMap[st];
    }

    function drawBuckWave() {
      const vin = Math.max(1, parseFloat(document.getElementById('buck-vin').value) || 48);
      const L_uH = Math.max(0.5, parseFloat(document.getElementById('buck-l').value) || 22);
      const fsw_kHz = Math.max(10, parseFloat(document.getElementById('buck-fsw').value) || 200);
      const iout = Math.max(0.05, parseFloat(document.getElementById('buck-iout').value) || 2.0);
      const dPct = parseFloat(document.getElementById('buck-d').value) || 25;
      const D = dPct / 100;
      const vout = vin * D;
      const isSync = state.buckTopo === 'sync';

      document.getElementById('buck-d-lbl').textContent = `${dPct}%`;
      document.getElementById('buck-readout').textContent = `V_out = ${D.toFixed(2)} × ${vin}V = ${vout.toFixed(1)} V`;

      const L = L_uH * 1e-6;
      const fsw = fsw_kHz * 1e3;
      const deltaIL = ((vin - vout) * D) / (L * fsw);
      const icrit = deltaIL / 2;
      const isLightLoad = iout < icrit;

      let modeBadge = '';
      let modeText = '';
      let iMin = iout - icrit;
      let iMax = iout + icrit;
      let dOnDraw = D;
      let dOffDraw = 1 - D;
      let isDcm = false;

      if (!isLightLoad) {
        modeBadge = '<span class="status-badge badge-ok">CCM 連續模式</span>';
        modeText = `i<sub>L</sub> 穀值 <strong>${iMin.toFixed(2)} A</strong> &gt; 0，電感電流全程連續`;
      } else if (isSync) {
        modeBadge = '<span class="status-badge badge-info">Forced-CCM 反向電流</span>';
        modeText = `輕載低於 I<sub>crit</sub>，同步 MOS 允許反向電流（穀值 <strong class="readout-err">${iMin.toFixed(2)} A</strong>），頻率穩定無振鈴但效率略降`;
      } else {
        isDcm = true;
        const dOnDcm = Math.sqrt((2 * iout * L * fsw * vout) / Math.max(0.01, (vin - vout) * vin));
        const dOffDcm = dOnDcm * (vin - vout) / Math.max(0.01, vout);
        if (dOnDcm + dOffDcm < 0.99) {
          dOnDraw = dOnDcm;
          dOffDraw = dOffDcm;
          iMax = ((vin - vout) * dOnDcm) / (L * fsw);
          iMin = 0;
        }
        modeBadge = '<span class="status-badge badge-warn">DCM 不連續模式</span>';
        modeText = `二極體阻擋反向電流，i<sub>L</sub> 歸零並出現死區（I<sub>peak</sub> = <strong>${iMax.toFixed(2)} A</strong>，SW 易振鈴）`;
      }

      document.getElementById('buck-ripple-out').innerHTML = `
        <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:6px; margin-bottom:4px;">
          <span>ΔI<sub>L</sub> = <span class="readout-ok">${deltaIL.toFixed(2)} A<sub>pp</sub></span> ｜ I<sub>crit</sub> = <strong>${icrit.toFixed(2)} A</strong></span>
          ${modeBadge}
        </div>
        <div style="font-size:0.76rem; color:var(--ink-secondary);">${modeText}</div>
      `;

      const x0 = 56, T = 174;
      const yZero = isLightLoad && isSync ? 154 : 168;
      const yPeak = 122;
      const yValley = isLightLoad && isSync ? 174 : (isDcm ? yZero : 148);
      const yAvg = isLightLoad && isSync ? (yPeak + yValley) / 2 : (isDcm ? 150 : (yPeak + yValley) / 2);
      const onW = T * dOnDraw;
      const offW = T * dOffDraw;

      let pwmPts = `${x0},46 `;
      let ilPts = `${x0},${yValley} `;
      let ringSvg = '';

      for (let k = 0; k < 2; k++) {
        const sx = x0 + k * T;
        if (isDcm) {
          const xEndOff = sx + onW + offW;
          const xNext = sx + T;
          pwmPts += `${sx},18 ${sx + onW},18 ${sx + onW},46 ${xEndOff},46 `;
          // Subtle parasitic ringing on Vsw during DCM dead time
          const midY = 39;
          const idleW = Math.max(0, xNext - xEndOff);
          if (idleW > 14) {
            const steps = 6;
            for (let s = 1; s <= steps; s++) {
              const rx = xEndOff + (idleW * s) / steps;
              const amp = 7 * Math.pow(0.7, s) * (s % 2 === 1 ? -1 : 1);
              pwmPts += `${rx.toFixed(1)},${(midY + amp).toFixed(1)} `;
            }
          } else {
            pwmPts += `${xNext},46 `;
          }
          ilPts += `${sx + onW},${yPeak} ${xEndOff},${yZero} ${xNext},${yZero} `;
          if (idleW > 18 && k === 0) {
            ringSvg = `<text x="${(xEndOff + idleW / 2).toFixed(1)}" y="${yZero - 5}" text-anchor="middle" class="lbl-warn" font-size="9.5">i<tspan dy="2" font-size="7.5">L</tspan><tspan dy="-2">=0</tspan></text>`;
          }
        } else {
          pwmPts += `${sx},18 ${sx + onW},18 ${sx + onW},46 ${sx + T},46 `;
          ilPts += `${sx + onW},${yPeak} ${sx + T},${yValley} `;
        }
      }

      document.getElementById('buck-wave').innerHTML = `
        <text x="10" y="34" class="lbl-accent">V<tspan dy="2" font-size="10">SW</tspan></text>
        <text x="10" y="76" class="lbl-warn">V<tspan dy="2" font-size="10">out</tspan></text>
        <text x="10" y="142" class="lbl-ok">i<tspan dy="2" font-size="10">L</tspan></text>

        <line x1="${x0}" y1="46" x2="412" y2="46" stroke="var(--border-subtle)"/>
        <polyline points="${pwmPts}" class="wire-accent"/>
        <text x="${(x0 + onW / 2).toFixed(1)}" y="13" text-anchor="middle" class="lbl-sub" font-size="10">t<tspan dy="2" font-size="8">on</tspan></text>
        <text x="${(x0 + onW + offW / 2).toFixed(1)}" y="13" text-anchor="middle" class="lbl-sub" font-size="10">t<tspan dy="2" font-size="8">off</tspan></text>

        <line x1="${x0}" y1="74" x2="412" y2="74" stroke="var(--trace-off)" stroke-width="2.5"/>
        <text x="410" y="68" text-anchor="end" class="lbl-warn" font-size="11.5">平均輸出 = ${vout.toFixed(1)} V</text>

        <line x1="${x0}" y1="${yZero}" x2="412" y2="${yZero}" stroke="${isLightLoad && isSync ? 'var(--trace-err)' : 'var(--border-strong)'}" stroke-width="${isLightLoad && isSync ? 1.5 : 1}"/>
        <text x="48" y="${yZero + 4}" text-anchor="end" class="lbl-sub" font-size="10">0 A</text>
        <line x1="${x0}" y1="${yAvg.toFixed(1)}" x2="412" y2="${yAvg.toFixed(1)}" class="wire-muted"/>
        <polyline points="${ilPts}" class="wire-on"/>
        ${ringSvg}
        <text x="410" y="109" text-anchor="end" class="lbl-sub" font-size="11">I<tspan dy="2" font-size="8.5">out</tspan> = ${iout.toFixed(2)} A (ΔI<tspan dy="2" font-size="8.5">L</tspan> = ${deltaIL.toFixed(2)} A)</text>
        ${isLightLoad && isSync ? `<text x="${x0 + 6}" y="187" class="lbl-err" font-size="10">← 負電流區域（能量由 C_o 倒灌）</text>` : ''}

        <line x1="${(x0 + onW).toFixed(1)}" y1="18" x2="${(x0 + onW).toFixed(1)}" y2="178" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
        <line x1="${x0 + T}" y1="18" x2="${x0 + T}" y2="178" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
      `;
    }

    document.querySelectorAll('[data-buck-topo]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.buckTopo = btn.getAttribute('data-buck-topo');
        renderBuckSchematic();
        drawBuckWave();
      });
    });
    document.querySelectorAll('[data-buck]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.buckState = btn.getAttribute('data-buck');
        renderBuckSchematic();
      });
    });
    ['buck-vin', 'buck-l', 'buck-fsw', 'buck-iout', 'buck-d'].forEach(id => {
      document.getElementById(id).addEventListener('input', drawBuckWave);
    });

    renderBuckSchematic();
    drawBuckWave();
  }

  // ========================================================================
  // CH 06: LDO LINEAR REGULATOR & BUCK + LDO HYBRID POWER TREE
  // ========================================================================
  function renderChapterLDO() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">LDO 內部回授架構：PMOS vs NMOS 調整管</h2>
            <div class="seg-group">
              <button type="button" class="seg-btn ${state.ldoPass === 'pmos' ? 'active' : ''}" data-ldo-pass="pmos">PMOS LDO</button>
              <button type="button" class="seg-btn ${state.ldoPass === 'nmos' ? 'active' : ''}" data-ldo-pass="nmos">NMOS LDO</button>
            </div>
          </div>
          <div class="svg-wrap">
            <svg id="ldo-svg" viewBox="0 0 490 220" style="min-width: 365px;"></svg>
          </div>
          <p id="ldo-pass-desc" class="prose-sm" style="margin-top: 10px;"></p>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">核心公式推導與 PSRR / ESR 穩定度關鍵</h2>
          </div>
          <div class="prose-sm" style="display:flex; flex-direction:column; gap:10px;">
            <div class="formula-box">
              <div><strong>1. 輸出設定：</strong>V<sub>out</sub> = V<sub>ref</sub> · (1 + <span class="frac"><span class="num">R<sub>1</sub></span><span class="den">R<sub>2</sub></span></span>) &nbsp;<span style="color:var(--ink-muted);">(取 I<sub>div</sub> ≫ I<sub>FB</sub>)</span></div>
              <div><strong>2. 壓差條件：</strong>V<sub>in(min)</sub> = V<sub>out</sub> + V<sub>do</sub> &nbsp;<span style="color:var(--ink-muted);">(進入壓差區時 PSRR 崩塌)</span></div>
              <div><strong>3. 功率與溫升：</strong>P<sub>D</sub> = (V<sub>in</sub> − V<sub>out</sub>)·I<sub>out</sub> + V<sub>in</sub>·I<sub>q</sub></div>
              <div><strong>4. 接面溫度與效率：</strong>T<sub>j</sub> = T<sub>a</sub> + P<sub>D</sub>·θ<sub>JA</sub> &nbsp;｜&nbsp; η ≈ <span class="frac"><span class="num">V<sub>out</sub></span><span class="den">V<sub>in</sub></span></span></div>
              <div><strong>5. 電源拒斥比：</strong>PSRR = 20·log<sub>10</sub>(<span class="frac"><span class="num">ΔV<sub>in</sub></span><span class="den">ΔV<sub>out</sub></span></span>) <span style="color:var(--ink-muted);">[dB]</span></div>
            </div>
            <ul>
              <li><strong>PSRR 高頻衰減陷阱：</strong>低頻（100 Hz–10 kHz）靠誤差放大器高增益可達 60–80 dB；高於 <code>100 kHz</code> 後因頻寬（GBW）下降及 MOS 寄生電容 <code>C<sub>gd</sub> / C<sub>ds</sub></code> 耦合直通，PSRR 會陡降！若要濾除 1–2 MHz Buck 漣波，須搭配高頻 PSRR LDO 或前置鐵氧體磁珠（Ferrite Bead）。</li>
              <li><strong>輸出電容 ESR 穩定度陷阱：</strong>傳統 PMOS LDO 需要一定範圍的電容 ESR（例如 0.1–2 Ω 鉭電容／電解電容）產生<strong>零點</strong>來抵消輸出極點；若誤換成超低 ESR（數 mΩ）的陶瓷電容 MLCC，相位裕度歸零會直接振盪！選料務必確認標示 <em>Ceramic Stable</em>。</li>
            </ul>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">線性穩壓器（LDO）vs 開關穩壓器（Buck）設計選型對決</h2>
        </div>
        <div class="eng-table-wrap">
          <table class="eng-table">
            <thead>
              <tr><th>比較維度</th><th>線性穩壓器（LDO）</th><th>開關穩壓器（Buck）</th></tr>
            </thead>
            <tbody>
              <tr><td>拓撲轉換能力</td><td><strong>僅能降壓</strong>（等價 100% 占空比，多餘壓差全變熱）</td><td>降壓、升壓、升降壓、反相皆可實現</td></tr>
              <tr><td>轉換效率 η</td><td><code>V<sub>out</sub> ÷ V<sub>in</sub></code>，壓差大時效率極低</td><td>典型可達 <strong>85%–95%</strong>，大幅減少發熱</td></tr>
              <tr><td>輸出功率與散熱</td><td>通常適合數 W 以下（受封裝 θ<sub>JA</sub> 與散熱片體積限制）</td><td>支援數 W 至數百 W 大功率輸出（大功率時整體 BOM 反而更便宜）</td></tr>
              <tr><td>輸出漣波與 EMI</td><td><strong>極低雜訊、無開關 EMI</strong>（ADC / RF / PLL 最愛）</td><td>存在開關漣波與高頻輻射，需評估 EMI 對策</td></tr>
              <tr><td>外圍元件與設計</td><td>元件極少（只需 C<sub>in</sub> / C<sub>out</sub> / 分壓電阻）、佈局簡單</td><td>需電感、二極體／MOS、去耦與相位補償，佈局要求嚴格</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">電源樹模擬器：單級 LDO vs 單級 Buck vs Buck + LDO 兩級供電</h2>
          <div class="seg-group">
            <button type="button" class="seg-btn" data-ldo-preset="12,3.3,0.5,3.8,90,30,55,50,40">12V→3.3V / 0.5A (ADC)</button>
            <button type="button" class="seg-btn" data-ldo-preset="24,5.0,0.8,5.6,88,40,50,45,45">24V→5V / 0.8A (工業)</button>
            <button type="button" class="seg-btn" data-ldo-preset="5,3.3,0.12,3.8,90,25,60,60,35">5V→3.3V / 0.12A (MCU)</button>
          </div>
        </div>

        <div class="svg-wrap" style="margin-bottom: 12px;">
          <svg id="powertree-svg" viewBox="0 0 740 96" style="min-width: 540px;"></svg>
        </div>

        <div class="field-grid">
          <label class="field"><span class="field-label">V<sub>in</sub> (V)</span><input id="ldo-vin" class="field-input mono" type="number" step="0.1" value="12"/></label>
          <label class="field"><span class="field-label">目標 V<sub>out</sub> (V)</span><input id="ldo-vout" class="field-input mono" type="number" step="0.1" value="3.3"/></label>
          <label class="field"><span class="field-label">負載 I<sub>out</sub> (A)</span><input id="ldo-iout" class="field-input mono" type="number" step="0.05" value="0.5"/></label>
          <label class="field"><span class="field-label">中繼 V<sub>mid</sub> (V)</span><input id="ldo-vmid" class="field-input mono" type="number" step="0.1" value="3.8"/></label>
          <label class="field"><span class="field-label">Buck 效率 (%)</span><input id="ldo-buck-eff" class="field-input mono" type="number" step="1" min="50" max="98" value="90"/></label>
          <label class="field"><span class="field-label">Buck 漣波 (mV<sub>pp</sub>)</span><input id="ldo-buck-rip" class="field-input mono" type="number" step="1" value="30"/></label>
          <label class="field"><span class="field-label">LDO PSRR (dB)</span><input id="ldo-psrr" class="field-input mono" type="number" step="1" value="55"/></label>
          <label class="field"><span class="field-label">封裝 θ<sub>JA</sub> (°C/W)</span><input id="ldo-thja" class="field-input mono" type="number" step="1" value="50"/></label>
          <label class="field"><span class="field-label">環溫 T<sub>a</sub> (°C)</span><input id="ldo-ta" class="field-input mono" type="number" step="1" value="40"/></label>
        </div>

        <div id="ldo-compare-out" class="arch-compare-grid"></div>

        <div class="readout-box" style="margin-top: 14px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px;">
            <strong style="font-family:var(--font-sans); font-size:0.8rem;">分壓電阻快算：</strong>
            <label style="display:inline-flex; align-items:center; gap:5px; font-size:0.78rem;">V<sub>ref</sub>
              <input id="ldo-vref" class="field-input mono" type="number" step="0.05" value="0.8" style="width:68px; padding:4px 7px;"/> V
            </label>
            <label style="display:inline-flex; align-items:center; gap:5px; font-size:0.78rem;">R<sub>2</sub>
              <input id="ldo-r2" class="field-input mono" type="number" step="1" value="10" style="width:68px; padding:4px 7px;"/> kΩ
            </label>
          </div>
          <div id="ldo-div-out" style="font-size:0.82rem;"></div>
        </div>
      </div>
    `;
  }

  function initChapterLDO() {
    function renderLDOSchematic() {
      const isPmos = state.ldoPass === 'pmos';
      document.querySelectorAll('[data-ldo-pass]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-ldo-pass') === state.ldoPass);
      });

      // Exact Error Amp input polarity:
      // PMOS (common-source = inverting): Vfb -> (+), Vref -> (-)
      // NMOS (source-follower = non-inverting): Vfb -> (-), Vref -> (+)
      document.getElementById('ldo-svg').innerHTML = `
        <!-- Vin rail -->
        <text x="14" y="54" class="lbl" style="font-size:12px;">V<tspan dy="2" style="font-size:9px;">in</tspan></text>
        <circle cx="40" cy="50" r="3.5" class="comp-fill"/>
        <line x1="44" y1="50" x2="176" y2="50" class="wire"/>

        <!-- Cin -->
        <line x1="72" y1="50" x2="72" y2="96" class="wire"/>
        <line x1="62" y1="96" x2="82" y2="96" class="wire"/>
        <line x1="62" y1="104" x2="82" y2="104" class="wire"/>
        <line x1="72" y1="104" x2="72" y2="192" class="wire"/>
        <text x="58" y="103" text-anchor="end" class="lbl-sub" style="font-size:10.5px;">C<tspan dy="2" style="font-size:8px;">in</tspan></text>

        <!-- Pass Transistor Box (widened for inner text padding) -->
        <rect x="176" y="28" width="128" height="44" rx="6" class="comp-fill" style="stroke:${isPmos ? 'var(--trace-accent)' : 'var(--trace-off)'}; stroke-width:2.4;"/>
        <text x="240" y="47" text-anchor="middle" class="${isPmos ? 'lbl-accent' : 'lbl-warn'}" style="font-size:12px;">${isPmos ? 'PMOS 調整管' : 'NMOS 調整管'}</text>
        <text x="240" y="63" text-anchor="middle" class="lbl-sub" style="font-size:9.5px;">${isPmos ? 'S 接 V_in · D 輸出' : 'D 接 V_in · S 輸出'}</text>

        ${!isPmos ? `
          <!-- Charge pump / Vbias for NMOS (cleanly separated left of Error Amp) -->
          <rect x="86" y="92" width="102" height="34" rx="5" fill="var(--trace-off-soft)" stroke="var(--trace-off)" stroke-width="1.5"/>
          <text x="137" y="107" text-anchor="middle" class="lbl-warn" style="font-size:10.5px;">Charge Pump</text>
          <text x="137" y="120" text-anchor="middle" class="lbl-sub" style="font-size:9px;">或 V_BIAS 升壓</text>
          <polyline points="188,109 224,109 224,121" class="wire-off"/>
        ` : ''}

        <!-- Gate Drive from Error Amp -->
        <line x1="240" y1="104" x2="240" y2="72" class="${isPmos ? 'wire-accent' : 'wire-off'}"/>
        <text x="247" y="92" class="lbl-sub" style="font-size:10px;">G</text>

        <!-- Error Amp Triangle -->
        <polygon points="196,152 284,152 240,104" class="comp-fill"/>
        <text x="218" y="146" text-anchor="middle" class="lbl" style="font-size:13px;">${isPmos ? '−' : '+'}</text>
        <text x="262" y="146" text-anchor="middle" class="lbl" style="font-size:13px;">${isPmos ? '+' : '−'}</text>
        <text x="240" y="170" text-anchor="middle" class="lbl-sub" style="font-size:9px;">Error Amp</text>

        <!-- Vref into Left input (wire terminates cleanly at circle edge) -->
        <polyline points="146,174 212,174 212,152" class="wire"/>
        <circle cx="131" cy="174" r="15" class="comp-fill"/>
        <text x="131" y="177" text-anchor="middle" class="lbl-accent" style="font-size:9.5px;">Vref</text>

        <!-- Vout Rail -->
        <line x1="304" y1="50" x2="450" y2="50" class="wire-on"/>
        <circle cx="352" cy="50" r="3.5" class="node-dot"/>
        <circle cx="418" cy="50" r="3.5" class="node-dot"/>
        <circle cx="454" cy="50" r="3.5" class="comp-fill"/>
        <text x="462" y="54" class="lbl-ok" style="font-size:12px;">V<tspan dy="2" style="font-size:9px;">out</tspan></text>

        <!-- Feedback Divider R1 / R2 -->
        <line x1="352" y1="50" x2="352" y2="76" class="wire"/>
        <rect x="343" y="76" width="18" height="36" rx="2" class="comp-fill"/>
        <text x="368" y="98" class="lbl-sub" style="font-size:10.5px;">R<tspan dy="2" style="font-size:8px;">1</tspan></text>
        <line x1="352" y1="112" x2="352" y2="136" class="wire"/>
        <circle cx="352" cy="126" r="3" class="node-dot"/>
        <!-- Feedback trace to Right input of Error Amp (routed clear of Error Amp label) -->
        <polyline points="352,126 306,126 306,179 268,179 268,152" class="wire-accent"/>
        <text x="329" y="119" text-anchor="middle" class="lbl-accent" style="font-size:10px;">V<tspan dy="2" style="font-size:8px;">fb</tspan></text>
        <rect x="343" y="136" width="18" height="36" rx="2" class="comp-fill"/>
        <text x="368" y="158" class="lbl-sub" style="font-size:10.5px;">R<tspan dy="2" style="font-size:8px;">2</tspan></text>
        <line x1="352" y1="172" x2="352" y2="192" class="wire"/>

        <!-- Cout + ESR -->
        <line x1="418" y1="50" x2="418" y2="88" class="wire"/>
        <line x1="408" y1="88" x2="428" y2="88" class="wire"/>
        <line x1="408" y1="97" x2="428" y2="97" class="wire"/>
        <text x="434" y="96" class="lbl-sub" style="font-size:10.5px;">C<tspan dy="2" style="font-size:8px;">out</tspan></text>
        <line x1="418" y1="97" x2="418" y2="124" class="wire"/>
        <rect x="411" y="124" width="14" height="30" rx="2" class="comp-fill" style="stroke:var(--trace-off);"/>
        <text x="432" y="143" class="lbl-warn" style="font-size:10px;">R<tspan dy="2" style="font-size:8px;">ESR</tspan></text>
        <line x1="418" y1="154" x2="418" y2="192" class="wire"/>

        <!-- Ground Rail -->
        <line x1="56" y1="192" x2="438" y2="192" class="wire"/>
        <text x="245" y="211" text-anchor="middle" class="lbl-sub" style="font-size:10.5px;">${isPmos ? '共源極反相級：V_fb 接 (+) 端、V_ref 接 (−) 端形成負回授' : '源極隨耦器非反相級：V_fb 接 (−) 端、V_ref 接 (+) 端形成負回授'}</text>
      `;

      document.getElementById('ldo-pass-desc').innerHTML = isPmos
        ? `<strong style="color:var(--trace-accent);">PMOS LDO：</strong>調整管為共源極反相架構，閘極只需拉低即可導通，壓差 <code>V<sub>do</sub> = I<sub>out</sub> · R<sub>DS(on)</sub></code> 可低至數十 mV。但輸出阻抗較高，對 <code>C<sub>out</sub></code> 的 ESR 極零點較敏感（傳統款不可直上超低 ESR MLCC）。`
        : `<strong style="color:var(--trace-off);">NMOS LDO：</strong>調整管為源極隨耦器，輸出阻抗極低、暫態響應快且穩定度極佳（易相容 MLCC）；但因需維持 <code>V<sub>G</sub> &gt; V<sub>out</sub> + V<sub>th</sub></code>，內部必須配備 <strong>Charge Pump</strong> 或外接 <strong>V<sub>BIAS</sub></strong> 電源軌。`;
    }

    function updatePowerTree() {
      const vin = Math.max(0.5, parseFloat(document.getElementById('ldo-vin').value) || 12);
      const vout = Math.max(0.2, parseFloat(document.getElementById('ldo-vout').value) || 3.3);
      const iout = Math.max(0.01, parseFloat(document.getElementById('ldo-iout').value) || 0.5);
      const vmid = Math.max(0.3, parseFloat(document.getElementById('ldo-vmid').value) || 3.8);
      const effPct = Math.min(98, Math.max(40, parseFloat(document.getElementById('ldo-buck-eff').value) || 90));
      const ripMv = Math.max(0, parseFloat(document.getElementById('ldo-buck-rip').value) || 30);
      const psrrDb = Math.max(0, parseFloat(document.getElementById('ldo-psrr').value) || 55);
      const thja = Math.max(1, parseFloat(document.getElementById('ldo-thja').value) || 50);
      const ta = parseFloat(document.getElementById('ldo-ta').value) || 40;
      const vref = Math.max(0.1, parseFloat(document.getElementById('ldo-vref').value) || 0.8);
      const r2k = Math.max(0.1, parseFloat(document.getElementById('ldo-r2').value) || 10);

      const eff = effPct / 100;
      const pout = vout * iout;

      // Update live Power-Tree SVG (wide gaps and generous box padding)
      const outRipMv = ripMv * Math.pow(10, -psrrDb / 20);
      const outRipText = outRipMv < 1 ? `${(outRipMv * 1000).toFixed(1)} µVpp` : `${outRipMv.toFixed(2)} mVpp`;

      document.getElementById('powertree-svg').innerHTML = `
        <rect x="10" y="22" width="96" height="54" rx="8" class="comp-fill"/>
        <text x="58" y="45" text-anchor="middle" class="lbl" style="font-size:12px;">輸入電源</text>
        <text x="58" y="62" text-anchor="middle" class="lbl-accent" style="font-size:11.5px;">${vin.toFixed(1)} V</text>

        <line x1="106" y1="49" x2="140" y2="49" class="wire-accent"/>
        <polygon points="140,44 150,49 140,54" fill="var(--trace-accent)"/>

        <rect x="150" y="18" width="152" height="62" rx="8" fill="var(--accent-soft)" stroke="var(--trace-accent)" stroke-width="2"/>
        <text x="226" y="42" text-anchor="middle" class="lbl-accent" style="font-size:12px;">第一級：Buck</text>
        <text x="226" y="60" text-anchor="middle" class="lbl-sub" style="font-size:10px;">效率 ${effPct.toFixed(0)}% · 漣波 ${ripMv.toFixed(0)} mV</text>

        <line x1="302" y1="49" x2="366" y2="49" class="wire-off"/>
        <polygon points="366,44 376,49 366,54" fill="var(--trace-off)"/>
        <text x="339" y="38" text-anchor="middle" class="lbl-warn" style="font-size:10px;">V_mid ${vmid.toFixed(1)}V</text>

        <rect x="376" y="18" width="158" height="62" rx="8" fill="var(--trace-on-soft)" stroke="var(--trace-on)" stroke-width="2"/>
        <text x="455" y="42" text-anchor="middle" class="lbl-ok" style="font-size:12px;">第二級：LDO 淨化</text>
        <text x="455" y="60" text-anchor="middle" class="lbl-sub" style="font-size:10px;">PSRR ${psrrDb.toFixed(0)} dB · 壓差 ${(vmid - vout).toFixed(2)} V</text>

        <line x1="534" y1="49" x2="568" y2="49" class="wire-on"/>
        <polygon points="568,44 578,49 568,54" fill="var(--trace-on)"/>

        <rect x="578" y="22" width="150" height="54" rx="8" class="comp-fill"/>
        <text x="653" y="45" text-anchor="middle" class="lbl" style="font-size:12px;">精密負載輸出</text>
        <text x="653" y="62" text-anchor="middle" class="lbl-ok" style="font-size:11px;">${vout.toFixed(1)}V · ${outRipText}</text>
      `;

      // Scheme A: Single LDO
      const ldoOkVin = vin > vout + 0.2;
      const pLdoA = ldoOkVin ? (vin - vout) * iout : 0;
      const etaA = (vout / vin) * 100;
      const tjA = ta + pLdoA * thja;
      const badgeA = !ldoOkVin
        ? '<span class="status-badge badge-err">壓差不足</span>'
        : tjA > 125
          ? '<span class="status-badge badge-err">過熱警告</span>'
          : tjA > 95
            ? '<span class="status-badge badge-warn">偏熱</span>'
            : '<span class="status-badge badge-ok">可行最簡</span>';

      // Scheme B: Single Buck
      const pInB = pout / eff;
      const pLossB = pInB - pout;

      // Scheme C: Buck + LDO
      const headroomOk = vmid >= vout + 0.25 && vmid <= vin;
      const pMid = vmid * iout;
      const pInC = pMid / eff;
      const pBuckLossC = pInC - pMid;
      const pLdoLossC = Math.max(0, (vmid - vout) * iout);
      const pTotalLossC = pBuckLossC + pLdoLossC;
      const etaC = (pout / pInC) * 100;
      const tjC = ta + pLdoLossC * thja;
      const badgeC = !headroomOk
        ? '<span class="status-badge badge-err">V_mid 壓差異常</span>'
        : tjC > 125
          ? '<span class="status-badge badge-err">LDO 過熱</span>'
          : '<span class="status-badge badge-ok">推薦精密</span>';

      document.getElementById('ldo-compare-out').innerHTML = `
        <div class="arch-card">
          <div class="arch-card-head">
            <span class="arch-card-title">方案 A：單級 LDO 直轉</span>
            ${badgeA}
          </div>
          <div class="arch-metric">
            <div><span class="arch-metric-label">效率 η：</span><strong>${ldoOkVin ? etaA.toFixed(1) + '%' : '—'}</strong></div>
            <div><span class="arch-metric-label">總發熱 P<sub>D</sub>：</span><strong class="${tjA > 125 ? 'readout-err' : ''}">${pLdoA.toFixed(2)} W</strong></div>
            <div><span class="arch-metric-label">估計結溫 T<sub>j</sub>：</span><strong class="${tjA > 125 ? 'readout-err' : (tjA > 95 ? 'readout-warn' : 'readout-ok')}">${tjA.toFixed(1)} °C</strong></div>
            <div><span class="arch-metric-label">開關漣波：</span><strong class="readout-ok">0（純線性）</strong></div>
          </div>
          <div class="arch-note">${tjA > 125 ? '已超過常見 125 °C 結溫上限，不加大型散熱片將觸發熱關斷 TSD。' : '小壓差、低電流時最省 BOM 與 PCB 面積。'}</div>
        </div>

        <div class="arch-card">
          <div class="arch-card-head">
            <span class="arch-card-title">方案 B：單級 Buck 直轉</span>
            <span class="status-badge badge-info">最高效率</span>
          </div>
          <div class="arch-metric">
            <div><span class="arch-metric-label">效率 η：</span><strong class="readout-ok">${effPct.toFixed(1)}%</strong></div>
            <div><span class="arch-metric-label">總損耗 P<sub>loss</sub>：</span><strong>${pLossB.toFixed(2)} W</strong></div>
            <div><span class="arch-metric-label">輸出電功率：</span><strong>${pout.toFixed(2)} W</strong></div>
            <div><span class="arch-metric-label">開關漣波：</span><strong class="readout-warn">${ripMv.toFixed(1)} mV<sub>pp</sub></strong></div>
          </div>
          <div class="arch-note">數位核心／馬達／一般邏輯供電首選，但開關漣波可能干擾高解析 ADC 或射頻電路。</div>
        </div>

        <div class="arch-card">
          <div class="arch-card-head">
            <span class="arch-card-title">方案 C：Buck + LDO</span>
            ${badgeC}
          </div>
          <div class="arch-metric">
            <div><span class="arch-metric-label">總效率 η<sub>tot</sub>：</span><strong class="readout-accent">${etaC.toFixed(1)}%</strong></div>
            <div><span class="arch-metric-label">總損耗：</span><strong>${pTotalLossC.toFixed(2)} W</strong> <span style="font-size:0.72rem; color:var(--ink-muted);">(LDO ${pLdoLossC.toFixed(2)}W)</span></div>
            <div><span class="arch-metric-label">LDO 結溫 T<sub>j</sub>：</span><strong class="${tjC > 125 ? 'readout-err' : 'readout-ok'}">${tjC.toFixed(1)} °C</strong></div>
            <div><span class="arch-metric-label">淨化後漣波：</span><strong class="readout-ok">${outRipText}</strong></div>
          </div>
          <div class="arch-note">${!headroomOk ? '請確保 V_mid 至少高於 V_out 約 0.25–0.5 V（大於 LDO V_do）且低於 V_in。' : '兼顧高效率低溫升與超低雜訊，為 ADC / RF / 感測器類比軌標準解法。'}</div>
        </div>
      `;

      // Feedback divider calc
      const r1k = r2k * (vout / vref - 1);
      const idivMa = (vout / ((r1k + r2k) * 1e3)) * 1e3;
      document.getElementById('ldo-div-out').innerHTML = r1k >= 0
        ? `R<sub>1</sub> = R<sub>2</sub>·(V<sub>out</sub>/V<sub>ref</sub> − 1) = <span class="readout-accent">${r1k.toFixed(2)} kΩ</span> ｜ 分壓靜態電流 <strong>${idivMa.toFixed(2)} mA</strong>`
        : `<span class="readout-err">V<sub>out</sub> 不可低於 V<sub>ref</sub></span>`;
    }

    document.querySelectorAll('[data-ldo-pass]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.ldoPass = btn.getAttribute('data-ldo-pass');
        renderLDOSchematic();
      });
    });

    document.querySelectorAll('[data-ldo-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const vals = btn.getAttribute('data-ldo-preset').split(',');
        ['ldo-vin', 'ldo-vout', 'ldo-iout', 'ldo-vmid', 'ldo-buck-eff', 'ldo-buck-rip', 'ldo-psrr', 'ldo-thja', 'ldo-ta'].forEach((id, i) => {
          document.getElementById(id).value = vals[i];
        });
        updatePowerTree();
      });
    });

    ['ldo-vin', 'ldo-vout', 'ldo-iout', 'ldo-vmid', 'ldo-buck-eff', 'ldo-buck-rip', 'ldo-psrr', 'ldo-thja', 'ldo-ta', 'ldo-vref', 'ldo-r2'].forEach(id => {
      document.getElementById(id).addEventListener('input', updatePowerTree);
    });

    renderLDOSchematic();
    updatePowerTree();
  }

  // ========================================================================
  // CH 07: NON-ISOLATED HIGH-VOLTAGE DCM BUCK COMPONENT SIZING
  // ========================================================================
  function renderChapterBuckDesign() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">高壓非絕緣 DCM Buck 架構與 EMI 抑制圖</h2>
            <span class="card-hint">內建 650V MOS 典型應用</span>
          </div>
          <div class="svg-wrap">
            <svg viewBox="0 0 530 226" style="min-width: 390px;">
              <!-- AC Input + Bridge -->
              <rect x="8" y="66" width="52" height="58" rx="6" class="comp-fill"/>
              <text x="34" y="90" text-anchor="middle" class="lbl" style="font-size:10.5px;">AC</text>
              <text x="34" y="104" text-anchor="middle" class="lbl-sub" style="font-size:9px;">Filter</text>
              <text x="34" y="116" text-anchor="middle" class="lbl-sub" style="font-size:9px;">+ 橋式</text>
              <line x1="60" y1="78" x2="132" y2="78" class="wire"/>
              <polyline points="60,112 72,112 72,184 510,184" class="wire"/>

              <!-- C1 Bulk HV Cap -->
              <line x1="90" y1="78" x2="90" y2="120" class="wire"/>
              <line x1="81" y1="120" x2="99" y2="120" class="wire"/>
              <line x1="81" y1="128" x2="99" y2="128" class="wire"/>
              <line x1="90" y1="128" x2="90" y2="184" class="wire"/>
              <text x="103" y="129" text-anchor="start" class="lbl-sub" style="font-size:10px;">C<tspan dy="2" style="font-size:7.5px;">1</tspan></text>

              <!-- HV Buck IC -->
              <rect x="132" y="42" width="84" height="62" rx="7" fill="var(--accent-soft)" stroke="var(--trace-accent)" stroke-width="2"/>
              <text x="174" y="63" text-anchor="middle" class="lbl-accent" style="font-size:11px;">HV Buck IC</text>
              <text x="174" y="77" text-anchor="middle" class="lbl-sub" style="font-size:9.5px;">650V MOS</text>
              <text x="174" y="92" text-anchor="middle" class="lbl-sub" style="font-size:8.5px;">D ── S</text>

              <!-- C8 D-S Cap -->
              <polyline points="120,78 120,28 171,28" class="wire-muted"/>
              <line x1="171" y1="20" x2="171" y2="36" stroke="var(--trace-off)" stroke-width="2"/>
              <line x1="177" y1="20" x2="177" y2="36" stroke="var(--trace-off)" stroke-width="2"/>
              <text x="174" y="14" text-anchor="middle" class="lbl-warn" style="font-size:9.5px;">C<tspan dy="2" style="font-size:7px;">8</tspan> (D-S)</text>
              <polyline points="177,28 225,28 225,78" class="wire-muted"/>

              <!-- C2 VCC Cap -->
              <line x1="154" y1="104" x2="154" y2="128" class="wire"/>
              <line x1="146" y1="128" x2="162" y2="128" class="wire"/>
              <line x1="146" y1="134" x2="162" y2="134" class="wire"/>
              <line x1="154" y1="134" x2="154" y2="184" class="wire"/>
              <text x="166" y="135" text-anchor="start" class="lbl-sub" style="font-size:9px;">C<tspan dy="2" style="font-size:7px;">2</tspan> (V<tspan dy="1" style="font-size:7px;">CC</tspan>)</text>

              <!-- R1 Sense Resistor -->
              <line x1="216" y1="78" x2="234" y2="78" class="wire"/>
              <rect x="234" y="70" width="32" height="16" rx="2" class="comp-fill"/>
              <text x="250" y="64" text-anchor="middle" class="lbl" style="font-size:10px;">R<tspan dy="2" style="font-size:7.5px;">1</tspan></text>
              <line x1="266" y1="78" x2="310" y2="78" class="wire"/>

              <!-- RC Snubber parallel to D4 (separated cleanly left of D4) -->
              <polyline points="306,96 258,96 258,114" class="wire-muted"/>
              <rect x="252" y="114" width="12" height="22" rx="2" class="comp-fill" style="stroke:var(--trace-err);"/>
              <line x1="258" y1="136" x2="258" y2="148" class="wire-muted"/>
              <line x1="250" y1="148" x2="266" y2="148" stroke="var(--trace-err)" stroke-width="1.6"/>
              <line x1="250" y1="154" x2="266" y2="154" stroke="var(--trace-err)" stroke-width="1.6"/>
              <polyline points="258,154 258,168 306,168" class="wire-muted"/>
              <text x="247" y="136" text-anchor="end" class="lbl-err" style="font-size:8.5px;">R<tspan dy="1" style="font-size:6.5px;">10</tspan>+C<tspan dy="1" style="font-size:6.5px;">9</tspan></text>

              <!-- D4 FRD -->
              <circle cx="306" cy="78" r="3" class="node-dot"/>
              <line x1="306" y1="78" x2="306" y2="114" class="wire"/>
              <polygon points="296,136 316,136 306,114" fill="var(--bg-surface)" stroke="var(--trace-off)" stroke-width="2"/>
              <line x1="296" y1="114" x2="316" y2="114" stroke="var(--trace-off)" stroke-width="2"/>
              <text x="291" y="129" text-anchor="end" class="lbl-warn" style="font-size:10px;">D<tspan dy="2" style="font-size:7.5px;">4</tspan></text>
              <line x1="306" y1="136" x2="306" y2="184" class="wire"/>

              <!-- L1 Inductor -->
              <path d="M 310 78 Q 318 60 326 78 Q 334 60 342 78 Q 350 60 358 78" class="wire-accent"/>
              <text x="334" y="56" text-anchor="middle" class="lbl-accent" style="font-size:10.5px;">L<tspan dy="2" style="font-size:8px;">1</tspan></text>

              <!-- C5 Output Cap -->
              <line x1="358" y1="78" x2="418" y2="78" class="wire-on"/>
              <circle cx="380" cy="78" r="3" class="node-dot"/>
              <line x1="380" y1="78" x2="380" y2="122" class="wire"/>
              <line x1="370" y1="122" x2="390" y2="122" class="wire"/>
              <line x1="370" y1="130" x2="390" y2="130" class="wire"/>
              <line x1="380" y1="130" x2="380" y2="184" class="wire"/>
              <text x="394" y="130" text-anchor="start" class="lbl-sub" style="font-size:10px;">C<tspan dy="2" style="font-size:7.5px;">5</tspan></text>

              <!-- Optional 2nd Stage LC Filter -->
              <rect x="412" y="48" width="84" height="122" rx="6" fill="none" stroke="var(--trace-on)" stroke-width="1.2" stroke-dasharray="4 3"/>
              <text x="454" y="42" text-anchor="middle" class="lbl-ok" style="font-size:9px;">選配二級 LC</text>
              <path d="M 418 78 Q 425 64 432 78 Q 439 64 446 78 Q 453 64 460 78" class="wire-on"/>
              <text x="439" y="61" text-anchor="middle" class="lbl-ok" style="font-size:9.5px;">L<tspan dy="2" style="font-size:7px;">2</tspan></text>
              <line x1="460" y1="78" x2="508" y2="78" class="wire-on"/>
              <circle cx="468" cy="78" r="3" class="node-dot"/>
              <line x1="468" y1="78" x2="468" y2="122" class="wire"/>
              <line x1="460" y1="122" x2="476" y2="122" class="wire"/>
              <line x1="460" y1="130" x2="476" y2="130" class="wire"/>
              <line x1="468" y1="130" x2="468" y2="184" class="wire"/>
              <text x="479" y="130" text-anchor="start" class="lbl-ok" style="font-size:9px;">C<tspan dy="2" style="font-size:7px;">10</tspan></text>

              <!-- Vout / Feedback Box -->
              <circle cx="511" cy="78" r="3.5" class="comp-fill"/>
              <text x="511" y="65" text-anchor="middle" class="lbl-ok" style="font-size:10.5px;">V<tspan dy="2" style="font-size:8px;">out</tspan></text>
              <text x="510" y="200" text-anchor="end" class="lbl-sub" style="font-size:9.5px;">GND</text>
              <text x="235" y="210" text-anchor="middle" class="lbl-sub" style="font-size:10px;">（輸出分壓與 Zener／光耦回授至 IC FB 接腳）</text>
            </svg>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">為何高壓非絕緣降壓優先設計於 DCM？</h2>
          </div>
          <div class="prose-sm" style="margin-bottom:12px;">
            <p>在高壓（AC 90–264 V 整流後可達 372 V DC）非絕緣 Buck 中，若進入 <strong>CCM</strong>，開關 MOS 導通瞬間續流二極體還來不及關斷，會在二極體反向恢復時間（<code>t<sub>rr</sub></code>）內產生極大的反向直通尖峰電流，同時拉高二極體與 MOS 雙邊損耗。<strong>刻意選小 L 壓在 DCM（不連續模式）</strong>，可讓 MOS 開啟前電感與二極體電流已歸零，實現零電流開啟（ZCS 傾向）！</p>
          </div>
          <div class="eng-table-wrap">
            <table class="eng-table">
              <thead>
                <tr><th>比較項目</th><th>DCM（不連續模式）</th><th>CCM（連續模式）</th></tr>
              </thead>
              <tbody>
                <tr><td>電感 L 值 / 體積</td><td><strong>較小、成本低</strong></td><td>較大、體積與成本高</td></tr>
                <tr><td>續流二極體要求</td><td>快速恢復型即可（免除嚴重 t<sub>rr</sub> 問題）</td><td>需超高速恢復型，成本高</td></tr>
                <tr><td>開關管峰值電流</td><td>較高（約 2 倍平均電流起跳）</td><td>較低</td></tr>
                <tr><td>高壓開啟損耗</td><td><strong>較低（無 t<sub>rr</sub> 反向電流疊加）</strong></td><td>較高（t<sub>rr</sub> 尖峰造成發熱）</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">7 大關鍵元件一步步選型驗算器（DCM 臨界＋高壓飽和檢核）</h2>
          <div class="seg-group">
            <button type="button" class="seg-btn" data-bd-preset="90,264,20,0.2,60,1.0,100,0.4">標準案例 (20V/0.2A)</button>
            <button type="button" class="seg-btn" data-bd-preset="90,264,12,0.3,60,1.0,80,0.4">家電輔助 (12V/0.3A)</button>
            <button type="button" class="seg-btn" data-bd-preset="180,264,15,0.25,60,1.0,100,0.4">220V 單段 (15V/0.25A)</button>
          </div>
        </div>
        <div class="field-grid">
          <label class="field"><span class="field-label">V<sub>AC,min</sub> (V)</span><input id="bd-vac-min" class="field-input mono" type="number" step="5" value="90"/></label>
          <label class="field"><span class="field-label">V<sub>AC,max</sub> (V)</span><input id="bd-vac-max" class="field-input mono" type="number" step="5" value="264"/></label>
          <label class="field"><span class="field-label">V<sub>out</sub> (V)</span><input id="bd-vo" class="field-input mono" type="number" step="1" value="20"/></label>
          <label class="field"><span class="field-label">I<sub>out</sub> (A)</span><input id="bd-io" class="field-input mono" type="number" step="0.05" value="0.2"/></label>
          <label class="field"><span class="field-label">f<sub>sw,min</sub> (kHz)</span><input id="bd-fsw" class="field-input mono" type="number" step="5" value="60"/></label>
          <label class="field"><span class="field-label">t<sub>on,min</sub> (µs)</span><input id="bd-ton-min" class="field-input mono" type="number" step="0.1" value="1.0"/></label>
          <label class="field"><span class="field-label">容許漣波 ΔV<sub>pp</sub> (mV)</span><input id="bd-dvpp" class="field-input mono" type="number" step="10" value="100"/></label>
          <label class="field"><span class="field-label">V<sub>cs</sub> 閾值 (V)</span><input id="bd-vcs" class="field-input mono" type="number" step="0.05" value="0.4"/></label>
        </div>
        <div id="bd-steps-out" class="step-grid"></div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">EMI 對策、RC Snubber 與二級 LC 濾波</h2>
          </div>
          <div class="prose-sm">
            <ul>
              <li><strong>MOSFET D-S 並聯電容 C<sub>8</sub>：</strong>常取 <code>47–100 pF / 500 V</code>，可減緩開關 dv/dt 降低高頻輻射；但容值過大會顯著增加容性開啟損耗，務必實測 IC 溫升！</li>
              <li><strong>續流二極體 RC 緩衝（Snubber）：</strong>於 D<sub>4</sub> 兩端並聯 <code>C<sub>9</sub> = 1000 pF / 500 V</code> 串聯 <code>R<sub>10</sub> = 10 Ω / 1 W</code>，吸收寄生電感引起的反向振鈴尖峰。</li>
              <li><strong>輸出雜訊二級 LC 濾波：</strong>若後級需要更純淨的直流軌，可於 C<sub>5</sub> 後再加一級 <code>L<sub>2</sub> = 10 µH</code> ＋ <code>C<sub>10</sub> = 10–100 µF</code>，回授取樣點視相位裕度決定取在 L<sub>2</sub> 前或後。</li>
            </ul>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">VCC 電容啟動時間與 PCB 佈局 4 大守則</h2>
          </div>
          <div class="prose-sm">
            <ul>
              <li><strong>VCC 穩壓電容 C<sub>2</sub>：</strong>建議 <code>≥ 2.2 µF</code>（典型 <code>10 µF / 50 V</code>）。容值越大供電越穩，但開機充電啟動時間呈線性拉長（10 µF 約 0.07 s、47 µF 約 0.22 s）。</li>
              <li><strong>① 縮小高壓切換迴路：</strong><code>C<sub>1</sub> → IC(D-S) → R<sub>1</sub> → D<sub>4</sub></code> 走線粗短，壓低寄生電感。</li>
              <li><strong>② C<sub>2</sub> / C<sub>4</sub> 貼近 IC 引腳：</strong>VCC 退耦與 FB 濾波電容就近下地，避免高頻雜訊灌入控制核心。</li>
              <li><strong>③ R<sub>1</sub> 獨立低感回流：</strong>檢流電阻落地路徑獨立接回 C<sub>1</sub> 負端，防止大電流壓降干擾 V<sub>cs</sub> 偵測精度。</li>
              <li><strong>④ 回授線遠離 L<sub>1</sub> 磁場：</strong>光耦／分壓回授線避開電感正下方與 SW 銅箔，降低磁耦合雜訊。</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function initChapterBuckDesign() {
    const E12 = [10, 12, 15, 18, 22, 27, 33, 39, 47, 56, 68, 82];
    function pickLowerE12(valUh) {
      if (valUh <= 10) return Math.max(1, Math.floor(valUh));
      let best = 10;
      for (const mult of [1, 10, 100, 1000, 10000]) {
        for (const base of E12) {
          const cand = base * mult;
          if (cand <= valUh) best = cand;
        }
      }
      return best;
    }

    function calcBuckDesign() {
      const vacMin = Math.max(20, parseFloat(document.getElementById('bd-vac-min').value) || 90);
      const vacMax = Math.max(vacMin, parseFloat(document.getElementById('bd-vac-max').value) || 264);
      const vo = Math.max(1, parseFloat(document.getElementById('bd-vo').value) || 20);
      const io = Math.max(0.01, parseFloat(document.getElementById('bd-io').value) || 0.2);
      const fswK = Math.max(10, parseFloat(document.getElementById('bd-fsw').value) || 60);
      const tonMinUs = Math.max(0.2, parseFloat(document.getElementById('bd-ton-min').value) || 1.0);
      const dvppMv = Math.max(5, parseFloat(document.getElementById('bd-dvpp').value) || 100);
      const vcs = Math.max(0.05, parseFloat(document.getElementById('bd-vcs').value) || 0.4);

      // Step 1: IC Power & Input Cap C1
      const pout = vo * io;
      const icRatingMin = pout / 0.75;
      const icRatingRec = pout / 0.65;
      const c1Factor = vacMin < 150 ? 2 : 1;
      const c1MinUf = c1Factor * pout;
      const vinMax = vacMax * 1.41;
      const c1VoltRec = vinMax > 320 ? 450 : vinMax > 200 ? 400 : 250;

      // Step 2: DCM Critical Inductance at Low Line Full Load
      const vinMin = vacMin * 1.4 * 0.8;
      const dMax = vo / Math.max(vo + 1, vinMin);
      const tonMaxUs = (dMax / (fswK * 1e3)) * 1e6;
      const ioMax = io * 1.2;
      const ipCrit = 2 * ioMax;
      const lCritUh = (tonMaxUs * 1e-6 * Math.max(1, vinMin - vo) / ipCrit) * 1e6;
      const lRecUh = pickLowerE12(lCritUh);

      // Step 3: High-Line Minimum On-Time Peak Current Check (Saturation Trap!)
      const ilPeakHv = (tonMinUs * 1e-6 * Math.max(1, vinMax - vo)) / (lRecUh * 1e-6);
      const ilPeakDesign = Math.max(ipCrit, ilPeakHv);
      const hvDominates = ilPeakHv > ipCrit;

      // Step 4: Current Sense Resistor R1 with 20 mV/us Slope Compensation
      const vcsLimit = vcs + tonMaxUs * 0.02;
      const r1Ohm = vcsLimit / ipCrit;

      // Step 5: Output Cap C5 Impedance & RMS Ripple Current
      const zMaxFsw = (dvppMv / 1000) / ilPeakDesign;
      const zMax100k = zMaxFsw * (fswK / 100);
      const iRms = ilPeakDesign / Math.sqrt(3);
      const c5VoltRec = Math.ceil(vo * 2);

      // Step 6: Freewheeling Diode D4 (FRD)
      const vdr = vinMax / 0.7;
      const d4VoltStd = vdr > 600 ? 800 : vdr > 400 ? 600 : vdr > 200 ? 400 : 200;
      const pdDiode = 1.0 * io;

      document.getElementById('bd-steps-out').innerHTML = `
        <div class="step-card">
          <div class="step-card-title">
            <span>① IC 功率降額與輸入電容 C<sub>1</sub></span>
            <span class="status-badge badge-info">P<sub>out</sub> = ${pout.toFixed(1)} W</span>
          </div>
          <div class="step-card-mono">
            <div>非絕緣峰值電流較大，按絕緣額定 50–75% 選型：IC 額定 ≥ <strong>${icRatingMin.toFixed(1)}–${icRatingRec.toFixed(1)} W</strong></div>
            <div>C<sub>1</sub> 容量 (${c1Factor}×P<sub>out</sub>)：<strong>${c1MinUf.toFixed(1)} µF</strong>（建議選標準大一檔，耐壓 ≥ ${vinMax.toFixed(0)} V → <span class="readout-accent">${c1VoltRec} V</span>）</div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-card-title">
            <span>② 低壓臨界電感 L<sub>crit</sub>（壓在 DCM）</span>
            <span class="status-badge badge-ok">推薦 ${lRecUh} µH</span>
          </div>
          <div class="step-card-mono">
            <div>V<sub>in(min)</sub> = ${vinMin.toFixed(1)} V ｜ D<sub>max</sub> = <strong>${dMax.toFixed(3)}</strong> ｜ <span style="white-space:nowrap;">t<sub>on(max)</sub> = <strong>${tonMaxUs.toFixed(2)}&nbsp;µs</strong></span></div>
            <div>I<sub>o,max</sub> = ${ioMax.toFixed(2)} A → I<sub>p</sub> = 2·I<sub>o,max</sub> = <strong>${ipCrit.toFixed(2)} A</strong></div>
            <div>L<sub>crit</sub> = ${lCritUh.toFixed(0)} µH → 取標準值 <span class="readout-ok">${lRecUh} µH</span>（確保低壓維持 DCM）</div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-card-title">
            <span>③ 高壓 t<sub>on,min</sub> 峰值電流檢核（防磁飽和）</span>
            <span class="status-badge ${hvDominates ? 'badge-warn' : 'badge-ok'}">${hvDominates ? '高壓主導峰值' : '低壓主導峰值'}</span>
          </div>
          <div class="step-card-mono">
            <div>V<sub>in(max)</sub> = ${vinMax.toFixed(0)} V，t<sub>on,min</sub> = ${tonMinUs.toFixed(1)} µs</div>
            <div>I<sub>L,peak(高壓)</sub> = t<sub>on,min</sub>·(V<sub>in,max</sub> − V<sub>o</sub>)/L = <strong class="${hvDominates ? 'readout-warn' : ''}">${ilPeakHv.toFixed(3)} A</strong></div>
            <div>電感 I<sub>sat</sub> 必須大於 <span class="readout-accent">${ilPeakDesign.toFixed(3)} A</span>（含高溫餘量）</div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-card-title">
            <span>④ 電流檢測電阻 R<sub>1</sub>（含斜率補償）</span>
            <span class="status-badge badge-info">20 mV/µs</span>
          </div>
          <div class="step-card-mono">
            <div>V<sub>cs,limit</sub> = ${vcs.toFixed(2)} + ${tonMaxUs.toFixed(2)}×0.02 = <strong>${vcsLimit.toFixed(3)} V</strong></div>
            <div>R<sub>1</sub> = V<sub>cs,limit</sub> / I<sub>p</sub> = <span class="readout-accent">${r1Ohm.toFixed(2)} Ω</span>（實作取相近標準阻值，並確認過載保護點）</div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-card-title">
            <span>⑤ 輸出電容 C<sub>5</sub> 阻抗與漣波電流</span>
            <span class="status-badge badge-info">耐壓 ≈ ${c5VoltRec} V</span>
          </div>
          <div class="step-card-mono">
            <div>Z<sub>max</sub>(@${fswK} kHz) = ΔV<sub>pp</sub> / I<sub>L,peak</sub> &lt; <strong>${zMaxFsw.toFixed(3)} Ω</strong></div>
            <div>換算規格書 @100 kHz：Z<sub>100k</sub> &lt; <span class="readout-accent">${zMax100k.toFixed(3)} Ω</span>（選低阻抗開關電源電容）</div>
            <div>有效值漣波電流 I<sub>s(rms)</sub> = I<sub>L,peak</sub> / √3 = <strong>${iRms.toFixed(3)} A</strong></div>
          </div>
        </div>

        <div class="step-card">
          <div class="step-card-title">
            <span>⑥ 續流二極體 D<sub>4</sub>（快速恢復 FRD）</span>
            <span class="status-badge badge-ok">建議 ${d4VoltStd} V</span>
          </div>
          <div class="step-card-mono">
            <div>含 0.7 降額反壓：V<sub>dr</sub> = V<sub>in(max)</sub> ÷ 0.7 = <strong>${vdr.toFixed(0)} V</strong> → 選 <span class="readout-ok">${d4VoltStd} V</span> 級</div>
            <div>導通損耗估算：P<sub>d</sub> ≈ V<sub>F</sub>(1V) × I<sub>out</sub> = <strong>${pdDiode.toFixed(2)} W</strong></div>
            <div>需確認封裝結溫與額定正向平均電流（建議 &gt; ${ilPeakDesign.toFixed(2)} A 級）</div>
          </div>
        </div>
      `;
    }

    document.querySelectorAll('[data-bd-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const vals = btn.getAttribute('data-bd-preset').split(',');
        ['bd-vac-min', 'bd-vac-max', 'bd-vo', 'bd-io', 'bd-fsw', 'bd-ton-min', 'bd-dvpp', 'bd-vcs'].forEach((id, i) => {
          document.getElementById(id).value = vals[i];
        });
        calcBuckDesign();
      });
    });

    ['bd-vac-min', 'bd-vac-max', 'bd-vo', 'bd-io', 'bd-fsw', 'bd-ton-min', 'bd-dvpp', 'bd-vcs'].forEach(id => {
      document.getElementById(id).addEventListener('input', calcBuckDesign);
    });

    calcBuckDesign();
  }

  // ========================================================================
  // MODALS: ADD / EDIT CUSTOM TOPIC & BACKUP / IMPORT
  // ========================================================================
  function openTopicModal(existingTopic) {
    const modal = document.getElementById('modal-topic');
    const titleEl = document.getElementById('modal-topic-title');
    document.getElementById('topic-edit-id').value = existingTopic ? existingTopic.id : '';
    document.getElementById('topic-title').value = existingTopic ? existingTopic.title : '';
    document.getElementById('topic-category').value = existingTopic ? existingTopic.category : '電源轉換';
    document.getElementById('topic-tags').value = existingTopic ? (existingTopic.tags || []).join(', ') : '';
    document.getElementById('topic-summary').value = existingTopic ? (existingTopic.summary || '') : '';
    document.getElementById('topic-formulas').value = existingTopic ? (existingTopic.formulas || []).join('\n') : '';
    document.getElementById('topic-notes').value = existingTopic ? (existingTopic.notes || []).join('\n') : '';
    document.getElementById('topic-pitfalls').value = existingTopic ? (existingTopic.pitfalls || []).join('\n') : '';
    titleEl.textContent = existingTopic ? '編輯自訂電路主題' : '新增學習電路主題';
    modal.hidden = false;
    document.getElementById('topic-title').focus();
  }

  function closeTopicModal() {
    document.getElementById('modal-topic').hidden = true;
  }

  function handleSaveTopic(e) {
    e.preventDefault();
    const editId = document.getElementById('topic-edit-id').value.trim();
    const title = document.getElementById('topic-title').value.trim();
    if (!title) return;

    const category = document.getElementById('topic-category').value;
    const tags = document.getElementById('topic-tags').value
      .split(/[,，]/).map(s => s.trim()).filter(Boolean);
    const summary = document.getElementById('topic-summary').value.trim();
    const formulas = document.getElementById('topic-formulas').value
      .split('\n').map(s => s.trim()).filter(Boolean);
    const notes = document.getElementById('topic-notes').value
      .split('\n').map(s => s.trim()).filter(Boolean);
    const pitfalls = document.getElementById('topic-pitfalls').value
      .split('\n').map(s => s.trim()).filter(Boolean);
    const today = new Date().toISOString().slice(0, 10);

    let targetId = editId;
    if (editId) {
      state.customTopics = state.customTopics.map(t =>
        t.id === editId
          ? { ...t, title, shortTitle: title, category, tags, summary, formulas, notes, pitfalls, updatedAt: today }
          : t
      );
      showToast('已更新電路主題');
    } else {
      targetId = 'custom-' + Date.now().toString(36);
      state.customTopics.push({
        id: targetId,
        title,
        shortTitle: title,
        category,
        tags,
        summary,
        formulas,
        notes,
        pitfalls,
        updatedAt: today
      });
      showToast('已新增到 GOGAN 電路知識庫');
    }

    saveJSON(STORAGE_KEYS.customTopics, state.customTopics);
    closeTopicModal();
    renderCategories();
    navigateTo(targetId);
  }

  function openBackupModal() {
    const payload = {
      exportedAt: new Date().toISOString(),
      customTopics: state.customTopics,
      notesMap: state.notesMap
    };
    document.getElementById('backup-preview').value = JSON.stringify(payload, null, 2);
    document.getElementById('modal-backup').hidden = false;
  }

  function closeBackupModal() {
    document.getElementById('modal-backup').hidden = true;
  }

  function exportBackupJSON() {
    const payload = {
      exportedAt: new Date().toISOString(),
      customTopics: state.customTopics,
      notesMap: state.notesMap
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gogan-circuit-notes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已下載 JSON 備份檔案');
  }

  function copyTopicsSnippet() {
    const snippet = JSON.stringify(state.customTopics, null, 2);
    navigator.clipboard.writeText(snippet).then(
      () => showToast('已複製自訂章節陣列，可貼入 data/topics.js 的 extra 欄位'),
      () => showToast('複製失敗，請直接從下方預覽框複製')
    );
  }

  function importBackupJSON(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        if (Array.isArray(parsed.customTopics)) {
          state.customTopics = parsed.customTopics;
          saveJSON(STORAGE_KEYS.customTopics, state.customTopics);
        }
        if (parsed.notesMap && typeof parsed.notesMap === 'object') {
          state.notesMap = parsed.notesMap;
          saveJSON(STORAGE_KEYS.notes, state.notesMap);
        }
        renderCategories();
        renderSidebarNav();
        renderMainStage();
        closeBackupModal();
        showToast('備份匯入成功！');
      } catch {
        showToast('匯入失敗：JSON 格式無效');
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  // ---- Bootstrap ----
  function init() {
    initTheme();

    // Restore route from hash or localStorage
    const hashId = window.location.hash.replace(/^#/, '');
    const savedView = localStorage.getItem(STORAGE_KEYS.lastView);
    const validIds = new Set(['overview', ...getAllTopics().map(t => t.id)]);
    if (hashId && validIds.has(hashId)) {
      state.activeView = hashId;
    } else if (savedView && validIds.has(savedView)) {
      state.activeView = savedView;
    } else {
      state.activeView = 'rc';
    }

    renderCategories();
    renderSidebarNav();
    renderMainStage();

    // Global Controls
    document.getElementById('btn-brand-home').addEventListener('click', () => {
      navigateTo('overview');
      closeMobileMenu();
    });
    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('btn-theme-mobile').addEventListener('click', toggleTheme);
    document.getElementById('btn-menu-open').addEventListener('click', openMobileMenu);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeMobileMenu);

    const searchEl = document.getElementById('sidebar-search');
    searchEl.addEventListener('input', () => {
      state.searchQuery = searchEl.value;
      renderSidebarNav();
      if (state.activeView === 'overview') renderMainStage();
    });

    // Keyboard shortcuts: '/' focuses search, 'Escape' closes modals
    document.addEventListener('keydown', e => {
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
        e.preventDefault();
        searchEl.focus();
      } else if (e.key === 'Escape') {
        closeTopicModal();
        closeBackupModal();
        closeMobileMenu();
      }
    });

    // Modals
    document.getElementById('btn-add-topic').addEventListener('click', () => {
      closeMobileMenu();
      openTopicModal(null);
    });
    document.getElementById('btn-close-topic-modal').addEventListener('click', closeTopicModal);
    document.getElementById('btn-cancel-topic').addEventListener('click', closeTopicModal);
    document.getElementById('form-topic').addEventListener('submit', handleSaveTopic);

    document.getElementById('btn-backup-open').addEventListener('click', () => {
      closeMobileMenu();
      openBackupModal();
    });
    document.getElementById('btn-close-backup-modal').addEventListener('click', closeBackupModal);
    document.getElementById('btn-export-json').addEventListener('click', exportBackupJSON);
    document.getElementById('btn-copy-js').addEventListener('click', copyTopicsSnippet);
    document.getElementById('input-import-json').addEventListener('change', importBackupJSON);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
