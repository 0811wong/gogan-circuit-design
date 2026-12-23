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
    buckState: 'on',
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
            <span class="stat-val">5</span>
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
  // CH 05: BUCK CONVERTER & LIVE CCM WAVEFORMS
  // ========================================================================
  function renderChapterBuck() {
    return `
      <div class="grid-2">
        <div class="card">
          <div class="card-head">
            <h2 class="card-title">Buck 降壓電路畫法與電流路徑</h2>
            <div class="seg-group">
              <button type="button" class="seg-btn ${state.buckState === 'on' ? 'active' : ''}" data-buck="on">Switch ON (儲能)</button>
              <button type="button" class="seg-btn ${state.buckState === 'off' ? 'active' : ''}" data-buck="off">Switch OFF (續流)</button>
            </div>
          </div>
          <div class="svg-wrap">
            <svg id="buck-svg" viewBox="0 0 460 195" style="min-width: 360px;"></svg>
          </div>
          <p id="buck-state-desc" class="prose-sm" style="margin-top: 10px;"></p>
        </div>

        <div class="card">
          <div class="card-head">
            <h2 class="card-title">CCM 關鍵波形（V<sub>SW</sub> / V<sub>out</sub> / i<sub>L</sub>）</h2>
            <span id="buck-readout" class="card-hint" style="color:var(--trace-accent); font-weight:700;"></span>
          </div>
          <div class="field-grid">
            <label class="field"><span class="field-label">V<sub>in</sub> (V)</span><input id="buck-vin" class="field-input mono" type="number" step="1" value="48"/></label>
            <label class="field"><span class="field-label">電感 L (µH)</span><input id="buck-l" class="field-input mono" type="number" step="any" value="22"/></label>
            <label class="field"><span class="field-label">頻率 f<sub>sw</sub> (kHz)</span><input id="buck-fsw" class="field-input mono" type="number" step="10" value="200"/></label>
          </div>
          <div class="range-row">
            <span style="color:var(--ink-secondary); font-weight:600;">佔空比 D：</span>
            <input id="buck-d" class="range-slider" type="range" min="10" max="90" value="25" />
            <span id="buck-d-lbl" style="font-family:var(--font-mono); font-weight:700; min-width:38px; text-align:right;">25%</span>
          </div>
          <div class="svg-wrap">
            <svg id="buck-wave" viewBox="0 0 430 175" style="min-width: 340px;"></svg>
          </div>
          <div id="buck-ripple-out" class="readout-box" style="margin-top: 8px; padding: 9px 12px;"></div>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h2 class="card-title">電感伏秒平衡推導（Volt-Second Balance）→ <code>V<sub>out</sub> = D · V<sub>in</sub></code></h2>
        </div>
        <div class="grid-2" style="margin-bottom:0;">
          <div class="formula-box">
            <div>1. ON 期間 (D·T<sub>s</sub>)： V<sub>L,on</sub> = V<sub>in</sub> − V<sub>out</sub> &gt; 0 (電流上升)</div>
            <div>2. OFF 期間 ((1−D)·T<sub>s</sub>)：V<sub>L,off</sub> = −V<sub>out</sub> &lt; 0 (電流下降)</div>
            <div>3. 穩態下電感平均電壓 = 0（正負伏秒面積相等）：</div>
            <div class="readout-accent" style="margin-top:4px;">(V<sub>in</sub> − V<sub>out</sub>)·D·T<sub>s</sub> + (−V<sub>out</sub>)·(1 − D)·T<sub>s</sub> = 0</div>
            <div><strong>⇒ D·V<sub>in</sub> − V<sub>out</sub> = 0 &nbsp;⇒&nbsp; V<sub>out</sub> = D · V<sub>in</sub></strong></div>
          </div>
          <div class="prose-sm">
            <p><strong>設計與面試延伸 3 大追問：</strong></p>
            <ul>
              <li><strong>同步整流（Synchronous Buck）差在哪？</strong>把續流二極體換成 <strong>Low-side N-MOS</strong>！大電流時二極體損耗 <code>V<sub>F</sub>·I</code> 很大（0.6 V × 10 A = 6 W），換成低 <code>R<sub>DS(on)</sub></code> MOS 效率大增；但上下管切換間必須保留 <strong>Dead Time（死區時間）</strong> 避免直通短路（Shoot-Through）。</li>
              <li><strong>電感 L 太大或太小會怎樣？</strong>太小 → 漣波電流 <code>ΔI<sub>L</sub></code> 變大、可能進入 DCM 或磁飽和；太大 → 體積大、DCR 損耗增加且暫態響應（Transient Response）變慢。</li>
              <li><strong>輸出電容 C 的作用？</strong>吸收電感三角波交流漣波電流 <code>ΔI<sub>L</sub></code>，輸出紋波主要由電容的 <strong>ESR</strong> 與容值決定。</li>
            </ul>
          </div>
        </div>
      </div>
    `;
  }

  function initChapterBuck() {
    function setBuckState(st) {
      state.buckState = st;
      document.querySelectorAll('[data-buck]').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-buck') === st);
      });
      const isOn = st === 'on';
      document.getElementById('buck-svg').innerHTML = `
        <circle cx="48" cy="105" r="18" class="comp-fill"/>
        <text x="48" y="101" text-anchor="middle" class="lbl">+</text>
        <text x="48" y="117" text-anchor="middle" class="lbl">-</text>
        <text x="24" y="109" text-anchor="end" class="lbl">V<tspan dy="2" font-size="10">in</tspan></text>

        <polyline points="48,87 48,48 84,48" class="${isOn ? 'wire-on' : 'wire'}"/>
        <rect x="84" y="33" width="56" height="30" rx="5" class="comp-fill" style="stroke:${isOn ? 'var(--trace-on)' : 'var(--ink-muted)'}"/>
        <text x="112" y="53" text-anchor="middle" class="lbl" style="fill:${isOn ? 'var(--trace-on)' : 'var(--ink-muted)'}">MOS ${isOn ? 'ON' : 'OFF'}</text>
        <line x1="140" y1="48" x2="196" y2="48" class="${isOn ? 'wire-on' : 'wire'}"/>

        <circle cx="168" cy="48" r="4" fill="var(--trace-accent)"/>
        <text x="168" y="34" text-anchor="middle" class="lbl-accent">SW</text>

        <line x1="168" y1="48" x2="168" y2="92" class="${!isOn ? 'wire-off' : 'wire'}"/>
        <polygon points="156,114 180,114 168,92" fill="var(--bg-surface)" stroke="${!isOn ? 'var(--trace-off)' : 'var(--ink-primary)'}" stroke-width="2.2"/>
        <line x1="156" y1="92" x2="180" y2="92" stroke="${!isOn ? 'var(--trace-off)' : 'var(--ink-primary)'}" stroke-width="2.2"/>
        <text x="148" y="108" text-anchor="end" class="lbl" style="fill:${!isOn ? 'var(--trace-off)' : 'var(--ink-muted)'}">D</text>
        <line x1="168" y1="114" x2="168" y2="160" class="${!isOn ? 'wire-off' : 'wire'}"/>

        <path d="M 196 48 Q 206 28 216 48 Q 226 28 236 48 Q 246 28 256 48 Q 266 28 276 48" class="${isOn ? 'wire-on' : 'wire-off'}"/>
        <text x="236" y="24" text-anchor="middle" class="lbl">電感 L</text>
        <text x="244" y="69" text-anchor="middle" class="${isOn ? 'lbl-ok' : 'lbl-warn'}" font-size="11.5">${isOn ? '+ V_L = V_in − V_out −' : '− V_L = −V_out +'}</text>

        <line x1="276" y1="48" x2="408" y2="48" class="${isOn ? 'wire-on' : 'wire-off'}"/>
        <circle cx="326" cy="48" r="3.5" class="node-dot"/>
        <text x="416" y="52" class="lbl">V<tspan dy="2" font-size="10">out</tspan></text>

        <line x1="326" y1="48" x2="326" y2="96" class="wire"/>
        <line x1="312" y1="96" x2="340" y2="96" class="wire"/>
        <line x1="312" y1="106" x2="340" y2="106" class="wire"/>
        <text x="346" y="106" class="lbl">C</text>
        <line x1="326" y1="106" x2="326" y2="160" class="wire"/>

        <line x1="394" y1="48" x2="394" y2="78" class="${isOn ? 'wire-on' : 'wire-off'}"/>
        <rect x="384" y="78" width="20" height="48" rx="2" class="comp-fill"/>
        <text x="412" y="106" class="lbl">R<tspan dy="2" font-size="10">L</tspan></text>
        <line x1="394" y1="126" x2="394" y2="160" class="${isOn ? 'wire-on' : 'wire-off'}"/>

        <line x1="48" y1="123" x2="48" y2="160" class="${isOn ? 'wire-on' : 'wire'}"/>
        <line x1="48" y1="160" x2="168" y2="160" class="${isOn ? 'wire-on' : 'wire'}"/>
        <line x1="168" y1="160" x2="394" y2="160" class="${isOn ? 'wire-on' : 'wire-off'}"/>
        <text x="242" y="184" text-anchor="middle" class="${isOn ? 'lbl-ok' : 'lbl-warn'}" font-size="12">
          ${isOn ? '電流路徑：V_in → MOS → L → 負載 → GND（L 儲能、i_L 上升）' : '續流路徑：GND → 二極體 D → L → 負載 → GND（L 釋能、i_L 下降）'}
        </text>
      `;
      document.getElementById('buck-state-desc').innerHTML = isOn
        ? '<strong style="color:var(--trace-on);">ON 階段（時間 D·T<sub>s</sub>）：</strong>MOS 導通，SW 點電位為 V<sub>in</sub>，二極體反偏截止。電感跨壓 <code>V<sub>L</sub> = V<sub>in</sub> − V<sub>out</sub> &gt; 0</code>，電流線性上升並將能量儲存在磁場中。'
        : '<strong style="color:var(--trace-off);">OFF 階段（時間 (1−D)·T<sub>s</sub>）：</strong>MOS 斷開，電感電流不可突變，左端極性反轉拉低使二極體正偏導通續流（Freewheeling）。電感跨壓 <code>V<sub>L</sub> = −V<sub>out</sub> &lt; 0</code>，電流線性下降釋放能量給負載。';
    }

    function drawBuckWave() {
      const vin = parseFloat(document.getElementById('buck-vin').value) || 48;
      const L_uH = parseFloat(document.getElementById('buck-l').value) || 22;
      const fsw_kHz = parseFloat(document.getElementById('buck-fsw').value) || 200;
      const dPct = parseFloat(document.getElementById('buck-d').value) || 25;
      const D = dPct / 100;
      const vout = vin * D;

      document.getElementById('buck-d-lbl').textContent = `${dPct}%`;
      document.getElementById('buck-readout').textContent = `V_out = ${D.toFixed(2)} × ${vin}V = ${vout.toFixed(1)} V`;

      const deltaIL = (L_uH > 0 && fsw_kHz > 0)
        ? ((vin - vout) * D) / ((L_uH * 1e-6) * (fsw_kHz * 1e3))
        : 0;

      document.getElementById('buck-ripple-out').innerHTML = `
        電感漣波電流 ΔI<sub>L</sub> = (V<sub>in</sub> − V<sub>out</sub>)·D / (L·f<sub>sw</sub>) = <span class="readout-ok">${deltaIL.toFixed(2)} A<sub>pp</sub></span>
        &nbsp;｜&nbsp; 臨界連續電流 I<sub>crit</sub> = <strong>${(deltaIL / 2).toFixed(2)} A</strong>
      `;

      const x0 = 56, T = 175, onW = T * D;
      let pwmPts = `${x0},46 `;
      let ilPts = `${x0},152 `;
      for (let k = 0; k < 2; k++) {
        const sx = x0 + k * T;
        pwmPts += `${sx},18 ${sx + onW},18 ${sx + onW},46 ${sx + T},46 `;
        ilPts += `${sx + onW},122 ${sx + T},152 `;
      }

      document.getElementById('buck-wave').innerHTML = `
        <text x="10" y="34" class="lbl-accent">V<tspan dy="2" font-size="10">SW</tspan></text>
        <text x="10" y="76" class="lbl-warn">V<tspan dy="2" font-size="10">out</tspan></text>
        <text x="10" y="139" class="lbl-ok">i<tspan dy="2" font-size="10">L</tspan></text>

        <line x1="${x0}" y1="46" x2="412" y2="46" stroke="var(--border-subtle)"/>
        <polyline points="${pwmPts}" class="wire-accent"/>
        <text x="${(x0 + onW / 2).toFixed(1)}" y="13" text-anchor="middle" class="lbl-sub">D·T<tspan dy="2" font-size="9">s</tspan></text>
        <text x="${(x0 + onW + (T - onW) / 2).toFixed(1)}" y="13" text-anchor="middle" class="lbl-sub">(1−D)·T<tspan dy="2" font-size="9">s</tspan></text>

        <line x1="${x0}" y1="74" x2="412" y2="74" stroke="var(--trace-off)" stroke-width="2.5"/>
        <text x="410" y="68" text-anchor="end" class="lbl-warn">平均輸出 = ${vout.toFixed(1)} V</text>

        <line x1="${x0}" y1="166" x2="412" y2="166" stroke="var(--border-subtle)"/>
        <text x="48" y="169" text-anchor="end" class="lbl-sub">0 A</text>
        <line x1="${x0}" y1="137" x2="412" y2="137" class="wire-muted"/>
        <polyline points="${ilPts}" class="wire-on"/>
        <text x="410" y="112" text-anchor="end" class="lbl-sub">平均 I<tspan dy="2" font-size="9">out</tspan> (ΔI<tspan dy="2" font-size="9">L</tspan> = ${deltaIL.toFixed(2)} A)</text>

        <line x1="${(x0 + onW).toFixed(1)}" y1="18" x2="${(x0 + onW).toFixed(1)}" y2="166" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
        <line x1="${x0 + T}" y1="18" x2="${x0 + T}" y2="166" stroke="var(--border-subtle)" stroke-dasharray="3 3"/>
      `;
    }

    document.querySelectorAll('[data-buck]').forEach(btn => {
      btn.addEventListener('click', () => setBuckState(btn.getAttribute('data-buck')));
    });
    ['buck-vin', 'buck-l', 'buck-fsw', 'buck-d'].forEach(id => {
      document.getElementById(id).addEventListener('input', drawBuckWave);
    });

    setBuckState(state.buckState);
    drawBuckWave();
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
