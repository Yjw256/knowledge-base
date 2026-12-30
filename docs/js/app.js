/* ============================================================
   我的知识库 · 前端应用（原生 JS，无构建）
   数据来源：data/entries.js、data/books.js、data/files.js、data/resources.js、data/ai.js
   ============================================================ */
(function () {
  'use strict';

  const ENTRIES = Array.isArray(window.DB_ENTRIES) ? window.DB_ENTRIES : [];
  const BOOKS = Array.isArray(window.DB_BOOKS) ? window.DB_BOOKS : [];
  const FILES = Array.isArray(window.DB_FILES) ? window.DB_FILES : [];
  const RESOURCES = (window.DB_RESOURCES && Array.isArray(window.DB_RESOURCES.topics)) ? window.DB_RESOURCES.topics : [];
  const AI = window.DB_AI || { version: 0, updated: '', text: '' };
  const INTERVALS = [1, 2, 4, 7, 15, 30];
  const STATUSES = ['未掌握', '复习中', '已掌握'];
  const TYPES = ['题目', '知识卡', '笔记', '实验记录', '项目'];
  const SUBJECT_ORDER = ['高等数学', '高频电子线路', '自动控制原理', '模拟电子技术', '数字电子技术', '微机原理与接口技术'];

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  /* ---------------- 页面内 UI 状态（折叠面板 / 导图镜头） ---------------- */
  const ui = {
    weak: {},
    ext: {},
    books: { inited: false, open: {} },
    res: {},
    map: {
      open: new Set(),
      views: {},
      treeInit: false,
      chapInit: {},
      pending: null,
      anim: null
    }
  };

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
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, g) => tok(g.trim(), true));
    s = s.replace(/\\\[([\s\S]+?)\\\]/g, (m, g) => tok(g.trim(), true));
    s = s.replace(/\$([^$\n]+?)\$/g, (m, g) => tok(g.trim(), false));
    s = s.replace(/\\\((.+?)\\\)/g, (m, g) => tok(g.trim(), false));
    let html = window.marked.parse(s, { gfm: true, breaks: true });
    const escTex = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    html = html.replace(/\u0001(\d+)\u0001/g, (m, i) => {
      const t = store[Number(i)];
      if (!t) return '';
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

  /* ---------------- 章节图谱（6 科统一数据源：导图 / 章节地图 / 学习卡片章节下拉） ---------------- */
  const CHAPTER_MAPS = {
    '高等数学': [
      ['第一章', '函数 极限 连续'],
      ['第二章', '一元函数微分学'],
      ['第三章', '一元函数积分学'],
      ['第四章', '常微分方程'],
      ['第五章', '多元函数微分学'],
      ['第六章', '二重积分'],
      ['第七章', '无穷级数'],
      ['第八章', '向量代数与空间解析几何'],
      ['第九章', '多元积分学及其应用']
    ],
    '高频电子线路': [
      ['第1章', '绪论：通信系统与调制'],
      ['第2章', '高频电路基础：选频网络与非线性电路'],
      ['第3章', '高频小信号放大器'],
      ['第4章', '高频功率放大器'],
      ['第5章', '正弦波振荡器'],
      ['第6章', '振幅调制、解调及变频'],
      ['第7章', '角度调制与解调'],
      ['第8章', '反馈控制电路'],
      ['第9章', '无线电技术的应用']
    ],
    '自动控制原理': [
      ['第1章', '自动控制的一般概念'],
      ['第2章', '数学模型'],
      ['第3章', '时域分析法'],
      ['第4章', '根轨迹法'],
      ['第5章', '频域分析法'],
      ['第6章', '控制系统的校正'],
      ['第7章', '采样控制系统']
    ],
    '模拟电子技术': [
      ['第1章', '常用半导体器件'],
      ['第2章', '基本放大电路'],
      ['第3章', '多级放大电路与差分放大'],
      ['第4章', '集成运算放大电路'],
      ['第5章', '放大电路的频率响应'],
      ['第6章', '放大电路中的反馈'],
      ['第7章', '信号的运算和处理'],
      ['第8章', '波形的产生和信号的转换'],
      ['第9章', '功率放大电路'],
      ['第10章', '直流电源']
    ],
    '数字电子技术': [
      ['第1章', '数制和码制'],
      ['第2章', '逻辑代数基础'],
      ['第3章', '门电路'],
      ['第4章', '组合逻辑电路'],
      ['第5章', '触发器'],
      ['第6章', '时序逻辑电路'],
      ['第7章', '半导体存储器与可编程逻辑'],
      ['第8章', '脉冲波形的产生和整形'],
      ['第9章', '数模和模数转换']
    ],
    '微机原理与接口技术': [
      ['第1章', '微型计算机概述'],
      ['第2章', '8086/8088 微处理器'],
      ['第3章', '寻址方式与指令系统'],
      ['第4章', '汇编语言程序设计'],
      ['第5章', '输入输出接口'],
      ['第6章', '存储器'],
      ['第7章', '中断系统'],
      ['第8章', '计数器/定时器与 DMA 控制器'],
      ['第9章', '并行接口与串行接口'],
      ['第10章', '总线'],
      ['第11章', '模拟量输入/输出通道接口'],
      ['第12章', '人机交互设备及其接口'],
      ['第13章', '典型微型计算机主板及芯片']
    ]
  };

  function chapterLabel(pair) { return pair[0] + ' ' + pair[1]; }

  function parseChapterNo(s) {
    const m = String(s || '').match(/第\s*([0-9]+|[一二三四五六七八九十]+)\s*章/);
    if (!m) return 0;
    const x = m[1];
    if (/^\d+$/.test(x)) return Number(x);
    const CN = { '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
    if (x === '十') return 10;
    if (x.indexOf('十') === 0) return 10 + (CN[x.slice(1)] || 0);
    if (x.indexOf('十') > 0) return (CN[x.split('十')[0]] || 0) * 10 + (CN[x.split('十')[1]] || 0);
    return CN[x] || 0;
  }

  function chapterMatches(entryChapter, filterChapter) {
    const a = String(entryChapter || '').trim();
    const b = String(filterChapter || '').trim();
    if (!b) return true;
    if (!a) return false;
    if (a === b) return true;
    const na = parseChapterNo(a), nb = parseChapterNo(b);
    if (na && nb && na === nb) return true;
    const clean = (s) => s.replace(/\s+/g, '').replace(/[·、，,：:（）()]/g, '');
    return clean(a).includes(clean(b)) || clean(b).includes(clean(a));
  }

  function chaptersForSubject(subject) {
    const base = (CHAPTER_MAPS[subject] || []).map(chapterLabel);
    const extras = [];
    ENTRIES.filter((e) => e.subject === subject).forEach((e) => {
      const ch = String(e.chapter || '').trim();
      if (!ch) return;
      if (base.some((b) => chapterMatches(ch, b))) return;
      if (!extras.includes(ch)) extras.push(ch);
    });
    return base.concat(extras);
  }

  const subjectPalIndex = (subject) => {
    const i = SUBJECT_ORDER.indexOf(subject);
    return (i >= 0 ? i : String(subject || '').length) % 6 + 1;
  };

  /* ---------------- 科目与薄弱点 ---------------- */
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
      groups.push({ subject: subject, meta: meta, stats: stats, total: stats.reduce((sum, w) => sum + w.count, 0) });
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

  function weakGroupHtml(g, gi, scope, pal) {
    const key = scope + '|' + g.subject;
    const open = !!ui.weak[key];
    const stats = g.stats;
    const maxW = Math.max(...stats.map((w) => w.count));
    const shown = open ? stats : stats.slice(0, 3);
    const canToggle = stats.length > 3 || open;
    const headToggle = canToggle
      ? '<button type="button" class="collapse-pill' + (open ? ' is-open' : '') + '" data-toggle-weak="' + esc(key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (open ? '收起 −' : '展开 +') + '</button>'
      : '';
    let h = '<section class="weak-group card pal-' + (pal || ((gi % 6) + 1)) + '">' +
      '<div class="weak-group-head"><div class="weak-group-title">' +
      '<span class="subject-stamp small">' + esc(g.meta.stamp) + '</span>' +
      '<div><b>' + esc(g.meta.title) + '</b><span>' + esc(g.meta.subtitle || g.meta.category) + (scope === 'weak' ? ' · ' + esc(String(g.meta.category)) : '') + '</span></div></div>' +
      '<div class="weak-group-actions">' + headToggle +
      '<a href="' + hashWith('/weak', { subject: g.subject }) + '">查看本科目 →</a></div></div>' +
      '<div class="weak-list">' + shown.map((w, i) => weakRow(w, i, maxW, g.subject)).join('') + '</div>';
    if (stats.length > 3 || open) {
      h += '<button type="button" class="collapse-btn weak-toggle' + (open ? ' is-open' : '') + '" data-toggle-weak="' + esc(key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
        '<span>' + (open ? '收起' : '展开全部 ' + stats.length + ' 条') + '</span><i class="collapse-caret" aria-hidden="true"></i></button>';
    }
    h += '</section>';
    return h;
  }

  function weakAllOpen(groups, scope) {
    const need = groups.filter((g) => g.stats.length > 3);
    return need.length > 0 && need.every((g) => !!ui.weak[scope + '|' + g.subject]);
  }

  function weakAllBtn(groups, scope) {
    if (!groups.some((g) => g.stats.length > 3)) return '';
    const all = weakAllOpen(groups, scope);
    return '<button type="button" class="collapse-all-btn" data-all-weak="' + esc(scope) + '">' + (all ? '全部收起' : '全部展开') + '</button>';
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
    return '<a class="subject-card card pal-' + subjectPalIndex(g.subject) + '" href="' + hashWith('/entries', { subject: g.subject }) + '">' +
      '<span class="subject-top"><span class="subject-stamp">' + esc(meta.stamp) + '</span>' +
      '<span class="subject-cat">' + esc(meta.category) + '</span></span>' +
      '<span class="subject-title">' + esc(meta.title) + '</span>' +
      (meta.subtitle ? '<span class="subject-sub">' + esc(meta.subtitle) + '</span>' : '') +
      '<span class="subject-desc">' + esc(meta.desc || '点击查看这一科目的全部内容') + '</span>' +
      '<span class="subject-foot"><span>' + (g.latest ? '最近更新 ' + esc(g.latest) : '等待第一条记录') + '</span>' +
      '<span class="subject-go">进入 →</span></span></a>';
  }

  const EXT_TOPIC_PAL = { 'chusan-math': 2, 'physics-bx3': 3 };

  function resourceCounts(topic) {
    const branches = topic.branches || [];
    let items = 0;
    branches.forEach((b) => { items += (b.items || []).length; });
    return { branches: branches.length, items: items };
  }

  function extSectionHtml() {
    if (!RESOURCES.length) return '';
    const allOpen = RESOURCES.length > 0 && RESOURCES.every((t) => !!ui.ext[t.id]);
    let html = '<section class="section"><div class="section-head ext-head"><div><h2>拓展资料</h2>' +
      '<p class="section-desc">初三数学 · 高中物理必修三 · 按资料类型做二级目录，点开逐级查看</p></div>' +
      '<button type="button" class="collapse-all-btn" data-all-ext="1">' + (allOpen ? '全部收起' : '全部展开') + '</button></div><div class="ext-list">';
    RESOURCES.forEach((t, ti) => {
      const open = !!ui.ext[t.id];
      const c = resourceCounts(t);
      const pal = EXT_TOPIC_PAL[t.id] || ((ti % 6) + 1);
      html += '<div class="ext-topic card pal-' + pal + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="ext-topic-head" data-toggle-ext="' + esc(t.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="ext-stamp">' + esc(t.stamp || t.name.slice(0, 1)) + '</span>' +
          '<span class="ext-main"><b>' + esc(t.name) + '</b><small>' + esc(t.subtitle || '') + '</small></span>' +
          '<span class="ext-meta">' + c.branches + ' 个分支 · ' + c.items + ' 份资料</span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>';
      if (open) {
        html += '<div class="ext-branches">' + (t.branches || []).map((b) => {
          const n = (b.items || []).length;
          return '<a class="ext-branch" href="' + hashWith('/resources', { topic: t.id, branch: b.id }) + '">' +
            '<span class="ext-branch-dot" aria-hidden="true">▸</span>' +
            '<span class="ext-branch-main"><b>' + esc(b.name) + '</b><small>' + esc(b.desc || '') + '</small></span>' +
            '<span class="ext-branch-count">' + n + ' 份</span><span class="ext-branch-go">查看 →</span></a>';
        }).join('') + '</div>';
      }
      html += '</div>';
    });
    html += '</div></section>';
    return html;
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
          '<a class="btn btn-gold" href="#/entries">浏览学习卡片</a>' +
          '<a class="btn btn-berry" href="#/files">复习讲义</a>' +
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

    html += extSectionHtml();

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
      '<p class="section-desc">按科目分开看，哪一块不稳就补哪一块；每组都能展开全部或收起</p></div>' +
      '<div class="section-tools"><a class="more" href="#/weak">全部薄弱点 →</a>' + weakAllBtn(wGroups, 'home') + '</div></div>';
    if (!wGroups.length) {
      html += '<div class="empty">题目正文里写了「## 薄弱点」小节后，这里会自动按科目汇总。</div>';
    } else {
      html += '<div class="weak-groups">' + wGroups.map((g, gi) => weakGroupHtml(g, gi, 'home', subjectPalIndex(g.subject))).join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><div><h2>最近更新</h2>' +
      '<p class="section-desc">最近收进手帐的几张卡片，点开就能接着看</p></div>' +
      '<a class="more" href="#/entries">全部学习卡片 →</a></div>';
    if (!recent.length) html += '<div class="empty">暂无学习卡片</div>';
    else {
      html += '<div class="recent-grid">' + recent.map((e, i) => {
        const meta = subjectMeta(subjectOf(e), e.domain);
        return '<a class="recent-card card pal-' + subjectPalIndex(subjectOf(e)) + '" href="#/entry/' + encodeURIComponent(e.id) + '">' +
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
      const val = typeof v === 'object' ? v.value : v;
      const txt = typeof v === 'object' ? v.label : v;
      h += '<option value="' + esc(val) + '"' + (val === current ? ' selected' : '') + '>' + esc(txt) + '</option>';
    });
    return h + '</select>';
  }

  function chapterSelHtml(f, subjects) {
    let h = '<select data-filter="chapter" aria-label="章节"><option value="">章节：全部</option>';
    if (f.subject) {
      chaptersForSubject(f.subject).forEach((ch) => {
        h += '<option value="' + esc(ch) + '"' + (f.chapter === ch ? ' selected' : '') + '>' + esc(ch) + '</option>';
      });
    } else {
      const subs = SUBJECT_ORDER.filter((s) => subjects.includes(s) || ENTRIES.some((e) => e.subject === s));
      ENTRIES.forEach((e) => { if (e.subject && !subs.includes(e.subject)) subs.push(e.subject); });
      subs.forEach((s) => {
        const chs = chaptersForSubject(s);
        if (!chs.length) return;
        h += '<optgroup label="' + esc(subjectMeta(s, '').title) + '">';
        chs.forEach((ch) => {
          const val = s + '||' + ch;
          h += '<option value="' + esc(val) + '"' + (f.chapter === val ? ' selected' : '') + '>' + esc(ch) + '</option>';
        });
        h += '</optgroup>';
      });
    }
    return h + '</select>';
  }

  function filteredEntries(f) {
    const q = (f.q || '').trim().toLowerCase();
    return ENTRIES.filter((e) => {
      let subject = f.subject || '';
      let chapter = f.chapter || '';
      if (chapter.indexOf('||') > 0) {
        const p = chapter.split('||');
        if (!subject) subject = p[0];
        chapter = p.slice(1).join('||');
      }
      if (subject && e.subject !== subject) return false;
      if (chapter && !chapterMatches(e.chapter, chapter)) return false;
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

  function viewEntries(params) {
    const cur = {};
    params.forEach((v, k) => { cur[k] = v; });
    const f = {
      subject: cur.subject || '', chapter: cur.chapter || '', type: cur.type || '',
      status: cur.status || '', tag: cur.tag || '', weak: cur.weak || '', q: (cur.q || '').trim()
    };
    const list = filteredEntries(f);
    const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
    const subjects = uniq(ENTRIES.map((e) => e.subject));
    SUBJECT_ORDER.forEach((s) => { if (!subjects.includes(s) && (CHAPTER_MAPS[s] || ENTRIES.some((e) => e.subject === s))) subjects.push(s); });
    const subjectOptions = subjects.map((s) => ({ value: s, label: subjectMeta(s, '').title + (s === '高等数学' ? '（高等数学）' : '') }));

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
        selHtml('subject', '学科', subjectOptions, f.subject) +
        chapterSelHtml(f, subjects) +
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
        let show = v;
        if (k === 'chapter' && v.indexOf('||') > 0) {
          const p = v.split('||');
          show = p[1];
        }
        chips += '<span class="filter-chip">' + label + '：' + esc(show) + ' <a href="' + hashWith('/entries', nxt) + '" aria-label="移除筛选">×</a></span>';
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
      '<span class="crumb">' + esc(subjectMeta(subjectOf(e), e.domain).title) + '</span>' +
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
    let html = '<div class="page-head"><h1>薄弱点中心</h1><p class="page-sub">按科目分类汇总每道题「## 薄弱点」里写过的问题；点一条查看相关题目，每组都能展开或收起。</p></div>';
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
    html += '<div class="section-tools weak-page-tools">' + weakAllBtn(list, 'weak') + '</div>';
    html += '<div class="weak-groups">' + list.map((g, gi) => weakGroupHtml(g, gi, 'weak', subjectPalIndex(g.subject))).join('') + '</div>';
    return html;
  }

  /* ---------------- 知识导图（交互式 SVG 树 + 缩放 / 平移 / 动态聚焦） ---------------- */
  function buildTreeMap() {
    const subjectOrder = SUBJECT_ORDER.filter((s) => ENTRIES.some((e) => subjectOf(e) === s) || CHAPTER_MAPS[s]);
    ENTRIES.forEach((e) => { const s = subjectOf(e); if (!subjectOrder.includes(s)) subjectOrder.push(s); });
    const root = {
      id: 'root', kind: 'root', label: '我的知识库', sub: subjectOrder.length + ' 个科目 · ' + ENTRIES.length + ' 张学习卡片',
      badge: ENTRIES.length + ' 张', children: [], expanded: ui.map.open.has('root'), href: ''
    };
    subjectOrder.forEach((s) => {
      const meta = subjectMeta(s, '');
      const sEntries = ENTRIES.filter((e) => subjectOf(e) === s);
      const chs = chaptersForSubject(s);
      const chapterNodes = chs.map((chLabel, ci) => {
        const chEntries = sEntries.filter((e) => chapterMatches(e.chapter, chLabel));
        const cid = 'c:' + s + ':' + ci;
        return {
          id: cid, kind: 'chapter', label: chLabel, sub: chEntries.length ? chEntries.length + ' 张学习卡片' : '待补充',
          badge: chEntries.length ? chEntries.length + ' 张' : '待补充', count: chEntries.length,
          hasChildren: chEntries.length > 0, children: chEntries.map((e) => ({
            id: 'e:' + e.id, kind: 'entry', label: e.title, sub: e.type + ' · ' + effStatus(e),
            badge: e.type, href: '#/entry/' + encodeURIComponent(e.id), children: []
          })),
          href: '', expanded: ui.map.open.has(cid)
        };
      });
      const sid = 's:' + s;
      root.children.push({
        id: sid, kind: 'subject', label: meta.title, sub: (meta.subtitle || s) + ' · ' + sEntries.length + ' 张学习卡片',
        badge: sEntries.length + ' 张', count: sEntries.length, hasChildren: chapterNodes.length > 0,
        children: chapterNodes, href: '', expanded: ui.map.open.has(sid)
      });
    });
    return root;
  }

  function buildChapterMap(subject) {
    const meta = subjectMeta(subject, '');
    const sEntries = ENTRIES.filter((e) => subjectOf(e) === subject);
    const chs = chaptersForSubject(subject);
    const nodes = chs.map((chLabel, ci) => {
      const chEntries = sEntries.filter((e) => chapterMatches(e.chapter, chLabel));
      const cid = 'c:' + subject + ':' + ci;
      return {
        id: cid, kind: 'chapter', label: chLabel, sub: chEntries.length ? chEntries.length + ' 张学习卡片' : '待补充',
        badge: chEntries.length ? chEntries.length + ' 张' : '待补充', count: chEntries.length,
        hasChildren: chEntries.length > 0,
        children: chEntries.map((e) => ({
          id: 'e:' + e.id, kind: 'entry', label: e.title, sub: e.type + ' · ' + effStatus(e),
          badge: e.type, href: '#/entry/' + encodeURIComponent(e.id), children: []
        })),
        href: '', expanded: ui.map.open.has(cid)
      };
    });
    const rid = 'chroot:' + subject;
    return {
      id: rid, kind: 'subject', label: meta.subtitle || subject, sub: meta.title + ' · ' + subject + ' · ' + sEntries.length + ' 张学习卡片',
      badge: sEntries.length + ' 张', count: sEntries.length, children: nodes, expanded: ui.map.open.has(rid), href: ''
    };
  }

  const MAP_COLS = [
    { x: 36, w: 220, h: 68, gap: 26 },
    { x: 330, w: 300, h: 58, gap: 18 },
    { x: 700, w: 332, h: 50, gap: 12 },
    { x: 1092, w: 350, h: 50, gap: 10 }
  ];

  function layoutMapTree(root) {
    let cursor = 36;
    function visit(node, depth) {
      const col = MAP_COLS[Math.min(depth, MAP_COLS.length - 1)];
      node.depth = depth;
      node.x = col.x;
      node.w = col.w;
      node.h = col.h;
      const kids = node.expanded && node.children ? node.children : [];
      if (!kids.length) {
        node.y = cursor + col.h / 2;
        cursor += col.h + col.gap;
      } else {
        kids.forEach((child) => { child.parent = node; visit(child, depth + 1); });
        const first = kids[0], last = kids[kids.length - 1];
        node.y = (first.y + last.y) / 2;
      }
      return node;
    }
    root.parent = null;
    visit(root, 0);
    // 根节点被单独收起时放在画布垂直中间，避免缩在左上角
    if (!(root.expanded && root.children && root.children.length)) root.y = 180;
    const W = MAP_COLS[MAP_COLS.length - 1].x + MAP_COLS[MAP_COLS.length - 1].w + 58;
    const H = Math.max(360, cursor + 24);
    return { root: root, W: W, H: H };
  }

  function findMapNode(root, id) {
    if (root.id === id) return root;
    for (const c of (root.children || [])) {
      const f = findMapNode(c, id);
      if (f) return f;
    }
    return null;
  }

  function nodeBox(n) {
    return { x: n.x, y: n.y - n.h / 2, w: n.w, h: n.h };
  }

  function unionBox(list) {
    if (!list.length) return { x: 0, y: 0, w: 1, h: 1 };
    const boxes = list.map(nodeBox);
    const x1 = Math.min(...boxes.map((b) => b.x));
    const y1 = Math.min(...boxes.map((b) => b.y));
    const x2 = Math.max(...boxes.map((b) => b.x + b.w));
    const y2 = Math.max(...boxes.map((b) => b.y + b.h));
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  }

  function subtreeBox(node) {
    const list = [node];
    if (node.expanded) (node.children || []).forEach((c) => list.push(...collectSubtree(c)));
    return unionBox(list);
  }
  function collectSubtree(node) {
    const out = [node];
    if (node.expanded) (node.children || []).forEach((c) => out.push(...collectSubtree(c)));
    return out;
  }

  function fitCamera(W, H) { return { x: 0, y: 0, w: W, h: H }; }

  function focusCamera(box, W, H) {
    const pad = 52;
    let w = box.w + pad * 2;
    let h = box.h + pad * 2;
    const minW = Math.max(300, W * 0.24);
    if (w < minW) { const k = minW / w; w = minW; h = h * k; }
    let x = box.x + box.w / 2 - w / 2;
    let y = box.y + box.h / 2 - h / 2;
    if (w <= W) x = Math.max(0, Math.min(W - w, x)); else x = box.x + box.w / 2 - w / 2;
    if (h <= H) y = Math.max(0, Math.min(H - h, y)); else y = box.y + box.h / 2 - h / 2;
    return { x: x, y: y, w: w, h: h };
  }

  function mapDefs(safe) {
    return '<defs>' +
      '<linearGradient id="' + safe + '-g-root" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#173f35"/><stop offset=".52" stop-color="#356e5d"/><stop offset="1" stop-color="#6f9e8c"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-sub" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a86834"/><stop offset=".5" stop-color="#cb9060"/><stop offset="1" stop-color="#ecc28e"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-chap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset=".55" stop-color="#fbf0dd"/><stop offset="1" stop-color="#f1d8b3"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-chap-empty" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf7ef"/><stop offset="1" stop-color="#efe5d6"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-entry" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fcfa"/><stop offset=".55" stop-color="#e4f0eb"/><stop offset="1" stop-color="#cfe2db"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d58f"/><stop offset=".5" stop-color="#d6a052"/><stop offset="1" stop-color="#a76d2d"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-link" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#c79a68"/><stop offset="1" stop-color="#8fb2a5"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset=".48" stop-color="#ffffff" stop-opacity=".06"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>' +
      '<filter id="' + safe + '-shadow" x="-15%" y="-25%" width="130%" height="165%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#4f3a24" flood-opacity=".22"/></filter>' +
      '</defs>';
  }

  function mapNodeHtml(n, safe) {
    const w = n.w, h = n.h;
    const fill = n.kind === 'root' ? 'url(#' + safe + '-g-root)' :
      (n.kind === 'subject' ? 'url(#' + safe + '-g-sub)' :
        (n.kind === 'entry' ? 'url(#' + safe + '-g-entry)' :
          (n.count ? 'url(#' + safe + '-g-chap)' : 'url(#' + safe + '-g-chap-empty)')));
    const stroke = n.kind === 'root' ? '#123a31' : (n.kind === 'subject' ? '#8f5a2d' : (n.kind === 'entry' ? '#8aaea1' : '#c99a63'));
    const light = n.kind === 'root' || n.kind === 'subject';
    const isEmpty = n.kind === 'chapter' && !n.count;
    const hasToggle = n.hasChildren || (n.children && n.children.length);
    const attr = hasToggle ? ' data-map-toggle="' + esc(n.id) + '"' : (n.href ? ' data-map-href="' + esc(n.href) + '"' : '');
    const rx = n.kind === 'root' ? 20 : 16;
    const badgeTxt = String(n.badge || '');
    const badgeW = Math.min(72, Math.max(38, badgeTxt.length * 12 + 20));
    const contentW = Math.max(50, w - 14 - badgeW - 10 - (hasToggle ? 30 : 8));
    const badgeX = w - (hasToggle ? 30 : 14) - badgeW;
    let htm = '<g class="map-node-g kind-' + n.kind + (hasToggle ? ' has-kids' : '') + (n.href ? ' is-link' : '') + (isEmpty ? ' is-empty' : '') +
      '" transform="translate(' + n.x + ',' + (n.y - h / 2) + ')"' + attr + '>' +
      '<rect class="map-depth" x="0" y="4" width="' + w + '" height="' + h + '" rx="' + rx + '"></rect>' +
      '<rect class="map-shape" x="0" y="0" width="' + w + '" height="' + h + '" rx="' + rx + '" fill="' + fill + '" stroke="' + stroke + '" filter="url(#' + safe + '-shadow)"></rect>' +
      '<rect class="map-gloss" x="3" y="2" width="' + (w - 6) + '" height="' + Math.max(8, h * 0.48) + '" rx="' + (rx - 3) + '" fill="url(#' + safe + '-g-gloss)"></rect>' +
      '<foreignObject x="14" y="0" width="' + contentW + '" height="' + h + '" pointer-events="none">' +
        '<div xmlns="http://www.w3.org/1999/xhtml" class="map-fo ' + (light ? 'is-light' : 'is-dark') + '">' +
          '<div class="map-fo-main">' + esc(n.label) + '</div>' +
          '<div class="map-fo-sub">' + esc(n.sub || '') + '</div>' +
        '</div>' +
      '</foreignObject>' +
      '<g class="map-badge-g" transform="translate(' + badgeX + ',' + (h / 2 - 13) + ')" pointer-events="none">' +
        '<rect class="map-badge" x="0" y="0" width="' + badgeW + '" height="26" rx="13"></rect>' +
        '<text class="map-badge-text" x="' + (badgeW / 2) + '" y="18" text-anchor="middle">' + esc(badgeTxt) + '</text>' +
      '</g>';
    if (hasToggle) {
      const on = n.expanded;
      htm += '<g class="map-toggle-g" transform="translate(' + w + ',' + (h / 2) + ')" pointer-events="none">' +
        '<circle class="map-toggle-shadow" cx="0" cy="1.5" r="14"></circle>' +
        '<circle class="map-toggle-circle" cx="0" cy="0" r="14" fill="url(#' + safe + '-g-gold)"></circle>' +
        '<line class="map-toggle-line" x1="-6" y1="0" x2="6" y2="0"></line>' +
        (on ? '' : '<line class="map-toggle-line" x1="0" y1="-6" x2="0" y2="6"></line>') +
        '</g>';
    } else if (n.href) {
      htm += '<g transform="translate(' + (w - 14) + ',' + (h / 2) + ')" pointer-events="none"><circle r="13" class="map-go-circle"></circle><path d="M -4 0 H 4 M 1 -3 L 4 0 L 1 3" class="map-go-arrow"></path></g>';
    }
    htm += '</g>';
    return htm;
  }

  function mapSvgHtml(rootNode, key, info) {
    const safe = 'm' + String(key).replace(/[^a-zA-Z0-9]/g, '');
    const labs = layoutMapTree(rootNode);
    const W = labs.W, H = labs.H;
    const view = ui.map.views[key];
    const vb = view ? view : fitCamera(W, H);
    const nodes = [], links = [];
    function walk(node) {
      nodes.push(node);
      if (node.expanded) {
        (node.children || []).forEach((child) => {
          const x1 = node.x + node.w, y1 = node.y;
          const x2 = child.x, y2 = child.y;
          const mx = (x1 + x2) / 2;
          links.push('<path class="map-link" d="M ' + x1 + ' ' + y1 + ' C ' + mx + ' ' + y1 + ', ' + mx + ' ' + y2 + ', ' + x2 + ' ' + y2 + '"></path>');
          walk(child);
        });
      }
    }
    walk(rootNode);
    const nodeHtml = nodes.slice().sort((a, b) => a.depth - b.depth).map((n) => mapNodeHtml(n, safe)).join('');
    return '<svg class="map-svg" data-map-key="' + esc(key) + '" data-base-w="' + W + '" data-base-h="' + H + '" viewBox="' + [vb.x, vb.y, vb.w, vb.h].join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(rootNode.label || '知识导图') + '">' +
      mapDefs(safe) +
      '<g class="map-links">' + links.join('') + '</g>' +
      '<g class="map-nodes">' + nodeHtml + '</g>' +
      '</svg>';
  }

  function mapExpandableIds(rootNode) {
    const ids = [];
    // 递归收集所有层级（不论当前是否展开），保证「全部展开」一次就展开到底
    function walk(n) {
      if (n.children && n.children.length) ids.push(n.id);
      (n.children || []).forEach(walk);
    }
    walk(rootNode);
    return ids;
  }

  function mapAllOpen(rootNode) {
    const ids = mapExpandableIds(rootNode);
    if (!ids.length) return false;
    return ids.every((id) => ui.map.open.has(id));
  }

  function mapZoomPctText(svg) {
    const bw = Number(svg.getAttribute('data-base-w')) || 1;
    const vb = svg.viewBox.baseVal;
    const pct = Math.round(bw / Math.max(1, vb.width) * 100);
    return pct + '%';
  }

  function viewMap(params) {
    const subjectParam = (params && params.get('subject')) || '';
    const subject = CHAPTER_MAPS[subjectParam] ? subjectParam : '高等数学';
    if (!ui.map.treeInit) {
      ui.map.open.add('root');
      ui.map.open.add('s:高等数学');
      ui.map.treeInit = true;
    }
    if (!ui.map.chapInit[subject]) {
      ui.map.open.add('chroot:' + subject);
      ui.map.chapInit[subject] = true;
    }
    const meta = subjectMeta(subject, '');
    const treeRoot = buildTreeMap();
    const chapRoot = buildChapterMap(subject);
    const treeKey = 'tree', chapKey = 'chap:' + subject;

    let html = '<div class="page-head"><h1>知识导图</h1><p class="page-sub">滚轮 / 双指缩放 · 拖拽平移 · 点节点或 ＋/－ 展开收起枝干；收起时会自动聚焦到当前枝干。</p></div>';

    html += '<section class="map-block card">' +
      '<div class="map-head"><div><h2>学习科目地图</h2><p class="map-tip">从「我的知识库」逐级展开：科目 → 章节 → 学习卡片；点最末端的卡片直接翻开。</p></div>' +
      '<button type="button" class="collapse-all-btn" data-map-all="' + treeKey + '">' + (mapAllOpen(treeRoot) ? '全部收起' : '全部展开') + '</button></div>' +
      '<div class="map-stage" data-map-stage="' + treeKey + '">' +
        '<div class="map-zoom-ui">' +
          '<button type="button" data-map-zoom="in" data-map-target="' + treeKey + '" title="放大" aria-label="放大">＋</button>' +
          '<button type="button" data-map-zoom="out" data-map-target="' + treeKey + '" title="缩小" aria-label="缩小">－</button>' +
          '<button type="button" data-map-zoom="fit" data-map-target="' + treeKey + '" title="适应窗口" aria-label="适应窗口">适应</button>' +
          '<span class="map-zoom-pct" data-map-pct="' + treeKey + '">100%</span>' +
        '</div>' +
        mapSvgHtml(treeRoot, treeKey) +
      '</div></section>';

    let chips = '<div class="group-chips map-subject-chips">';
    SUBJECT_ORDER.forEach((s) => {
      chips += '<a class="chip-btn' + (s === subject ? ' active' : '') + '" href="' + hashWith('/map', { subject: s }) + '">' + esc(subjectMeta(s, '').title) + '</a>';
    });
    chips += '</div>';

    html += '<section class="map-block card">' +
      '<div class="map-head"><div><h2>' + esc(meta.title) + ' · 章节地图</h2><p class="map-tip">已补齐 6 个科目的章节；展开章节可看这一章的学习卡片，0 张卡片的章节标为「待补充」。</p></div>' +
      '<button type="button" class="collapse-all-btn" data-map-all="' + esc(chapKey) + '" data-map-subject="' + esc(subject) + '">' + (mapAllOpen(chapRoot) ? '全部收起' : '全部展开') + '</button></div>' +
      chips +
      '<div class="map-stage" data-map-stage="' + esc(chapKey) + '">' +
        '<div class="map-zoom-ui">' +
          '<button type="button" data-map-zoom="in" data-map-target="' + esc(chapKey) + '" title="放大" aria-label="放大">＋</button>' +
          '<button type="button" data-map-zoom="out" data-map-target="' + esc(chapKey) + '" title="缩小" aria-label="缩小">－</button>' +
          '<button type="button" data-map-zoom="fit" data-map-target="' + esc(chapKey) + '" title="适应窗口" aria-label="适应窗口">适应</button>' +
          '<span class="map-zoom-pct" data-map-pct="' + esc(chapKey) + '">100%</span>' +
        '</div>' +
        mapSvgHtml(chapRoot, chapKey, { subject: subject }) +
      '</div></section>';
    return html;
  }

  function readSvgCamera(svg) {
    if (!svg) return null;
    const vb = svg.viewBox.baseVal;
    return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  }

  function setSvgCamera(svg, cam) {
    if (!svg) return;
    svg.setAttribute('viewBox', [cam.x, cam.y, cam.w, cam.h].join(' '));
    const key = svg.getAttribute('data-map-key');
    ui.map.views[key] = { x: cam.x, y: cam.y, w: cam.w, h: cam.h };
    const pctEl = document.querySelector('[data-map-pct="' + key.replace(/"/g, '\\"') + '"]');
    if (pctEl) pctEl.textContent = mapZoomPctText(svg);
  }

  function clampCamera(vb, W, H) {
    const minW = Math.max(240, W / 4);
    const maxW = W * 1.28;
    let w = Math.min(maxW, Math.max(minW, vb.w));
    const k = w / vb.w;
    let h = vb.h * k;
    let x = vb.x, y = vb.y;
    x = w >= W ? (W - w) / 2 : Math.max(0, Math.min(W - w, x));
    y = h >= H ? (H - h) / 2 : Math.max(0, Math.min(H - h, y));
    return { x: x, y: y, w: w, h: h };
  }

  function zoomMapAt(svg, pt, factor) {
    const vb = readSvgCamera(svg);
    const W = Number(svg.getAttribute('data-base-w')) || 1000;
    const H = Number(svg.getAttribute('data-base-h')) || 600;
    if (!vb) return;
    const newW = Math.min(W * 1.28, Math.max(Math.max(240, W / 4), vb.w / factor));
    const k = newW / vb.w;
    const nx = pt.x - (pt.x - vb.x) * k;
    const ny = pt.y - (pt.y - vb.y) * k;
    setSvgCamera(svg, clampCamera({ x: nx, y: ny, w: newW, h: vb.h * k }, W, H));
  }

  function cancelMapAnim(saveCamera) {
    if (!ui.map.anim) return;
    const anim = ui.map.anim;
    if (anim.raf) cancelAnimationFrame(anim.raf);
    if (saveCamera) {
      const svg = document.querySelector('.map-svg[data-map-key="' + anim.key.replace(/"/g, '\\"') + '"]');
      const cam = readSvgCamera(svg);
      if (cam) ui.map.views[anim.key] = cam;
    }
    ui.map.anim = null;
  }

  function startPendingMapAnim() {
    if (!ui.map.pending) return;
    const pending = ui.map.pending;
    ui.map.pending = null;
    const svg = document.querySelector('.map-svg[data-map-key="' + pending.key.replace(/"/g, '\\"') + '"]');
    if (!svg) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce || !pending.from) {
      setSvgCamera(svg, pending.to);
      return;
    }
    const from = pending.from;
    const to = pending.to;
    const dur = 380;
    const start = performance.now();
    const token = { key: pending.key, raf: 0 };
    ui.map.anim = token;
    const step = (now) => {
      if (ui.map.anim !== token) return;
      const t = Math.min(1, (now - start) / dur);
      const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const cam = {
        x: from.x + (to.x - from.x) * e,
        y: from.y + (to.y - from.y) * e,
        w: from.w + (to.w - from.w) * e,
        h: from.h + (to.h - from.h) * e
      };
      setSvgCamera(svg, cam);
      if (t < 1) token.raf = requestAnimationFrame(step);
      else { ui.map.anim = null; ui.map.views[pending.key] = to; }
    };
    token.raf = requestAnimationFrame(step);
  }

  function mapNodeToggle(mapKey, nodeId) {
    const svg = document.querySelector('.map-svg[data-map-key="' + mapKey.replace(/"/g, '\\"') + '"]');
    cancelMapAnim(true);
    const from = readSvgCamera(svg);
    if (from) ui.map.views[mapKey] = from;
    const exp = !ui.map.open.has(nodeId);
    if (exp) ui.map.open.add(nodeId);
    else ui.map.open.delete(nodeId);

    let rootNode, W, H;
    if (mapKey === 'tree') {
      rootNode = buildTreeMap();
      const labs = layoutMapTree(rootNode);
      W = labs.W; H = labs.H;
    } else {
      const subject = mapKey.slice(5);
      rootNode = buildChapterMap(subject);
      const labs = layoutMapTree(rootNode);
      W = labs.W; H = labs.H;
    }
    const node = findMapNode(rootNode, nodeId);
    let box = null;
    if (node) {
      if (exp) box = subtreeBox(node);
      else {
        const parent = node.parent;
        if (parent) {
          const list = [parent].concat(parent.expanded ? (parent.children || []) : []);
          box = unionBox(list);
        } else box = nodeBox(node);
      }
    }
    const to = box ? clampCamera(focusCamera(box, W, H), W, H) : clampCamera(fitCamera(W, H), W, H);
    ui.map.views[mapKey] = from || to;
    ui.map.pending = { key: mapKey, from: from || to, to: to };
    render();
  }

  function mapToggleAll(btn) {
    const mapKey = btn.getAttribute('data-map-all');
    const subject = btn.getAttribute('data-map-subject') || (mapKey.startsWith('chap:') ? mapKey.slice(5) : '');
    const svg = document.querySelector('.map-svg[data-map-key="' + mapKey.replace(/"/g, '\\"') + '"]');
    cancelMapAnim(true);
    const from = readSvgCamera(svg);
    if (from) ui.map.views[mapKey] = from;
    const rootNode = mapKey === 'tree' ? buildTreeMap() : buildChapterMap(subject);
    const ids = mapExpandableIds(rootNode);
    const wantOpen = !ids.every((id) => ui.map.open.has(id));
    // 「全部收起」保留根节点可见，避免整张图缩成一个孤零零的根
    ids.forEach((id) => {
      if (wantOpen) ui.map.open.add(id);
      else if (id !== rootNode.id) ui.map.open.delete(id);
    });
    const newRoot = mapKey === 'tree' ? buildTreeMap() : buildChapterMap(subject);
    const labs = layoutMapTree(newRoot);
    const to = clampCamera(fitCamera(labs.W, labs.H), labs.W, labs.H);
    ui.map.views[mapKey] = from || to;
    ui.map.pending = { key: mapKey, from: from || to, to: to };
    render();
  }

  function clientToSvg(svg, clientX, clientY) {
    try {
      const pt = svg.createSVGPoint();
      pt.x = clientX; pt.y = clientY;
      const ctm = svg.getScreenCTM();
      if (!ctm) return { x: 0, y: 0 };
      const p = pt.matrixTransform(ctm.inverse());
      return { x: p.x, y: p.y };
    } catch (e) { return { x: 0, y: 0 }; }
  }

  function initMapInteractions(rootEl) {
    $$('.map-svg', rootEl).forEach((svg) => {
      const key = svg.getAttribute('data-map-key');
      const pointers = new Map();
      let pinchDist = 0;
      let pinchMid = null;
      let moved = false;
      let downTarget = null;
      let movedOnce = false;

      setSvgCamera(svg, readSvgCamera(svg));

      svg.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        cancelMapAnim(true);
        const vb = readSvgCamera(svg);
        if (!vb) return;
        const pt = clientToSvg(svg, ev.clientX, ev.clientY);
        const factor = ev.deltaY < 0 ? 1.13 : (1 / 1.13);
        zoomMapAt(svg, pt, factor);
      }, { passive: false });

      svg.addEventListener('pointerdown', (ev) => {
        if (ev.button != null && ev.button !== 0 && ev.pointerType === 'mouse') return;
        cancelMapAnim(true);
        try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* ignore */ }
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (pointers.size === 1) {
          moved = false;
          movedOnce = false;
          downTarget = ev.target;
        } else {
          moved = true;
          movedOnce = true;
          downTarget = null;
          const pts = Array.from(pointers.values());
          pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          pinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        }
      });

      svg.addEventListener('pointermove', (ev) => {
        if (!pointers.has(ev.pointerId)) return;
        const prev = pointers.get(ev.pointerId);
        pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
        if (pointers.size === 1) {
          const dx = ev.clientX - prev.x, dy = ev.clientY - prev.y;
          if (!moved && (Math.abs(dx) + Math.abs(dy) > 3)) { moved = true; movedOnce = true; }
          if (moved) {
            const vb = readSvgCamera(svg);
            if (!vb) return;
            const W = Number(svg.getAttribute('data-base-w')) || 1000;
            const H = Number(svg.getAttribute('data-base-h')) || 600;
            const rect = svg.getBoundingClientRect();
            const scaleX = vb.w / Math.max(1, rect.width);
            const scaleY = vb.h / Math.max(1, rect.height);
            const nx = vb.x - dx * scaleX;
            const ny = vb.y - dy * scaleY;
            setSvgCamera(svg, clampCamera({ x: nx, y: ny, w: vb.w, h: vb.h }, W, H));
          }
        } else if (pointers.size === 2) {
          const pts = Array.from(pointers.values());
          const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
          const vb = readSvgCamera(svg);
          if (vb && pinchDist > 0 && dist > 0) {
            const W = Number(svg.getAttribute('data-base-w')) || 1000;
            const H = Number(svg.getAttribute('data-base-h')) || 600;
            const pSvg = clientToSvg(svg, mid.x, mid.y);
            // 双指张开（dist 变大）应当放大内容，即 viewBox 变小：factor = dist / pinchDist
            zoomMapAt(svg, pSvg, dist / pinchDist);
            const vb2 = readSvgCamera(svg);
            if (vb2 && pinchMid) {
              const rect = svg.getBoundingClientRect();
              const scaleX = vb2.w / Math.max(1, rect.width);
              const scaleY = vb2.h / Math.max(1, rect.height);
              setSvgCamera(svg, clampCamera({ x: vb2.x - (mid.x - pinchMid.x) * scaleX, y: vb2.y - (mid.y - pinchMid.y) * scaleY, w: vb2.w, h: vb2.h }, W, H));
            }
          }
          pinchDist = dist;
          pinchMid = mid;
        }
      });

      const endPointer = (ev) => {
        if (!pointers.has(ev.pointerId)) return;
        const before = pointers.size;
        pointers.delete(ev.pointerId);
        if (pointers.size < 2) { pinchDist = 0; pinchMid = null; }
        if (ev.type === 'pointerup' && before === 1 && !movedOnce && downTarget) {
          const tg = downTarget.closest ? downTarget.closest('[data-map-toggle]') : null;
          const link = downTarget.closest ? downTarget.closest('[data-map-href]') : null;
          if (tg) { mapNodeToggle(key, tg.getAttribute('data-map-toggle')); return; }
          if (link) { cancelMapAnim(true); go(link.getAttribute('data-map-href')); return; }
        }
        if (pointers.size === 1) { moved = true; movedOnce = true; }
      };
      svg.addEventListener('pointerup', endPointer);
      svg.addEventListener('pointercancel', endPointer);
    });
  }

  function zoomButton(btn) {
    const key = btn.getAttribute('data-map-target');
    const svg = document.querySelector('.map-svg[data-map-key="' + key.replace(/"/g, '\\"') + '"]');
    if (!svg) return;
    cancelMapAnim(true);
    const vb = readSvgCamera(svg);
    if (!vb) return;
    const action = btn.getAttribute('data-map-zoom');
    if (action === 'fit') {
      const W = Number(svg.getAttribute('data-base-w')) || 1000;
      const H = Number(svg.getAttribute('data-base-h')) || 600;
      const from = vb, to = fitCamera(W, H);
      ui.map.pending = { key: key, from: from, to: to };
      startPendingMapAnim();
      return;
    }
    const rect = svg.getBoundingClientRect();
    const center = clientToSvg(svg, rect.left + rect.width / 2, rect.top + rect.height / 2);
    zoomMapAt(svg, center, action === 'in' ? 1.22 : (1 / 1.22));
  }

  /* ---------------- WPS 本地打开 ---------------- */
  const isLocalMode = () => location.protocol === 'file:';

  function wpsHref(token) {
    try {
      const bytes = new TextEncoder().encode(String(token || ''));
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      return 'kbwps://open?p=' + b64;
    } catch (e) {
      return '#';
    }
  }

  const encodeBookPath = (rel) => String(rel || '').split('/').map(encodeURIComponent).join('/');
  const fmtSize = (kb) => {
    const n = Number(kb) || 0;
    return n >= 1024 ? (n / 1024).toFixed(1) + ' MB' : n + ' KB';
  };

  /* ---------------- 电子书库 ---------------- */
  function viewBooks(params) {
    const subjectParam = (params.get('subject') || '').trim();
    const q = (params.get('q') || '').trim();
    const isLocal = isLocalMode();
    if (!ui.books.inited) {
      ui.books.open['高等数学'] = true;
      ui.books.inited = true;
    }
    const subjects = SUBJECT_ORDER.filter((s) => BOOKS.some((b) => b.subject === s));
    BOOKS.forEach((b) => { if (b.subject && !subjects.includes(b.subject)) subjects.push(b.subject); });
    const ql = q.toLowerCase();
    const matches = (b) => (!ql || String(b.title).toLowerCase().includes(ql) || String(b.group).toLowerCase().includes(ql));
    const filtered = BOOKS.filter((b) => (!subjectParam || b.subject === subjectParam) && matches(b));
    const shownSubjects = subjects.filter((s) => filtered.some((b) => b.subject === s));

    let html = '<div class="page-head"><h1>电子书库</h1><p class="page-sub">共 ' + BOOKS.length + ' 本 PDF · 按 6 个科目分书架收纳 · 本地默认用 WPS 打开</p></div>';
    if (isLocal) {
      html += '<div class="book-tip">📂 当前是<b>本地打开</b>：点「WPS 打开」会直接调用本机 WPS（第一次浏览器会问「是否打开 WPS Office」，点允许即可）；旁边小按钮可临时用浏览器打开。若没反应，先双击一次 <code>打开本地版知识库.bat</code> 注册协议。</div>';
    } else {
      html += '<div class="book-tip offline">🌐 当前是<b>在线访问</b>（GitHub Pages）：PDF 原件都在你电脑本地、没有上传 GitHub，在线只显示书名与分类。要用 WPS 打开，请在电脑上双击知识库文件夹根目录的 <code>打开本地版知识库.bat</code>（或直接双击 <code>docs\\index.html</code>）。</div>';
    }

    html += '<form class="book-tools" data-route-form="q">' +
      '<input type="search" name="q" value="' + esc(q) + '" placeholder="搜索书名 / 分类…" />' +
      '<button class="btn btn-primary" type="submit">搜索</button></form>';

    let chips = '<div class="group-chips"><a class="chip-btn' + (!subjectParam ? ' active' : '') + '" href="' + hashWith('/books', { subject: '', q: q }) + '">全部 <em>' + BOOKS.length + '</em></a>';
    subjects.forEach((s) => {
      const n = BOOKS.filter((b) => b.subject === s).length;
      chips += '<a class="chip-btn' + (subjectParam === s ? ' active' : '') + '" data-book-chip="' + esc(s) + '" href="' + hashWith('/books', { subject: s, q: q }) + '">' +
        esc(subjectMeta(s, '').title) + ' <em>' + n + '</em></a>';
    });
    chips += '</div>';
    html += '<div class="list-tools-row">' + chips + '</div>';

    const allOpen = shownSubjects.length > 0 && shownSubjects.every((s) => q ? true : !!ui.books.open[s]);
    if (!q && shownSubjects.length) {
      html += '<div class="books-all-row"><button type="button" class="collapse-all-btn" data-books-all="1">' + (allOpen ? '全部收起' : '全部展开') + '</button></div>';
    }

    if (!filtered.length) {
      html += '<div class="empty">没有找到匹配的书。</div>';
      return html;
    }

    shownSubjects.forEach((s) => {
      const meta = subjectMeta(s, '');
      const list = filtered.filter((b) => b.subject === s);
      const sizeKB = list.reduce((sum, b) => sum + (Number(b.sizeKB) || 0), 0);
      const open = q ? true : !!ui.books.open[s];
      const pal = subjectPalIndex(s);
      const groups = [];
      list.forEach((b) => { if (!groups.includes(b.group)) groups.push(b.group); });
      html += '<section class="book-shelf card pal-' + pal + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="book-shelf-head" data-toggle-books="' + esc(s) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="subject-stamp small">' + esc(meta.stamp) + '</span>' +
          '<span class="book-shelf-title"><b>' + esc(meta.title) + '</b><small>' + esc(meta.subtitle || s) + ' · ' + list.length + ' 本 · ' + fmtSize(sizeKB) + '</small></span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>';
      if (open) {
        html += '<div class="book-shelf-body">';
        groups.forEach((gr) => {
          const gList = list.filter((b) => b.group === gr);
          html += '<div class="book-group-block"><div class="book-group-title"><span>' + esc(gr) + '</span><em>' + gList.length + '</em></div><div class="book-list">' +
            gList.map((b) => {
              const main = '<span class="book-ico">' + (isLocal ? '📖' : '📕') + '</span>' +
                '<span class="book-main"><span class="book-title">' + esc(b.title) + '</span>' +
                '<span class="book-meta">' + esc(b.group) + ' · ' + fmtSize(b.sizeKB) + '</span></span>';
              if (isLocal) {
                const token = b.key || b.file;
                let row = '<div class="book-row"><a class="book-item book-wps" href="' + wpsHref(token) + '" title="用本机 WPS 打开">' + main + '<span class="book-open">WPS 打开 ↗</span></a>';
                if (b.file) row += '<a class="book-alt" href="' + encodeBookPath(b.file) + '" target="_blank" rel="noopener" title="在浏览器新标签页打开">浏览器</a>';
                return row + '</div>';
              }
              return '<div class="book-item disabled" data-local-book="1" role="button" tabindex="0" title="点击查看怎么打开本地 PDF">' + main + '<span class="local-only">仅本机</span></div>';
            }).join('') +
            '</div></div>';
        });
        html += '</div>';
      }
      html += '</section>';
    });
    return html;
  }

  /* ---------------- 拓展资料（初三数学 / 高中物理必修三） ---------------- */
  function findTopic(id) { return RESOURCES.find((t) => t.id === id) || null; }
  function findResourceItem(topic, itemId) {
    if (!topic) return null;
    for (const b of (topic.branches || [])) {
      for (const it of (b.items || [])) {
        if (it.id === itemId) return { branch: b, item: it };
      }
    }
    return null;
  }

  const KIND_LABEL = { pdf: 'PDF', word: 'Word', gallery: '图片卷', text: '文本', note: '站内笔记', wordpair: '举一反三' };

  function localWpsAction(key, label, small) {
    if (!key) return '';
    if (isLocalMode()) {
      return '<a class="btn btn-sm btn-primary' + (small ? ' btn-compact' : '') + '" href="' + wpsHref(key) + '" title="用本机 WPS 打开">' + esc(label) + '</a>';
    }
    return '<span class="local-only">仅本机</span>';
  }

  function resourceFileCard(item) {
    const kind = KIND_LABEL[item.kind] || '资料';
    return '<article class="res-card res-file">' +
      '<div class="res-card-top"><span class="res-kind res-kind-' + esc(item.kind) + '">' + esc(kind) + '</span>' +
      (item.sizeKB ? '<span class="res-size">' + fmtSize(item.sizeKB) + '</span>' : '') + '</div>' +
      '<h3 class="res-title">' + esc(item.title) + '</h3>' +
      (item.note ? '<p class="res-note">' + esc(item.note) + '</p>' : '') +
      '<div class="res-actions">' + localWpsAction(item.key, 'WPS 打开 ↗') + '</div>' +
      '</article>';
  }

  function resourceWordPairCard(item) {
    const hasT = !!item.teacherKey;
    return '<article class="res-card res-pair">' +
      '<div class="res-card-top"><span class="res-kind res-kind-word">举一反三</span>' +
      (item.sizeKB ? '<span class="res-size">' + fmtSize(item.sizeKB) + '</span>' : '') + '</div>' +
      '<h3 class="res-title">' + esc(item.title) + '</h3>' +
      '<p class="res-note">Word 讲义 · 本机默认用 WPS 打开（学生版 / 教师版）</p>' +
      '<div class="res-actions">' +
        localWpsAction(item.studentKey, '学生版 ↗', true) +
        (hasT ? localWpsAction(item.teacherKey, '教师版 ↗', true) : '<span class="local-only">教师版待补充</span>') +
      '</div></article>';
  }

  function resourceCard(item, topicId) {
    if (item.kind === 'gallery') {
      const cover = (item.images || [])[0] || '';
      return '<a class="res-card res-gallery" href="' + hashWith('/gallery', { topic: topicId, item: item.id }) + '">' +
        '<div class="res-cover"><img src="' + esc(encodeBookPath(cover)) + '" alt="' + esc(item.title) + '" loading="lazy" /></div>' +
        '<div class="res-card-top"><span class="res-kind res-kind-gallery">图片卷</span><span class="res-size">' + (item.pages || 0) + ' 页 · ' + fmtSize(item.sizeKB) + '</span></div>' +
        '<h3 class="res-title">' + esc(item.title) + '</h3>' +
        '<div class="res-actions"><span class="res-go">浏览原卷 →</span></div></a>';
    }
    if (item.kind === 'text' || item.kind === 'note') {
      const label = item.kind === 'note' ? '站内笔记' : '文本';
      return '<a class="res-card res-read" href="' + hashWith('/resources', { topic: topicId, read: item.id }) + '">' +
        '<div class="res-card-top"><span class="res-kind res-kind-' + esc(item.kind) + '">' + label + '</span>' +
        (item.sizeKB ? '<span class="res-size">' + fmtSize(item.sizeKB) + '</span>' : '') + '</div>' +
        '<h3 class="res-title">' + esc(item.title) + '</h3>' +
        '<p class="res-note">' + (item.kind === 'note' ? 'Obsidian 笔记已整理成站内页面，点开直接读' : '文字版试卷，点开即可在线读题') + '</p>' +
        '<div class="res-actions"><span class="res-go">在线阅读 →</span></div></a>';
    }
    if (item.kind === 'wordpair') return resourceWordPairCard(item);
    return resourceFileCard(item);
  }

  function resourceTopicOverview() {
    let html = '<div class="page-head"><h1>拓展资料</h1><p class="page-sub">初三数学 · 高中物理必修三：按「科目 → 资料类型 → 分组」分好类，点开就能用。</p></div>';
    if (!RESOURCES.length) return html + '<div class="empty">暂无拓展资料。</div>';
    html += '<div class="res-topic-grid">' + RESOURCES.map((t, i) => {
      const c = resourceCounts(t);
      const pal = EXT_TOPIC_PAL[t.id] || ((i % 6) + 1);
      return '<a class="res-topic-card card pal-' + pal + '" href="' + hashWith('/resources', { topic: t.id }) + '">' +
        '<span class="res-topic-top"><span class="subject-stamp">' + esc(t.stamp || t.name.slice(0, 1)) + '</span><span class="subject-cat">' + c.items + ' 份资料</span></span>' +
        '<span class="res-topic-title">' + esc(t.name) + '</span>' +
        '<span class="res-topic-sub">' + esc(t.subtitle || '') + '</span>' +
        '<span class="res-topic-branches">' + (t.branches || []).slice(0, 4).map((b) => esc(b.name)).join(' · ') + '</span>' +
        '<span class="subject-foot"><span>' + c.branches + ' 个资料分支</span><span class="subject-go">查看资料 →</span></span></a>';
    }).join('') + '</div>';
    return html;
  }

  function resourceReader(topic, found) {
    const item = found.item;
    const isNote = item.kind === 'note';
    let body;
    if (isNote) {
      body = '<div class="prose resource-prose">' + renderMarkdown(item.content || '') + '</div>';
    } else {
      body = '<pre class="resource-text">' + esc(item.content || '') + '</pre>';
    }
    return '<a class="back-link" href="' + hashWith('/resources', { topic: topic.id }) + '">← 返回' + esc(topic.name) + '</a>' +
      '<article class="entry-detail card resource-reader">' +
      '<header class="entry-head"><div class="entry-card-top">' +
        '<span class="res-kind res-kind-' + esc(item.kind) + '">' + (isNote ? '站内笔记' : '文本试卷') + '</span>' +
        '<span class="crumb">' + esc(topic.name) + ' · ' + esc(found.branch.name) + '</span></div>' +
        '<h1>' + esc(item.title) + '</h1></header>' + body + '</article>';
  }

  function viewResources(params) {
    const topicId = params.get('topic') || '';
    const readId = params.get('read') || '';
    if (!topicId) return resourceTopicOverview();
    const topic = findTopic(topicId);
    if (!topic) return resourceTopicOverview();
    if (readId) {
      const found = findResourceItem(topic, readId);
      if (found && (found.item.kind === 'note' || found.item.kind === 'text')) return resourceReader(topic, found);
    }
    const branchParam = params.get('branch') || '';
    const branches = topic.branches || [];
    const c = resourceCounts(topic);
    const isLocal = isLocalMode();

    let html = '<a class="back-link" href="#/resources">← 全部拓展资料</a>' +
      '<div class="res-head pal-' + (EXT_TOPIC_PAL[topic.id] || 1) + '">' +
        '<span class="subject-stamp">' + esc(topic.stamp || topic.name.slice(0, 1)) + '</span>' +
        '<div class="res-head-main"><h1>' + esc(topic.name) + '</h1><p class="page-sub">' + esc(topic.subtitle || '') + ' · ' + c.branches + ' 个分支 · ' + c.items + ' 份资料</p></div>' +
      '</div>';
    if (isLocal) {
      html += '<div class="book-tip">📂 当前是<b>本地打开</b>：PDF / Word 点按钮默认调用本机 WPS（第一次浏览器会问是否打开 WPS Office，点允许即可）；图片卷、文本和笔记可直接在网页看。</div>';
    } else {
      html += '<div class="book-tip offline">🌐 当前是<b>在线访问</b>：图片卷、文本试卷和站内笔记可直接在线看；PDF / Word 原件只在你电脑本地，在线会标为「仅本机」。要打开请用本地版 <code>打开本地版知识库.bat</code>。</div>';
    }

    const allOpen = branches.length > 0 && branches.every((b) => {
      const k = topic.id + '|' + b.id;
      if (Object.prototype.hasOwnProperty.call(ui.res, k)) return !!ui.res[k];
      return !branchParam && branches[0] && branches[0].id === b.id;
    });
    html += '<div class="list-tools-row res-toolbar"><div class="res-tip-inline">' + esc(topic.name) + ' · 共 ' + c.items + ' 份资料，可逐组折叠</div>' +
      '<button type="button" class="collapse-all-btn" data-all-res="' + esc(topic.id) + '">' + (allOpen ? '全部收起' : '全部展开') + '</button></div>';

    html += branches.map((b, bi) => {
      const k = topic.id + '|' + b.id;
      const open = Object.prototype.hasOwnProperty.call(ui.res, k) ? !!ui.res[k] : (branchParam ? b.id === branchParam : bi === 0);
      const items = b.items || [];
      let bh = '<section class="res-branch card pal-' + (EXT_TOPIC_PAL[topic.id] || 1) + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="res-branch-head" data-toggle-res="' + esc(k) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="res-branch-title"><b>' + esc(b.name) + '</b><small>' + esc(b.desc || '') + '</small></span>' +
          '<span class="res-branch-count">' + items.length + ' 份</span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>';
      if (open) {
        bh += '<div class="res-grid">' + items.map((it) => resourceCard(it, topic.id)).join('') + '</div>';
      }
      bh += '</section>';
      return bh;
    }).join('');
    return html;
  }

  function viewGallery(params) {
    const topic = findTopic(params.get('topic') || '');
    const found = topic ? findResourceItem(topic, params.get('item') || '') : null;
    if (!found || found.item.kind !== 'gallery') return notFound('找不到这套试卷图片');
    const item = found.item;
    let html = '<a class="back-link" href="' + hashWith('/resources', { topic: topic.id, branch: found.branch.id }) + '">← 返回' + esc(topic.name) + '</a>' +
      '<div class="page-head"><h1>' + esc(item.title) + '</h1><p class="page-sub">' + esc(found.branch.name) + ' · 共 ' + (item.images || []).length + ' 页 · 点击图片放大查看</p></div>' +
      '<div class="gallery-grid">' +
      (item.images || []).map((src, i) => '<figure class="gallery-item"><img src="' + esc(encodeBookPath(src)) + '" alt="' + esc(item.title) + ' 第 ' + (i + 1) + ' 页" data-zoom loading="lazy" /><figcaption>第 ' + (i + 1) + ' 页</figcaption></figure>').join('') +
      '</div>';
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
        const size = fmtSize(f.sizeKB);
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
      return '<span class="stage-step stage-' + (i + 1) + (on ? ' active' : '') + '">' +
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
    const pal = subjectPalIndex(subjectOf(e));
    if (info.doneToday) {
      const d = diffDays(today, info.next);
      const nextText = d < 0 ? '已排期 ' + info.next : (d === 0 ? '今天' : (d === 1 ? '明天（' + info.next + '）' : d + ' 天后（' + info.next + '）'));
      return '<div class="review-row done pal-' + pal + '">' +
        '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
        '<span class="r-meta">' + esc(subject) + ' · 今天已复习 · 下一轮：' + esc(nextText) + '</span></span>' +
        reviewButtonHtml(e, true) + '</div>';
    }
    const d = diffDays(today, info.next);
    const when = d < 0 ? '已逾期 ' + (-d) + ' 天' : (d === 0 ? '今天到期' : (d === 1 ? '明天' : d + ' 天后（' + info.next + '）'));
    return '<div class="review-row pal-' + pal + '">' +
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
    const isLocal = isLocalMode();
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
    if (path === '/resources') return '拓展资料';
    if (path === '/gallery') return '试卷图片';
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
    else if (path === '/weak') html = viewWeak(route.params);
    else if (path === '/map') html = viewMap(route.params);
    else if (path === '/books') html = viewBooks(route.params);
    else if (path === '/files') html = viewFiles(route.params);
    else if (path === '/resources') html = viewResources(route.params);
    else if (path === '/gallery') html = viewGallery(route.params);
    else if (path === '/review') html = viewReview();
    else if (path === '/ai') html = viewAi();
    else html = notFound(path);

    viewEl.innerHTML = html;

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
    if (path === '/map') {
      initMapInteractions(viewEl);
      startPendingMapAnim();
    } else {
      ui.map.pending = null;
    }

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
      toast('这份 PDF / Word 原件在你电脑本地（没上传 GitHub）：请在电脑上双击「打开本地版知识库.bat」或 docs/index.html，再点 WPS 打开', 5200);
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

    // ---- 薄弱点展开 / 全部展开
    const tw = t.closest('[data-toggle-weak]');
    if (tw) {
      const k = tw.getAttribute('data-toggle-weak');
      ui.weak[k] = !ui.weak[k];
      render();
      return;
    }
    const aw = t.closest('[data-all-weak]');
    if (aw) {
      const scope = aw.getAttribute('data-all-weak');
      const groups = weakGroups();
      const targetList = scope === 'weak' ? (function () {
        const sel = parseHash().params.get('subject') || '';
        return sel ? groups.filter((g) => g.subject === sel) : groups;
      })() : groups;
      const want = !weakAllOpen(targetList, scope);
      targetList.forEach((g) => { if (g.stats.length > 3) ui.weak[scope + '|' + g.subject] = want; });
      render();
      return;
    }

    // ---- 首页拓展资料手风琴 / 全部展开
    const te = t.closest('[data-toggle-ext]');
    if (te) {
      const id = te.getAttribute('data-toggle-ext');
      ui.ext[id] = !ui.ext[id];
      render();
      return;
    }
    const ae = t.closest('[data-all-ext]');
    if (ae) {
      const want = !(RESOURCES.length && RESOURCES.every((x) => !!ui.ext[x.id]));
      RESOURCES.forEach((x) => { ui.ext[x.id] = want; });
      render();
      return;
    }

    // ---- 电子书库手风琴 / 全部展开
    const tb = t.closest('[data-toggle-books]');
    if (tb) {
      const s = tb.getAttribute('data-toggle-books');
      ui.books.open[s] = !ui.books.open[s];
      render();
      return;
    }
    const ab = t.closest('[data-books-all]');
    if (ab) {
      const route = parseHash();
      const subjectParam = route.params.get('subject') || '';
      const subjects = SUBJECT_ORDER.filter((s) => BOOKS.some((b) => b.subject === s));
      const shown = subjectParam ? subjects.filter((s) => s === subjectParam) : subjects;
      const allOpen = shown.every((s) => !!ui.books.open[s]);
      shown.forEach((s) => { ui.books.open[s] = !allOpen; });
      render();
      return;
    }
    const bc = t.closest('[data-book-chip]');
    if (bc) {
      ui.books.open[bc.getAttribute('data-book-chip')] = true;
      // 让链接自己改路由，hashchange 后按已打开状态渲染
      return;
    }

    // ---- 拓展资料分支折叠 / 全部展开
    const tr = t.closest('[data-toggle-res]');
    if (tr) {
      const k = tr.getAttribute('data-toggle-res');
      const parts = k.split('|');
      const topic = findTopic(parts[0]);
      if (topic) {
        const branchParam = parseHash().params.get('branch') || '';
        const branches = topic.branches || [];
        const current = Object.prototype.hasOwnProperty.call(ui.res, k)
          ? !!ui.res[k]
          : (branchParam ? parts[1] === branchParam : branches[0] && branches[0].id === parts[1]);
        // 先把同页其他分支的当前显示状态落盘，避免展开/收起某一组时其他组被重置
        branches.forEach((b, bi) => {
          const kk = topic.id + '|' + b.id;
          if (!Object.prototype.hasOwnProperty.call(ui.res, kk)) {
            ui.res[kk] = branchParam ? b.id === branchParam : bi === 0;
          }
        });
        ui.res[k] = !current;
      }
      render();
      return;
    }
    const ar = t.closest('[data-all-res]');
    if (ar) {
      const topic = findTopic(ar.getAttribute('data-all-res'));
      if (topic) {
        const branchParam = parseHash().params.get('branch') || '';
        const branches = topic.branches || [];
        branches.forEach((b, bi) => {
          const kk = topic.id + '|' + b.id;
          if (!Object.prototype.hasOwnProperty.call(ui.res, kk)) {
            ui.res[kk] = branchParam ? b.id === branchParam : bi === 0;
          }
        });
        const allOpen = branches.every((b) => !!ui.res[topic.id + '|' + b.id]);
        branches.forEach((b) => { ui.res[topic.id + '|' + b.id] = !allOpen; });
      }
      render();
      return;
    }

    // ---- 导图缩放按钮 / 全部展开收起
    const mz = t.closest('[data-map-zoom]');
    if (mz) { zoomButton(mz); return; }
    const ma = t.closest('[data-map-all]');
    if (ma) { mapToggleAll(ma); return; }

    if (t.closest('[data-copy-prompt]')) { copyText(buildPrompt(), '已复制：去粘贴给 AI 吧'); return; }
    if (t.closest('[data-copy-protocol]')) { copyText(String(AI.text || ''), '已复制协议全文'); return; }
  });

  document.addEventListener('change', (ev) => {
    const f = ev.target.closest('select[data-filter]');
    if (f) {
      const name = f.getAttribute('data-filter');
      const val = f.value;
      if (name === 'subject') {
        // 换学科时清空不属于新学科的章节
        const r = parseHash();
        const chapter = r.params.get('chapter') || '';
        const patch = { subject: val };
        if (chapter) {
          const chs = val ? chaptersForSubject(val) : [];
          if (!val || !chapterMatches(chapter, chapter.replace(/^.*\|\|/, '')) || !chs.some((c) => chapterMatches(c, chapter.replace(/^.*\|\|/, '')))) {
            patch.chapter = '';
          }
        }
        updateRoute(patch);
        return;
      }
      if (name === 'chapter' && val.indexOf('||') > 0) {
        const p = val.split('||');
        updateRoute({ subject: p[0], chapter: p.slice(1).join('||') });
        return;
      }
      const patch = {};
      patch[name] = val;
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