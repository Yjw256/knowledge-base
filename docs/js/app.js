/* ============================================================
   我的知识库 · 前端应用（原生 JS，无构建）
   数据来源：data/entries.js、data/books.js、data/ai.js（tools/build.ps1 生成）
   ============================================================ */
(function () {
  'use strict';

  const ENTRIES = Array.isArray(window.DB_ENTRIES) ? window.DB_ENTRIES : [];
  const BOOKS = Array.isArray(window.DB_BOOKS) ? window.DB_BOOKS : [];
  const FILES = Array.isArray(window.DB_FILES) ? window.DB_FILES : [];
  const AI = window.DB_AI || { version: 0, updated: '', text: '' };
  const INTERVALS = [1, 2, 4, 7, 15, 30];
  const STATUSES = ['未掌握', '复习中', '已掌握'];
  const TYPES = ['题目', '知识卡', '笔记', '实验记录', '项目'];

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* ---------------- 本地状态（掌握状态 + 复习记录） ---------------- */
  const LS_KEY = 'kb_state_v1';
  function loadState() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        return { status: o.status || {}, reviews: o.reviews || {} };
      }
    } catch (e) { /* 本地存储不可用时退回内存态 */ }
    return { status: {}, reviews: {} };
  }
  const state = loadState();
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  const statusClass = (s) => ({ '未掌握': 'todo', '复习中': 'doing', '已掌握': 'done' }[s] || 'todo');
  const typeClass = (t) => ({ '题目': 'q', '知识卡': 'k', '笔记': 'n', '实验记录': 'e', '项目': 'p' }[t] || 'other');
  const effStatus = (e) => state.status[e.id] || e.status || '未掌握';

  /* ---------------- 日期 ---------------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function todayStr() {
    const d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function addDays(dateStr, n) {
    const p = String(dateStr || todayStr()).split('-').map(Number);
    const dt = new Date(p[0], (p[1] || 1) - 1, (p[2] || 1) + n);
    return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
  }
  function diffDays(a, b) {
    const da = new Date(a + 'T00:00:00');
    const db = new Date(b + 'T00:00:00');
    return Math.round((db - da) / 86400000);
  }

  /* ---------------- Markdown + 公式 ---------------- */
  function renderMarkdown(md) {
    const src = String(md == null ? '' : md);
    if (!window.marked) return '<pre>' + esc(src) + '</pre>';
    const store = [];
    const tok = (tex, display) => {
      store.push({ tex: tex, display: display });
      return '\u0001' + (store.length - 1) + '\u0001';
    };
    let s = src;
    // 先把公式换成占位符，避免 Markdown 把 _ * \ 等符号当成语法
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, g) => tok(g.trim(), true));
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (m, g) => tok(g.trim(), true));
    s = s.replace(/\$([^$\n]+?)\$/g, (m, g) => tok(g.trim(), false));
    s = s.replace(/\\\((.+?)\\\)/g, (m, g) => tok(g.trim(), false));
    let html = window.marked.parse(s, { gfm: true, breaks: true });
    const escTex = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(/\u0001(\d+)\u0001/g, (m, i) => {
      const t = store[Number(i)];
      if (!t) return '';
      // 公式文本里可能有 < > &（比如 1<2、矩阵 &、\le），还原成 HTML 文本前要先转义，
      // 否则会被 innerHTML 当成标签解析；MathJax 读的是解码后的 DOM 文本，不受影响
      return t.display ? '\\[' + escTex(t.tex) + '\\]' : '\\(' + escTex(t.tex) + '\\)';
    });
    return html;
  }

  function typeset(el) {
    if (!window.MathJax || !window.MathJax.typesetPromise) return;
    const run = () => { window.MathJax.typesetPromise([el]).catch(() => {}); };
    if (window.MathJax.startup && window.MathJax.startup.promise) {
      window.MathJax.startup.promise.then(run);
    } else {
      run();
    }
  }

  /* ---------------- 路由工具 ---------------- */
  function parseHash() {
    let h = location.hash || '#/';
    h = h.replace(/^#/, '');
    if (!h.startsWith('/')) h = '/' + h;
    const qi = h.indexOf('?');
    const path = qi >= 0 ? h.slice(0, qi) : h;
    const params = new URLSearchParams(qi >= 0 ? h.slice(qi + 1) : '');
    return { path: path || '/', params: params };
  }
  function hashWith(path, obj) {
    const q = new URLSearchParams();
    Object.keys(obj || {}).forEach((k) => {
      const v = obj[k];
      if (v !== '' && v != null) q.set(k, v);
    });
    const qs = q.toString();
    return '#' + path + (qs ? '?' + qs : '');
  }
  function go(hash) {
    if (location.hash === hash) render();
    else location.hash = hash;
  }
  function updateRoute(patch) {
    const r = parseHash();
    const q = new URLSearchParams(r.params.toString());
    Object.keys(patch).forEach((k) => {
      const v = patch[k];
      if (v === '' || v == null) q.delete(k);
      else q.set(k, v);
    });
    const qs = q.toString();
    go('#' + r.path + (qs ? '?' + qs : ''));
  }

  /* ---------------- 筛选 / 统计 ---------------- */
  function filteredEntries(f) {
    const q = (f.q || '').trim().toLowerCase();
    return ENTRIES.filter((e) => {
      if (f.domain && e.domain !== f.domain) return false;
      if (f.subject && e.subject !== f.subject) return false;
      if (f.chapter && !String(e.chapter || '').includes(f.chapter)) return false;
      if (f.type && e.type !== f.type) return false;
      if (f.status && effStatus(e) !== f.status) return false;
      if (f.tag && !(e.tags || []).includes(f.tag)) return false;
      if (f.weak && !(e.weaknesses || []).some((w) => w === f.weak)) return false;
      if (q) {
        const hay = [e.title, e.summary, e.subject, e.chapter, e.weaknesses || [], e.tags || [], e.body]
          .join('\n').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  const SUBJECT_META = {
    '高等数学': { title: '考研数学', subtitle: '高等数学', category: '考研数学', stamp: '数', desc: '极限 · 微分 · 积分 · 级数' },
    '高频电子线路': { title: '高频电子线路', subtitle: '高频', category: '专业课', stamp: '频', desc: '选频网络 · 功放 · 调制解调' },
    '自动控制原理': { title: '自动控制原理', subtitle: '自控', category: '专业课', stamp: '控', desc: '时域 · 根轨迹 · 频域 · 校正' },
    '模拟电子技术': { title: '模拟电子技术', subtitle: '模电', category: '专业课', stamp: '模', desc: '二极管 · 三极管 · 放大电路' },
    '数字电子技术': { title: '数字电子技术', subtitle: '数电', category: '专业课', stamp: '数', desc: '逻辑门 · 组合逻辑 · 时序逻辑' },
    '微机原理与接口技术': { title: '微机原理与接口技术', subtitle: '微机原理', category: '专业课', stamp: '微', desc: '8086 · 汇编 · 存储器 · 接口' }
  };

  function subjectOf(e) { return String((e && (e.subject || e.domain)) || '未分类'); }

  function subjectMeta(subject, domain) {
    if (SUBJECT_META[subject]) return SUBJECT_META[subject];
    const name = String(subject || '未分类');
    return {
      title: name,
      subtitle: domain && domain !== name ? domain : '',
      category: domain || '学习领域',
      stamp: name.slice(0, 1),
      desc: '这一科目的题目、知识卡与笔记'
    };
  }

  function subjectGroups() {
    const map = new Map();
    ENTRIES.forEach((e) => {
      const key = subjectOf(e);
      if (!map.has(key)) map.set(key, { subject: key, domain: '', entries: [], latest: '' });
      const g = map.get(key);
      g.entries.push(e);
      if (!g.domain && e.domain) g.domain = e.domain;
      if (String(e.date || '') > g.latest) g.latest = String(e.date || '');
    });
    const known = Object.keys(SUBJECT_META);
    const catRank = (c) => (c === '考研数学' ? 0 : (c === '专业课' ? 1 : 2));
    const groups = Array.from(map.values()).map((g) => Object.assign({}, g, { meta: subjectMeta(g.subject, g.domain) }));
    groups.sort((a, b) => {
      const ca = catRank(a.meta.category), cb = catRank(b.meta.category);
      if (ca !== cb) return ca - cb;
      const ia = known.indexOf(a.subject), ib = known.indexOf(b.subject);
      if (ia !== ib) return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
      return String(b.latest).localeCompare(String(a.latest)) || a.subject.localeCompare(b.subject, 'zh');
    });
    return groups;
  }

  function weakStats(list) {
    const map = new Map();
    (list || ENTRIES).forEach((e) => {
      (e.weaknesses || []).forEach((w) => {
        if (!map.has(w)) map.set(w, []);
        map.get(w).push(e.id);
      });
    });
    return Array.from(map.entries())
      .map(([text, ids]) => ({ text: text, ids: ids, count: ids.length }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh'));
  }

  function weakGroups() {
    const bySubject = new Map();
    ENTRIES.forEach((e) => {
      const s = subjectOf(e);
      if (!bySubject.has(s)) bySubject.set(s, []);
      bySubject.get(s).push(e);
    });
    const groups = [];
    bySubject.forEach((list, subject) => {
      const stats = weakStats(list);
      if (!stats.length) return;
      const meta = subjectMeta(subject, list[0].domain || '');
      groups.push({
        subject: subject,
        meta: meta,
        stats: stats,
        total: stats.reduce((sum, w) => sum + w.count, 0)
      });
    });
    groups.sort((a, b) => b.total - a.total || a.meta.title.localeCompare(b.meta.title, 'zh'));
    return groups;
  }

  function weakRow(w, i, max, subject) {
    const params = subject ? { subject: subject, weak: w.text } : { weak: w.text };
    return '<a class="weak-row" href="' + hashWith('/entries', params) + '">' +
      '<span class="weak-rank">' + (i + 1) + '</span>' +
      '<span class="weak-main"><span class="weak-text">' + esc(w.text) + '</span>' +
      '<span class="weak-bar"><i style="width:' + Math.max(6, Math.round(w.count / max * 100)) + '%"></i></span></span>' +
      '<span class="weak-count">' + w.count + ' 题</span></a>';
  }

  function entryCard(e, i) {
    const st = effStatus(e);
    const meta = subjectMeta(subjectOf(e), e.domain);
    const tags = (e.tags || []).slice(0, 4).map((t) => '<span class="tag">' + esc(t) + '</span>').join('');
    const pal = ((Number(i) || 0) % 6) + 1;
    return '<a class="entry-card pal-' + pal + '" href="#/entry/' + encodeURIComponent(e.id) + '">' +
      '<span class="entry-tape" aria-hidden="true"></span>' +
      '<div class="entry-card-top">' +
        '<span class="entry-stamp">' + esc(meta.stamp) + '</span>' +
        '<span class="entry-subject">' + esc(meta.title) + '</span>' +
        '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="status-pill st-' + statusClass(st) + '">' + esc(st) + '</span>' +
      '</div>' +
      '<h3>' + esc(e.title) + '</h3>' +
      '<p class="entry-summary">' + esc(e.summary || '') + '</p>' +
      '<div class="entry-tags">' + tags + '</div>' +
      '<div class="entry-card-foot">' +
        '<span class="entry-date">' + esc(e.date || '') + '</span>' +
        '<span class="entry-open">翻开卡片 <i>→</i></span>' +
      '</div>' +
      '</a>';
  }

  /* ---------------- 首页 ---------------- */
  function subjectCard(g, i) {
    const meta = g.meta;
    return '<a class="subject-card card pal-' + ((i % 6) + 1) + '" href="' + hashWith('/entries', { subject: g.subject }) + '">' +
      '<span class="subject-top"><span class="subject-stamp">' + esc(meta.stamp) + '</span>' +
      '<span class="subject-cat">' + esc(meta.category) + '</span></span>' +
      '<span class="subject-title">' + esc(meta.title) + '</span>' +
      (meta.subtitle ? '<span class="subject-sub">' + esc(meta.subtitle) + '</span>' : '') +
      '<span class="subject-desc">' + esc(meta.desc || '点击查看这一科目的全部内容') + '</span>' +
      '<span class="subject-foot"><span>' + (g.latest ? '最近更新 ' + esc(g.latest) : '等待第一条记录') + '</span>' +
      '<span class="subject-go">进入 →</span></span></a>';
  }

  function viewHome() {
    const today = todayStr();
    const groups = subjectGroups();
    const wGroups = weakGroups();
    const reviewRows = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }));
    const todayRows = sortTodayRows(reviewRows.filter((r) => r.info.next <= today || (r.info.doneToday && r.info.wasDueToday)));
    const pendingRows = todayRows.filter((r) => !r.info.doneToday);
    const doneRows = todayRows.filter((r) => r.info.doneToday);
    const pendingCount = pendingRows.length;
    const recent = ENTRIES.slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.id).localeCompare(String(a.id)))
      .slice(0, 5);
    const now = new Date();
    const dateText = now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
    const hour = now.getHours();
    const greet = hour < 6 ? '夜深了，学完这一页就休息吧' : (hour < 12 ? '早上好，今天也来学一点' : (hour < 18 ? '下午好，继续慢慢积累' : '晚上好，来给今天收个尾'));
    const activeRounds = todayRows.map((r) => r.info.round);
    const reviewCta = pendingCount
      ? '开始今日复习（' + pendingCount + '）'
      : (todayRows.length ? '查看今日复习' : '开始今日复习');

    let html = '';
    html += '<section class="hero-journal">' +
      '<div class="hero-journal-main">' +
        '<div class="hero-date">' + esc(dateText) + ' · 学习手帐</div>' +
        '<h1>' + esc(greet) + '</h1>' +
        '<p class="hero-lead">把高数、专业课和每一次实验都收进这本手帐里；按艾宾浩斯节奏回看，薄弱点一处一处补。</p>' +
        '<div class="hero-actions">' +
          '<a class="btn btn-primary" href="#/review">' + esc(reviewCta) + '</a>' +
          '<a class="btn btn-paper" href="#/entries">浏览学习卡片</a>' +
          '<a class="btn btn-paper" href="#/files">复习讲义</a>' +
        '</div>' +
      '</div>' +
      '<div class="hero-journal-note"><span class="note-tape"></span><span class="note-kicker">今日待复习</span>' +
        '<strong>' + pendingCount + '</strong><span class="note-unit">项待复习</span>' +
        '<span class="note-sub">' + (pendingCount ? '按遗忘曲线及时回看' : (todayRows.length ? '今日已完成 ' + doneRows.length + ' 项' : '今天已经清空啦')) + '</span></div>' +
    '</section>';

    html += '<section class="section"><div class="section-head"><div><h2>学习科目</h2>' +
      '<p class="section-desc">按具体科目归档，点进去就是这一科的全部内容</p></div>' +
      '<a class="more" href="#/entries">全部学习卡片 →</a></div>';
    if (!groups.length) {
      html += '<div class="empty">还没有学习卡片。把题目或笔记发给我，或按 AI_PROTOCOL.md 在 content 下新建 .md 文件。</div>';
    } else {
      html += '<div class="subject-grid">' + groups.map(subjectCard).join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><div><h2>今日待复习</h2>' +
      '<p class="section-desc">艾宾浩斯遗忘曲线：学完后第 1 / 2 / 4 / 7 / 15 / 30 天各回看一次；点「已复习」划掉，再点可撤销</p></div>' +
      '<a class="more" href="#/review">完整复习计划 →</a></div>' +
      '<div class="review-board card">' + stageStrip(activeRounds) +
      (todayRows.length
        ? (doneRows.length && !pendingCount ? '<div class="today-done-tip">今天的复习都划掉啦，点「撤销」可以恢复。</div>' : '') +
          '<div class="review-list today-review-list">' + todayRows.map((r) => reviewRow(r, today)).join('') + '</div>'
        : '<div class="empty-inline">今天没有到期的学习卡片，去学点新东西吧。</div>') +
      '</div></section>';

    html += '<section class="section"><div class="section-head"><div><h2>薄弱知识点</h2>' +
      '<p class="section-desc">按科目分开看，哪一块不稳就补哪一块</p></div>' +
      '<a class="more" href="#/weak">全部薄弱点 →</a></div>';
    if (!wGroups.length) {
      html += '<div class="empty">题目正文里写了「## 薄弱点」小节后，这里会自动按科目汇总。</div>';
    } else {
      html += '<div class="weak-groups">' + wGroups.map((g, gi) => {
        const maxW = Math.max(...g.stats.map((w) => w.count));
        return '<div class="weak-group card pal-' + ((gi % 6) + 1) + '">' +
          '<div class="weak-group-head"><div class="weak-group-title">' +
          '<span class="subject-stamp small">' + esc(g.meta.stamp) + '</span>' +
          '<div><b>' + esc(g.meta.title) + '</b><span>' + esc(g.meta.subtitle || g.meta.category) + '</span></div></div>' +
          '<a href="' + hashWith('/weak', { subject: g.subject }) + '">查看本科目 →</a></div>' +
          '<div class="weak-list">' + g.stats.slice(0, 3).map((w, i) => weakRow(w, i, maxW, g.subject)).join('') + '</div>' +
          (g.stats.length > 3 ? '<div class="weak-more">还有 ' + (g.stats.length - 3) + ' 条薄弱点，点上方查看全部</div>' : '') +
          '</div>';
      }).join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><div><h2>最近更新</h2>' +
      '<p class="section-desc">最近收进手帐的几张卡片，点开就能接着看</p></div>' +
      '<a class="more" href="#/entries">全部学习卡片 →</a></div>';
    if (!recent.length) html += '<div class="empty">暂无学习卡片</div>';
    else {
      html += '<div class="recent-grid">' + recent.map((e, i) => {
        const meta = subjectMeta(subjectOf(e), e.domain);
        return '<a class="recent-card card pal-' + ((i % 6) + 1) + '" href="#/entry/' + encodeURIComponent(e.id) + '">' +
          '<span class="recent-tape" aria-hidden="true"></span>' +
          '<span class="recent-top"><span class="recent-date">' + esc(e.date || '') + '</span>' +
          '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span></span>' +
          '<span class="recent-title">' + esc(e.title) + '</span>' +
          '<span class="recent-foot"><span class="recent-subject"><span class="recent-dot"></span>' + esc(meta.title) + '</span>' +
          '<span class="recent-go">翻开看看 <i>→</i></span></span></a>';
      }).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  /* ---------------- 学习卡片列表 ---------------- */
  function selHtml(name, label, values, current) {
    let h = '<select data-filter="' + esc(name) + '" aria-label="' + esc(label) + '"><option value="">' + esc(label) + '：全部</option>';
    values.forEach((v) => {
      h += '<option value="' + esc(v) + '"' + (v === current ? ' selected' : '') + '>' + esc(v) + '</option>';
    });
    return h + '</select>';
  }

  function viewEntries(params) {
    const cur = {};
    params.forEach((v, k) => { cur[k] = v; });
    const f = {
      domain: cur.domain || '', subject: cur.subject || '', chapter: cur.chapter || '', type: cur.type || '',
      status: cur.status || '', tag: cur.tag || '', weak: cur.weak || '', q: (cur.q || '').trim()
    };
    const list = filteredEntries(f);
    const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
    const domains = uniq(ENTRIES.map((e) => e.domain));
    const subjects = uniq(ENTRIES.filter((e) => !f.domain || e.domain === f.domain).map((e) => e.subject));
    const chapters = uniq(ENTRIES.filter((e) => (!f.domain || e.domain === f.domain) && (!f.subject || e.subject === f.subject)).map((e) => e.chapter));

    let html = '<div class="page-head cards-head">' +
      '<span class="cards-head-mark" aria-hidden="true">卡</span>' +
      '<div><h1>学习卡片</h1><p class="page-sub">把每一道题、每一张知识卡收进手帐 · 共 ' + ENTRIES.length + ' 张卡片，当前筛选出 ' + list.length + ' 张</p></div></div>';

    html += '<form class="card toolbar" data-route-form="q">' +
      '<div class="toolbar-row toolbar-search">' +
        '<span class="toolbar-ico" aria-hidden="true">🔍</span>' +
        '<input type="search" name="q" value="' + esc(f.q) + '" placeholder="在标题、标签、正文中搜索…" />' +
        '<button class="btn btn-primary" type="submit">搜索</button>' +
      '</div>' +
      '<div class="toolbar-filters">' +
        selHtml('domain', '领域', domains, f.domain) +
        selHtml('subject', '学科', subjects, f.subject) +
        selHtml('chapter', '章节', chapters, f.chapter) +
        selHtml('type', '类型', TYPES, f.type) +
        selHtml('status', '状态', STATUSES, f.status) +
        (Object.values(f).some((v) => v) ? '<a class="btn btn-ghost btn-sm" href="#/entries">清除筛选</a>' : '') +
      '</div>' +
      '</form>';

    let chips = '';
    [['weak', '薄弱点', f.weak], ['tag', '标签', f.tag], ['chapter', '章节', f.chapter], ['q', '搜索', f.q]].forEach(([k, label, v]) => {
      if (v) {
        const nxt = Object.assign({}, cur);
        delete nxt[k];
        chips += '<span class="filter-chip">' + label + '：' + esc(v) + ' <a href="' + hashWith('/entries', nxt) + '" aria-label="移除筛选">×</a></span>';
      }
    });
    if (chips) html += '<div class="filter-chips">' + chips + '</div>';

    const tagCount = {};
    ENTRIES.forEach((e) => (e.tags || []).forEach((t) => { tagCount[t] = (tagCount[t] || 0) + 1; }));
    const tags = Object.keys(tagCount).sort((a, b) => tagCount[b] - tagCount[a]);
    if (tags.length) {
      html += '<div class="tag-cloud"><span>标签：</span>' + tags.slice(0, 16).map((t) => {
        const on = f.tag === t;
        const nxt = Object.assign({}, cur);
        if (on) delete nxt.tag; else nxt.tag = t;
        return '<a class="' + (on ? 'on' : '') + '" href="' + hashWith('/entries', nxt) + '">' + esc(t) + ' <em>' + tagCount[t] + '</em></a>';
      }).join('') + '</div>';
    }

    html += '<div class="entry-list">' + (list.length
      ? list.map((e, i) => entryCard(e, i)).join('')
      : '<div class="empty">没有找到符合条件的学习卡片。<br><small>试试清除筛选，或换一个关键词。</small></div>') + '</div>';
    return html;
  }

  /* ---------------- 学习卡片详情 ---------------- */
  function viewEntry(id) {
    const e = ENTRIES.find((x) => x.id === id);
    if (!e) return notFound('找不到这条内容（id: ' + id + '）');
    const st = effStatus(e);
    const rev = state.reviews[e.id];
    const doneToday = !!(rev && rev.doneOn === todayStr());
    const revText = rev
      ? (doneToday ? '今天已复习 · 下次回看 ' + rev.next + '（再点「撤销」可恢复）' : '上次复习 ' + rev.last + ' · 下次回看 ' + rev.next)
      : ('录入于 ' + (e.date || '') + ' · 尚未复习');
    const imgs = (e.images || []).map((img) =>
      '<figure class="entry-figure"><img class="entry-img" src="' + esc(img) + '" alt="' + esc(e.title) + ' 配图" data-zoom loading="lazy" /></figure>').join('');

    let html = '<a class="back-link" href="#/entries">← 返回学习卡片</a>';
    html += '<article class="entry-detail card">';
    html += '<header class="entry-head"><div class="entry-card-top">' +
      '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
      '<span class="crumb">' + esc(e.domain) + (e.subject ? ' · ' + esc(e.subject) : '') + '</span>' +
      '<span class="status-pill st-' + statusClass(st) + '">' + esc(st) + '</span></div>';
    html += '<h1>' + esc(e.title) + '</h1>';
    html += '<div class="entry-meta">' +
      (e.chapter ? '<span>📖 ' + esc(e.chapter) + '</span>' : '') +
      (e.source ? '<span>来源：' + esc(e.source) + '</span>' : '') +
      (e.date ? '<span>录入：' + esc(e.date) + '</span>' : '') +
      (e.tags || []).map((t) => '<span class="tag">' + esc(t) + '</span>').join('') +
      '</div>';
    html += '<div class="entry-actions"><div class="status-group">' +
      STATUSES.map((s) => '<button type="button" class="chip-btn st-' + statusClass(s) + (s === st ? ' active' : '') + '" data-set-status="' + s + '" data-id="' + esc(e.id) + '">' + s + '</button>').join('') +
      '</div>' +
      reviewButtonHtml(e, false) +
      '<button type="button" class="btn" data-toggle-raw>查看原文 .md</button></div>';
    html += '<div class="review-info">' + esc(revText) + ' · 文件：' + esc(e.file || '') + '</div></header>';
    html += imgs;
    html += '<div class="prose">' + renderMarkdown(e.body) + '</div>';
    if (e.raw) html += '<pre id="raw-box" class="raw-md" hidden>' + esc(e.raw) + '</pre>';
    html += '</article>';
    return html;
  }

  /* ---------------- 薄弱点中心 ---------------- */
  function viewWeak(params) {
    const selected = (params && params.get('subject')) || '';
    const groups = weakGroups();
    let html = '<div class="page-head"><h1>薄弱点中心</h1><p class="page-sub">按科目分类汇总每道题「## 薄弱点」里写过的问题；点一条查看相关题目。</p></div>';
    if (!groups.length) return html + '<div class="empty">还没有薄弱点记录。<br>题目正文写了「## 薄弱点」小节后会自动出现在这里。</div>';

    let chips = '<div class="group-chips"><a class="chip-btn' + (!selected ? ' active' : '') + '" href="#/weak">全部</a>';
    groups.forEach((g) => {
      chips += '<a class="chip-btn' + (selected === g.subject ? ' active' : '') + '" href="' + hashWith('/weak', { subject: g.subject }) + '">' +
        esc(g.meta.title) + ' <em>' + g.stats.length + '</em></a>';
    });
    chips += '</div>';
    html += chips;

    const list = selected ? groups.filter((g) => g.subject === selected) : groups;
    if (!list.length) return html + '<div class="empty">这个科目还没有薄弱点记录。</div>';
    html += '<div class="weak-groups">' + list.map((g, gi) => {
      const maxW = Math.max(...g.stats.map((w) => w.count));
      return '<section class="weak-group card pal-' + ((gi % 6) + 1) + '">' +
        '<div class="weak-group-head"><div class="weak-group-title">' +
        '<span class="subject-stamp small">' + esc(g.meta.stamp) + '</span>' +
        '<div><b>' + esc(g.meta.title) + '</b><span>' + esc(g.meta.subtitle || g.meta.category) + ' · ' + esc(String(g.meta.category)) + '</span></div></div>' +
        '<span class="weak-group-total">' + g.stats.length + ' 类薄弱点</span></div>' +
        '<div class="weak-list">' + g.stats.map((w, i) => weakRow(w, i, maxW, g.subject)).join('') + '</div></section>';
    }).join('') + '</div>';
    return html;
  }

  /* ---------------- 知识导图（SVG） ---------------- */
  const GAOSHU_CHAPTERS = [
    ['第一章', '函数 极限 连续'],
    ['第二章', '一元函数微分学'],
    ['第三章', '一元函数积分学'],
    ['第四章', '常微分方程'],
    ['第五章', '多元函数微分学'],
    ['第六章', '二重积分'],
    ['第七章', '无穷级数'],
    ['第八章', '向量代数与空间解析几何'],
    ['第九章', '多元积分学及其应用']
  ];

  function svgMap(rootLabel, nodes) {
    const W = 1000, rowH = 58, pad = 24;
    const n = Math.max(1, nodes.length);
    const H = Math.max(260, n * rowH + pad * 2);
    const cy = H / 2;
    const max = Math.max(1, ...nodes.map((x) => x.count));
    const rootW = 200, rootH = 64, rootX = 20, nodeX = 360, nodeW = 600, nodeH = 40;
    const parts = [];
    parts.push('<rect x="' + rootX + '" y="' + (cy - rootH / 2) + '" width="' + rootW + '" height="' + rootH + '" rx="14" class="map-root"></rect>');
    parts.push('<text x="' + (rootX + rootW / 2) + '" y="' + (cy + 5) + '" text-anchor="middle" class="map-root-text">' + esc(rootLabel) + '</text>');
    const top = (H - n * rowH) / 2;
    nodes.forEach((nd, i) => {
      const y = top + i * rowH + rowH / 2;
      const heat = nd.count === 0 ? 0 : Math.min(4, Math.ceil(nd.count / max * 4));
      const light = heat >= 3 ? ' light' : '';
      const midX = (rootX + rootW + nodeX) / 2;
      parts.push('<path d="M ' + (rootX + rootW) + ' ' + cy + ' C ' + midX + ' ' + cy + ', ' + midX + ' ' + y + ', ' + nodeX + ' ' + y + '" class="map-link"></path>');
      parts.push('<a href="' + esc(nd.href) + '">' +
        '<rect x="' + nodeX + '" y="' + (y - nodeH / 2) + '" width="' + nodeW + '" height="' + nodeH + '" rx="10" class="map-node heat-' + heat + '"></rect>' +
        '<text x="' + (nodeX + 14) + '" y="' + (y + 5) + '" class="map-label' + light + '">' + esc(nd.label) + '</text>' +
        '<text x="' + (nodeX + nodeW - 14) + '" y="' + (y + 5) + '" text-anchor="end" class="map-count' + light + '">' + nd.count + '</text>' +
        '</a>');
    });
    return '<svg class="map-svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + esc(rootLabel) + '">' + parts.join('') + '</svg>';
  }

  function viewMap() {
    const sm = {};
    ENTRIES.forEach((e) => {
      const s = subjectOf(e);
      sm[s] = (sm[s] || 0) + 1;
    });
    const subjectOrder = Object.keys(SUBJECT_META);
    const subjectNodes = Object.keys(sm)
      .sort((a, b) => {
        const ia = subjectOrder.indexOf(a), ib = subjectOrder.indexOf(b);
        return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b, 'zh');
      })
      .map((s) => ({ label: subjectMeta(s, '').title, count: sm[s], href: hashWith('/entries', { subject: s }) }));
    const chapterNodes = GAOSHU_CHAPTERS.map(([no, name]) => {
      const count = ENTRIES.filter((e) => String(e.chapter || '').includes(no) || String(e.chapter || '').includes(name)).length;
      return { label: no + ' ' + name, count: count, href: hashWith('/entries', { chapter: no }) };
    });
    let html = '<div class="page-head"><h1>知识导图</h1><p class="page-sub">节点的颜色越深 = 内容越多；点节点可以查看对应的学习卡片。</p></div>';
    html += '<div class="map-wrap"><h2>学习科目地图</h2><p class="map-tip">按具体科目展开（考研数学、各门专业课，以后新增的实验项目也会自动长出来）。</p>' +
      svgMap('我的知识库', subjectNodes) + '</div>';
    html += '<div class="map-wrap"><h2>高等数学 · 章节地图</h2><p class="map-tip">按课件章节：函数极限连续 → 一元微分 → 一元积分 → 常微分方程 → 多元微分 → 二重积分 → 无穷级数 → 空间解析几何 → 多元积分。</p>' +
      svgMap('高等数学', chapterNodes) + '</div>';
    html += '<p class="ai-hint">线代 / 概率 / 各门专业课的导图，等对应学习卡片多起来后再补。</p>';
    return html;
  }

  /* ---------------- 电子书库 ---------------- */
  const encodeBookPath = (rel) => String(rel || '').split('/').map(encodeURIComponent).join('/');

  function viewBooks(params) {
    const g = params.get('group') || '';
    const q = (params.get('q') || '').trim();
    const isLocal = location.protocol === 'file:';
    const groups = [];
    const groupCount = {};
    BOOKS.forEach((b) => {
      if (!groups.includes(b.group)) groups.push(b.group);
      groupCount[b.group] = (groupCount[b.group] || 0) + 1;
    });
    const list = BOOKS.filter((b) => (!g || b.group === g) && (!q || String(b.title).toLowerCase().includes(q.toLowerCase())));

    let html = '<div class="page-head"><h1>电子书库</h1><p class="page-sub">共 ' + BOOKS.length + ' 本 PDF · 点击书名用浏览器内置阅读器打开原书</p></div>';
    if (isLocal) html += '<div class="book-tip">📂 当前是<b>本地打开</b>：点书名会在新标签页打开本机的 PDF 原件（PDF 不进 Git 仓库）。</div>';
    else html += '<div class="book-tip offline">🌐 当前是<b>在线访问</b>（GitHub Pages）：' + BOOKS.length + ' 本 PDF 都在你电脑本地，没有上传到 GitHub，所以这里点不开。<br><b>在电脑上怎么打开：</b>双击 <code>D:\\Users\\Desktop\\高数\\打开本地版知识库.bat</code>（或直接双击 <code>docs\\index.html</code>），进「电子书库」点书名就能打开 PDF。</div>';

    html += '<form class="book-tools" data-route-form="q">' +
      '<input type="search" name="q" value="' + esc(q) + '" placeholder="搜索书名…" />' +
      '<button class="btn btn-primary" type="submit">搜索</button></form>';

    let chips = '<a class="chip-btn' + (!g ? ' active' : '') + '" href="' + hashWith('/books', { group: '', q: q }) + '">全部 <em>' + BOOKS.length + '</em></a>';
    groups.forEach((gr) => {
      chips += '<a class="chip-btn' + (g === gr ? ' active' : '') + '" href="' + hashWith('/books', { group: gr, q: q }) + '">' + esc(gr) + ' <em>' + groupCount[gr] + '</em></a>';
    });
    html += '<div class="group-chips">' + chips + '</div>';

    if (!list.length) {
      html += '<div class="empty">没有找到匹配的书。</div>';
    } else {
      html += '<div class="book-list">' + list.map((b) => {
        const size = b.sizeKB >= 1024 ? (b.sizeKB / 1024).toFixed(1) + ' MB' : b.sizeKB + ' KB';
        const main = '<span class="book-ico">' + (isLocal ? '📖' : '📕') + '</span>' +
          '<span class="book-main"><span class="book-title">' + esc(b.title) + '</span>' +
          '<span class="book-meta">' + esc(b.group) + ' · ' + size + '</span></span>';
        if (isLocal) {
          return '<a class="book-item" href="' + encodeBookPath(b.file) + '" target="_blank" rel="noopener">' + main + '<span class="book-open">打开 ↗</span></a>';
        }
        return '<div class="book-item disabled" data-local-book="1" role="button" tabindex="0" title="点击查看怎么打开本地 PDF">' + main + '<span class="local-only">仅本机</span></div>';
      }).join('') + '</div>';
    }
    return html;
  }

  /* ---------------- 复习讲义（Word 等文档） ---------------- */
  function viewFiles(params) {
    const g = params.get('group') || '';
    const q = (params.get('q') || '').trim();
    const groups = [];
    const groupCount = {};
    FILES.forEach((f) => {
      if (!groups.includes(f.group)) groups.push(f.group);
      groupCount[f.group] = (groupCount[f.group] || 0) + 1;
    });
    const list = FILES.filter((f) => (!g || f.group === g) &&
      (!q || (String(f.title) + ' ' + String(f.group)).toLowerCase().includes(q.toLowerCase())));

    let html = '<div class="page-head"><h1>复习讲义</h1><p class="page-sub">共 ' + FILES.length + ' 份 Word 讲义 · 点击标题直接在网页里打开，不用下载</p></div>';
    html += '<div class="book-tip">📄 点击讲义标题会在网页里直接打开预览（不用下载、不用 Word）。需要编辑或打印 Word 原件时，点每一项右侧的「下载 Word」按钮。</div>';

    html += '<form class="book-tools" data-route-form="q">' +
      '<input type="search" name="q" value="' + esc(q) + '" placeholder="搜索讲义标题…" />' +
      '<button class="btn btn-primary" type="submit">搜索</button></form>';

    let chips = '<a class="chip-btn' + (!g ? ' active' : '') + '" href="' + hashWith('/files', { group: '', q: q }) + '">全部 <em>' + FILES.length + '</em></a>';
    groups.forEach((gr) => {
      chips += '<a class="chip-btn' + (g === gr ? ' active' : '') + '" href="' + hashWith('/files', { group: gr, q: q }) + '">' + esc(gr) + ' <em>' + groupCount[gr] + '</em></a>';
    });
    html += '<div class="group-chips">' + chips + '</div>';

    if (!list.length) {
      html += '<div class="empty">没有找到匹配的讲义。</div>';
    } else {
      html += '<div class="book-list">' + list.map((f) => {
        const size = f.sizeKB >= 1024 ? (f.sizeKB / 1024).toFixed(1) + ' MB' : f.sizeKB + ' KB';
        const icon = f.preview ? '📖' : '📄';
        const meta = '<span class="book-main"><span class="book-title">' + esc(f.title) + '</span>' +
          '<span class="book-meta">' + esc(f.group) + ' · ' + esc(String(f.ext || 'docx').toUpperCase()) + ' · ' + size + ' · 更新 ' + esc(f.updated || '') + '</span></span>';
        if (f.preview) {
          return '<div class="book-row">' +
            '<a class="book-item" href="' + encodeBookPath(f.preview) + '" target="_blank" rel="noopener">' +
            '<span class="book-ico">' + icon + '</span>' + meta +
            '<span class="book-open">网页打开 ↗</span></a>' +
            '<a class="book-dl" href="' + encodeBookPath(f.file) + '" target="_blank" rel="noopener" title="下载 Word 原件">下载 Word</a></div>';
        }
        return '<a class="book-item" href="' + encodeBookPath(f.file) + '" target="_blank" rel="noopener">' +
          '<span class="book-ico">' + icon + '</span>' + meta +
          '<span class="book-open">打开 / 下载 ↗</span></a>';
      }).join('') + '</div>';
    }
    return html;
  }

  /* ---------------- 复习计划（艾宾浩斯遗忘曲线） ---------------- */
  function dueDateOf(e) {
    const rev = state.reviews[e.id];
    if (rev && rev.next) return rev.next;
    return addDays(e.date || todayStr(), INTERVALS[0]);
  }

  function reviewRoundInfo(e) {
    const rev = state.reviews[e.id];
    const today = todayStr();
    const step = rev && Number.isFinite(Number(rev.step))
      ? Math.max(0, Math.min(Number(rev.step), INTERVALS.length - 1))
      : 0;
    const doneToday = !!(rev && rev.doneOn === today);
    const prev = rev && rev.prev && typeof rev.prev === 'object' ? rev.prev : null;
    let wasDueToday = false;
    if (doneToday) {
      if (typeof rev.wasDue === 'boolean') wasDueToday = rev.wasDue;
      else if (prev && prev.next) wasDueToday = prev.next <= today;
      else wasDueToday = addDays(e.date || today, INTERVALS[0]) <= today;
    }
    let prevStep = step;
    if (doneToday) {
      prevStep = prev && Number.isFinite(Number(prev.step))
        ? Math.max(0, Math.min(Number(prev.step), INTERVALS.length - 1))
        : Math.max(0, step - 1);
    }
    const round = Math.min((doneToday ? prevStep : step) + 1, INTERVALS.length);
    const interval = INTERVALS[doneToday ? prevStep : step];
    const next = dueDateOf(e);
    const dueKey = doneToday ? ((prev && prev.next) || today) : next;
    return { rev: rev, step: step, round: round, interval: interval, next: next, doneToday: doneToday, wasDueToday: wasDueToday, dueKey: dueKey };
  }

  function sortTodayRows(rows) {
    return rows.slice().sort((a, b) =>
      String(a.info.dueKey).localeCompare(String(b.info.dueKey)) ||
      String(a.e.title).localeCompare(String(b.e.title), 'zh'));
  }

  function reviewButtonHtml(e, small) {
    const info = reviewRoundInfo(e);
    const cls = 'btn ' + (small ? 'btn-sm ' : '') + 'btn-review' + (info.doneToday ? ' is-done' : '');
    if (info.doneToday) {
      return '<button type="button" class="' + cls + '" data-review-done="' + esc(e.id) + '" aria-label="撤销今日复习，恢复为待复习">' +
        '<span class="btn-ico" aria-hidden="true">↺</span><span>撤销</span></button>';
    }
    return '<button type="button" class="' + cls + '" data-review-done="' + esc(e.id) + '" aria-label="标记为已复习">' +
      '<span class="btn-ico" aria-hidden="true">✓</span><span>已复习</span></button>';
  }

  function stageStrip(activeRounds) {
    const active = Array.isArray(activeRounds) ? activeRounds : [activeRounds];
    return '<div class="stage-strip">' + INTERVALS.map((d, i) => {
      const on = active.includes(i + 1);
      return '<span class="stage-step' + (on ? ' active' : '') + '">' +
        '<b>第 ' + (i + 1) + ' 轮</b><em>' + d + ' 天</em></span>';
    }).join('') + '</div>';
  }

  function toggleReview(id) {
    const today = todayStr();
    const cur = state.reviews[id] || null;
    if (cur && cur.doneOn === today) {
      if (cur.prev && typeof cur.prev === 'object') state.reviews[id] = Object.assign({}, cur.prev);
      else delete state.reviews[id];
      saveState();
      return { done: false, msg: '已恢复为待复习，今天再来一次也可以' };
    }
    const curStep = cur && Number.isFinite(Number(cur.step))
      ? Math.max(0, Math.min(Number(cur.step), INTERVALS.length - 1))
      : 0;
    const nextStep = Math.min(curStep + 1, INTERVALS.length - 1);
    const next = addDays(today, INTERVALS[nextStep]);
    const entry = ENTRIES.find((x) => x.id === id);
    const oldNext = cur && cur.next ? cur.next : addDays((entry && entry.date) || today, INTERVALS[0]);
    const prev = cur ? { step: cur.step, last: cur.last, next: cur.next } : null;
    state.reviews[id] = {
      step: nextStep,
      last: today,
      next: next,
      doneOn: today,
      wasDue: oldNext <= today,
      prev: prev
    };
    saveState();
    const roundNo = Math.min(nextStep + 1, INTERVALS.length);
    return { done: true, msg: '已划掉，下次回看：' + next + '（' + INTERVALS[nextStep] + ' 天后 · 第 ' + roundNo + ' 轮）；再点一次可撤销' };
  }

  function reviewRow(r, today) {
    const e = r.e;
    const info = r.info || reviewRoundInfo(e);
    const subject = subjectMeta(subjectOf(e), e.domain).title;
    if (info.doneToday) {
      const d = diffDays(today, info.next);
      const nextText = d < 0 ? '已排期 ' + info.next : (d === 0 ? '今天' : (d === 1 ? '明天（' + info.next + '）' : d + ' 天后（' + info.next + '）'));
      return '<div class="review-row done">' +
        '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
        '<span class="r-meta">' + esc(subject) + ' · 今天已复习 · 下一轮：' + esc(nextText) + '</span></span>' +
        reviewButtonHtml(e, true) + '</div>';
    }
    const d = diffDays(today, info.next);
    const when = d < 0 ? '已逾期 ' + (-d) + ' 天' : (d === 0 ? '今天到期' : (d === 1 ? '明天' : d + ' 天后（' + info.next + '）'));
    return '<div class="review-row">' +
      '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
      '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
      '<span class="r-meta">' + esc(subject) + ' · ' + when + ' · 第 ' + info.round + ' 轮（间隔 ' + info.interval + ' 天）' +
      (info.rev ? ' · 已复习 ' + info.step + ' 轮' : ' · 尚未复习') + '</span></span>' +
      reviewButtonHtml(e, true) + '</div>';
  }

  function viewReview() {
    const today = todayStr();
    const rows = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }));
    const todayRows = sortTodayRows(rows.filter((r) => r.info.next <= today || r.info.doneToday));
    const upcoming = rows.filter((r) => r.info.next > today && !r.info.doneToday)
      .sort((a, b) => a.info.next.localeCompare(b.info.next) || String(a.e.title).localeCompare(String(b.e.title), 'zh'));
    const activeRounds = todayRows.map((r) => r.info.round);
    const pendingCount = todayRows.filter((r) => !r.info.doneToday).length;
    const doneCount = todayRows.length - pendingCount;
    const dueTitle = doneCount
      ? '今天该回看（待复习 ' + pendingCount + ' · 已完成 ' + doneCount + '）'
      : '今天该回看（' + pendingCount + '）';

    let html = '<div class="page-head"><h1>复习计划</h1><p class="page-sub">按艾宾浩斯遗忘曲线安排：学完后第 1、2、4、7、15、30 天各回看一次；点「已复习」会划掉并排下一轮，再点「撤销」可恢复。</p></div>';
    html += '<div class="review-board card">' + stageStrip(activeRounds) + '</div>';
    html += '<section class="section"><div class="section-head"><h2>' + dueTitle + '</h2></div>';
    html += todayRows.length
      ? (doneCount && !pendingCount ? '<div class="today-done-tip">今天的复习都划掉啦，点「撤销」可以恢复。</div>' : '') +
        '<div class="review-list">' + todayRows.map((r) => reviewRow(r, today)).join('') + '</div>'
      : '<div class="empty">今天没有到期的学习卡片 🎉</div>';
    html += '</section>';

    html += '<section class="section"><div class="section-head"><h2>接下来（' + upcoming.length + '）</h2></div>';
    html += upcoming.length
      ? '<div class="review-list">' + upcoming.map((r) => reviewRow(r, today)).join('') + '</div>'
      : '<div class="empty">暂无更多安排</div>';
    html += '</section>';
    return html;
  }

  /* ---------------- AI 规则 ---------------- */
  function siteBase() {
    try {
      const href = location.href.split('#')[0].split('?')[0];
      return new URL('.', href).href;
    } catch (e) {
      return location.href;
    }
  }

  function buildPrompt() {
    const base = siteBase();
    const url = base + 'AI_PROTOCOL.md';
    return '我的个人知识库在 ' + base + '。以后凡是我让你查看、浏览、或更新这个知识库，或者贴给你来自这个网站的内容时：先读 ' + url +
      '，看开头的 protocol_version 是否比你上次读到的版本新（没记过就当 0）；新了就完整重读并按新规则更新你记住的版本号，没变就不动；然后按里面的规范帮我。';
  }

  function viewAi() {
    const base = siteBase();
    const isLocal = location.protocol === 'file:';
    const text = String(AI.text || '').replace(/^---\n[\s\S]*?\n---\n/, '');

    let html = '<div class="page-head"><h1>AI 规则</h1><p class="page-sub">所有 AI 共用的一份协作规范：更新了才重读，没更新不动。</p></div>';
    html += '<section class="card ai-banner">' +
      '<div class="ai-kv"><span class="ai-version">protocol_version: ' + esc(AI.version) + '</span>' +
      '<span>更新于 ' + esc(AI.updated || '—') + '</span>' +
      '<span>当前站点：<span class="ai-url">' + esc(base) + '</span></span></div>' +
      '<div class="ai-actions">' +
      '<button type="button" class="btn btn-primary" data-copy-prompt>📋 复制给 AI 的交代（贴进长期指令）</button>' +
      '<button type="button" class="btn" data-copy-protocol>复制协议全文（给不能联网的 AI）</button>' +
      '</div>' +
      '<ol class="ai-steps">' +
      '<li>把上面复制的「交代」贴进每个 AI 的长期指令 / 项目规则 / 记忆里（只需一次）。</li>' +
      '<li>以后 AI 每次涉及本站，会先读 <span class="ai-url">AI_PROTOCOL.md</span>，比对版本号：比它记住的新 → 重读并更新；没变 → 不动。</li>' +
      '<li>规则有改动时，把 <span class="ai-url">protocol_version</span> 加 1；AI 下次自动发现。</li>' +
      '</ol>' +
      (isLocal
        ? '<p class="ai-hint">⚠️ 你现在是本地打开，复制的地址是本机路径，网页版 AI 打不开。把网站发布到 GitHub Pages 后，在网址上打开本页再点复制，就是公网地址了；能读本机文件的本地 AI 用本地路径即可。</p>'
        : '<p class="ai-hint">当前是公网地址，直接复制即可。</p>') +
      '</section>';
    html += '<div class="card ai-box"><details open><summary>协议全文 · AI_PROTOCOL.md</summary>' +
      '<div class="prose" style="margin-top:10px">' + renderMarkdown(text) + '</div></details></div>';
    return html;
  }

  /* ---------------- 杂项视图与交互 ---------------- */
  function notFound(msg) {
    return '<div class="empty"><b>页面不存在</b><br>' + esc(msg || '') + '<br><a class="back-link" href="#/">← 回首页</a></div>';
  }

  function pageTitle(path) {
    if (path === '/') return '首页';
    if (path === '/entries') return '学习卡片';
    if (path.startsWith('/entry/')) return '学习卡片详情';
    if (path === '/weak') return '薄弱点';
    if (path === '/map') return '知识导图';
    if (path === '/books') return '电子书库';
    if (path === '/files') return '复习讲义';
    if (path === '/review') return '复习计划';
    if (path === '/ai') return 'AI 规则';
    return '未找到';
  }

  let toastTimer = null;
  function toast(msg, ms) {
    const t = $('#toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, ms || 2400);
  }

  function openLightbox(src) {
    const lb = $('#lightbox');
    lb.querySelector('img').src = src;
    lb.hidden = false;
  }
  function closeLightbox() {
    const lb = $('#lightbox');
    if (!lb.hidden) {
      lb.hidden = true;
      lb.querySelector('img').removeAttribute('src');
    }
  }

  async function copyText(text, okMsg) {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        toast(okMsg);
        return;
      }
    } catch (e) { /* 走兜底 */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      toast(ok ? okMsg : '复制失败，请手动复制');
    } catch (e) {
      toast('复制失败，请手动复制');
    }
  }

  /* ---------------- 渲染与事件 ---------------- */
  let lastPath = null;
  function render() {
    const route = parseHash();
    const path = route.path;
    const viewEl = $('#view');

    let html = '';
    if (path === '/') html = viewHome();
    else if (path === '/entries') html = viewEntries(route.params);
    else if (path.startsWith('/entry/')) html = viewEntry(decodeURIComponent(path.slice(7)));
    else if (path === '/weak') html = viewWeak();
    else if (path === '/map') html = viewMap();
    else if (path === '/books') html = viewBooks(route.params);
    else if (path === '/files') html = viewFiles(route.params);
    else if (path === '/review') html = viewReview();
    else if (path === '/ai') html = viewAi();
    else html = notFound(path);

    viewEl.innerHTML = html;

    // 正文里指向 Word 讲义的链接：有网页预览就改为打开预览，避免浏览器强制下载
    const previewByFile = {};
    FILES.forEach((f) => { if (f.preview && f.file) previewByFile[f.file] = f.preview; });
    $$('#view .prose a').forEach((a) => {
      let href = a.getAttribute('href') || '';
      const origHref = href;
      let clean = href.split('#')[0].split('?')[0].replace(/^\.?\//, '');
      try { clean = decodeURIComponent(clean); } catch (e) { /* 保留原字符串 */ }
      if (previewByFile[clean]) {
        a.setAttribute('href', encodeBookPath(previewByFile[clean]));
        a.setAttribute('title', '在网页里直接打开预览（不下载）');
      }
      if (/\.(docx|doc|pptx|xlsx)(\?|#|$)/i.test(origHref) || origHref.startsWith('files/')) {
        a.target = '_blank';
        a.rel = 'noopener';
      }
    });

    const activeKey = path.startsWith('/entry/') ? '/entries' : path;
    $$('.nav a[data-nav]').forEach((a) => {
      a.classList.toggle('active', a.getAttribute('data-nav') === activeKey);
    });

    if (path !== lastPath) {
      lastPath = path;
      window.scrollTo(0, 0);
    }
    typeset(viewEl);

    const gs = $('#global-search-input');
    if (gs) gs.value = (path === '/entries') ? (route.params.get('q') || '') : '';
    document.title = pageTitle(path) + ' · 我的知识库';
  }

  document.addEventListener('click', (ev) => {
    const t = ev.target;

    const zoomEl = t.closest('[data-zoom]');
    if (zoomEl) { openLightbox(zoomEl.getAttribute('src')); return; }

    if (t.id === 'lightbox' || t.closest('#lightbox .close')) { closeLightbox(); return; }

    const localBook = t.closest('[data-local-book]');
    if (localBook) {
      toast('这本 PDF 在你电脑本地（没上传 GitHub）：请在电脑上双击「打开本地版知识库.bat」或 docs/index.html，进电子书库点书名就能打开', 5200);
      return;
    }

    const stBtn = t.closest('[data-set-status]');
    if (stBtn) {
      const id = stBtn.getAttribute('data-id');
      const s = stBtn.getAttribute('data-set-status');
      state.status[id] = s;
      saveState();
      const e = ENTRIES.find((x) => x.id === id);
      const nowSt = effStatus(e || { id: id, status: s });
      $$('[data-set-status]').forEach((b) => {
        if (b.getAttribute('data-id') === id) b.classList.toggle('active', b.getAttribute('data-set-status') === nowSt);
      });
      const pill = $('.entry-head .status-pill');
      if (pill) { pill.className = 'status-pill st-' + statusClass(nowSt); pill.textContent = nowSt; }
      toast('已标记为：' + nowSt);
      return;
    }

    const revBtn = t.closest('[data-review-done]');
    if (revBtn) {
      const res = toggleReview(revBtn.getAttribute('data-review-done'));
      render();
      toast(res.msg);
      return;
    }

    const rawBtn = t.closest('[data-toggle-raw]');
    if (rawBtn) {
      const box = $('#raw-box');
      if (box) {
        box.hidden = !box.hidden;
        rawBtn.textContent = box.hidden ? '查看原文 .md' : '收起原文';
      }
      return;
    }

    if (t.closest('[data-copy-prompt]')) { copyText(buildPrompt(), '已复制：去粘贴给 AI 吧'); return; }
    if (t.closest('[data-copy-protocol]')) { copyText(String(AI.text || ''), '已复制协议全文'); return; }
  });

  document.addEventListener('change', (ev) => {
    const f = ev.target.closest('select[data-filter]');
    if (f) {
      const patch = {};
      patch[f.getAttribute('data-filter')] = f.value;
      updateRoute(patch);
    }
  });

  document.addEventListener('submit', (ev) => {
    const form = ev.target;
    if (form.matches && form.matches('form[data-route-form]')) {
      ev.preventDefault();
      const key = form.getAttribute('data-route-form');
      const input = form.querySelector('input[name="' + key + '"]');
      const patch = {};
      patch[key] = input ? input.value.trim() : '';
      updateRoute(patch);
      return;
    }
    if (form.id === 'global-search') {
      ev.preventDefault();
      const q = ($('#global-search-input').value || '').trim();
      go(hashWith('/entries', { q: q }));
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') closeLightbox();
  });

  // <details> 展开后重新排版里面的公式
  document.addEventListener('toggle', (ev) => {
    if (ev.target && ev.target.tagName === 'DETAILS' && ev.target.open) typeset(ev.target);
  }, true);

  /* ---------------- 启动 ---------------- */
  function init() {
    window.addEventListener('hashchange', render);
    render();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
