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
  const INTERVALS = [1, 3, 7, 15, 30];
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

  function weakStats() {
    const map = new Map();
    ENTRIES.forEach((e) => {
      (e.weaknesses || []).forEach((w) => {
        if (!map.has(w)) map.set(w, []);
        map.get(w).push(e.id);
      });
    });
    return Array.from(map.entries())
      .map(([text, ids]) => ({ text: text, ids: ids, count: ids.length }))
      .sort((a, b) => b.count - a.count || a.text.localeCompare(b.text, 'zh'));
  }

  function weakRow(w, i, max) {
    return '<a class="weak-row" href="' + hashWith('/entries', { weak: w.text }) + '">' +
      '<span class="weak-rank">' + (i + 1) + '</span>' +
      '<span class="weak-main"><span class="weak-text">' + esc(w.text) + '</span>' +
      '<span class="weak-bar"><i style="width:' + Math.max(6, Math.round(w.count / max * 100)) + '%"></i></span></span>' +
      '<span class="weak-count">' + w.count + ' 题</span></a>';
  }

  function entryCard(e) {
    const st = effStatus(e);
    const tags = (e.tags || []).map((t) => '<span class="tag">' + esc(t) + '</span>').join('');
    return '<a class="entry-card" href="#/entry/' + encodeURIComponent(e.id) + '">' +
      '<div class="entry-card-top">' +
        '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="crumb">' + esc(e.domain) + (e.subject ? ' · ' + esc(e.subject) : '') + (e.chapter ? ' · ' + esc(e.chapter) : '') + '</span>' +
        '<span class="status-pill st-' + statusClass(st) + '">' + esc(st) + '</span>' +
      '</div>' +
      '<h3>' + esc(e.title) + '</h3>' +
      '<p class="entry-summary">' + esc(e.summary || '') + '</p>' +
      '<div class="entry-card-foot"><span>' + esc(e.date || '') + '</span>' +
        (e.source ? '<span class="dot">·</span><span>' + esc(e.source) + '</span>' : '') +
        (tags ? '<span class="dot">·</span>' + tags : '') +
      '</div>' +
      '</a>';
  }

  /* ---------------- 首页 ---------------- */
  function viewHome() {
    const today = todayStr();
    const typed = (t) => ENTRIES.filter((e) => e.type === t).length;
    const domainMap = {};
    ENTRIES.forEach((e) => {
      const d = e.domain || '未分类';
      domainMap[d] = (domainMap[d] || 0) + 1;
    });
    const domains = Object.keys(domainMap).sort((a, b) => domainMap[b] - domainMap[a]);
    const maxD = Math.max(1, ...domains.map((d) => domainMap[d]));
    const weaks = weakStats();
    const due = ENTRIES.filter((e) => dueDateOf(e) <= today).length;
    const recent = ENTRIES.slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || String(b.id).localeCompare(String(a.id)))
      .slice(0, 5);

    let html = '';
    html += '<section class="hero"><div><h1>我的知识库</h1>' +
      '<p>题目 · 知识卡 · 笔记 · 实验记录 · 项目 —— 一处记录，多端查看，AI 一起维护</p></div>' +
      '<div class="hero-actions"><a class="btn btn-ghost" href="#/entries">浏览条目</a>' +
      '<a class="btn btn-ghost" href="#/review">今日复习' + (due ? '（' + due + '）' : '') + '</a></div></section>';

    html += '<div class="stats">' +
      '<a class="card stat" href="#/entries"><span class="num">' + ENTRIES.length + '</span><span class="lbl">条目总数</span><span class="sub">题目 ' + typed('题目') + ' · 知识卡 ' + typed('知识卡') + '</span></a>' +
      '<a class="card stat" href="#/map"><span class="num">' + domains.length + '</span><span class="lbl">领域</span><span class="sub">科目 / 课程 / 项目</span></a>' +
      '<a class="card stat" href="#/weak"><span class="num">' + weaks.length + '</span><span class="lbl">薄弱知识点</span><span class="sub">来自题目解析记录</span></a>' +
      '<a class="card stat" href="#/review"><span class="num">' + due + '</span><span class="lbl">今日待复习</span><span class="sub">按 1 / 3 / 7 / 15 / 30 天</span></a>' +
      '</div>';

    html += '<section class="section"><div class="section-head"><h2>领域分布</h2><a class="more" href="#/map">看知识导图 →</a></div>';
    if (!domains.length) {
      html += '<div class="empty">还没有条目。把题目或笔记发给我，或按 AI_PROTOCOL.md 在 content 下新建 .md 文件。</div>';
    } else {
      html += '<div class="domain-grid">' + domains.map((d) =>
        '<a class="domain-card card" href="' + hashWith('/entries', { domain: d }) + '">' +
          '<span class="domain-name">' + esc(d) + '</span>' +
          '<span class="domain-cnt">' + domainMap[d] + '</span>' +
          '<span class="domain-bar"><i style="width:' + Math.round(domainMap[d] / maxD * 100) + '%"></i></span>' +
        '</a>').join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><h2>最近更新</h2><a class="more" href="#/entries">全部条目 →</a></div>';
    if (!recent.length) html += '<div class="empty">暂无条目</div>';
    else {
      html += '<div class="mini-list">' + recent.map((e) =>
        '<a class="mini-row" href="#/entry/' + encodeURIComponent(e.id) + '">' +
          '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
          '<span class="mini-title">' + esc(e.title) + '</span>' +
          '<span class="mini-date">' + esc(e.date || '') + '</span>' +
        '</a>').join('') + '</div>';
    }
    html += '</section>';

    html += '<section class="section"><div class="section-head"><h2>薄弱知识点 Top 5</h2><a class="more" href="#/weak">薄弱点中心 →</a></div>';
    if (!weaks.length) {
      html += '<div class="empty">题目正文里写了「## 薄弱点」小节后，这里会自动汇总。</div>';
    } else {
      const maxW = Math.max(...weaks.map((w) => w.count));
      html += '<div class="weak-list">' + weaks.slice(0, 5).map((w, i) => weakRow(w, i, maxW)).join('') + '</div>';
    }
    html += '</section>';
    return html;
  }

  /* ---------------- 条目列表 ---------------- */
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

    let html = '<div class="page-head"><h1>全部条目</h1><p class="page-sub">共 ' + ENTRIES.length + ' 条 · 当前筛选出 ' + list.length + ' 条</p></div>';

    html += '<form class="card toolbar" data-route-form="q">' +
      '<input type="search" name="q" value="' + esc(f.q) + '" placeholder="在标题、标签、正文中搜索…" />' +
      '<button class="btn btn-primary" type="submit">搜索</button>' +
      selHtml('domain', '领域', domains, f.domain) +
      selHtml('subject', '学科', subjects, f.subject) +
      selHtml('chapter', '章节', chapters, f.chapter) +
      selHtml('type', '类型', TYPES, f.type) +
      selHtml('status', '状态', STATUSES, f.status) +
      (Object.values(f).some((v) => v) ? '<a class="btn btn-ghost" href="#/entries">清除筛选</a>' : '') +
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
      ? list.map(entryCard).join('')
      : '<div class="empty">没有符合条件的条目。<br><small>试试清除筛选，或换一个关键词。</small></div>') + '</div>';
    return html;
  }

  /* ---------------- 条目详情 ---------------- */
  function viewEntry(id) {
    const e = ENTRIES.find((x) => x.id === id);
    if (!e) return notFound('找不到这条内容（id: ' + id + '）');
    const st = effStatus(e);
    const rev = state.reviews[e.id];
    const revText = rev ? ('上次复习 ' + rev.last + ' · 下次回看 ' + rev.next) : ('录入于 ' + (e.date || '') + ' · 尚未复习');
    const imgs = (e.images || []).map((img) =>
      '<figure class="entry-figure"><img class="entry-img" src="' + esc(img) + '" alt="' + esc(e.title) + ' 配图" data-zoom loading="lazy" /></figure>').join('');

    let html = '<a class="back-link" href="#/entries">← 返回条目列表</a>';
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
      '<button type="button" class="btn btn-primary" data-review-done="' + esc(e.id) + '">✓ 已复习</button>' +
      '<button type="button" class="btn" data-toggle-raw>查看原文 .md</button></div>';
    html += '<div class="review-info">' + esc(revText) + ' · 文件：' + esc(e.file || '') + '</div></header>';
    html += imgs;
    html += '<div class="prose">' + renderMarkdown(e.body) + '</div>';
    if (e.raw) html += '<pre id="raw-box" class="raw-md" hidden>' + esc(e.raw) + '</pre>';
    html += '</article>';
    return html;
  }

  /* ---------------- 薄弱点中心 ---------------- */
  function viewWeak() {
    const stats = weakStats();
    let html = '<div class="page-head"><h1>薄弱点中心</h1><p class="page-sub">汇总每道题「## 薄弱点」里写过的问题，按出现次数排序；点一条查看相关题目。</p></div>';
    if (!stats.length) return html + '<div class="empty">还没有薄弱点记录。<br>题目正文写了「## 薄弱点」小节后会自动出现在这里。</div>';
    const max = Math.max(...stats.map((w) => w.count));
    html += '<div class="weak-list">' + stats.map((w, i) => weakRow(w, i, max)).join('') + '</div>';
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
    const dm = {};
    ENTRIES.forEach((e) => {
      const d = e.domain || '未分类';
      dm[d] = (dm[d] || 0) + 1;
    });
    const domainNodes = Object.keys(dm).map((d) => ({ label: d, count: dm[d], href: hashWith('/entries', { domain: d }) }));
    const chapterNodes = GAOSHU_CHAPTERS.map(([no, name]) => {
      const count = ENTRIES.filter((e) => String(e.chapter || '').includes(no) || String(e.chapter || '').includes(name)).length;
      return { label: no + ' ' + name, count: count, href: hashWith('/entries', { chapter: no }) };
    });
    let html = '<div class="page-head"><h1>知识导图</h1><p class="page-sub">节点的颜色越深 = 条目越多；点节点可以查看对应的条目。</p></div>';
    html += '<div class="map-wrap"><h2>领域地图</h2><p class="map-tip">考研四科、大学课程、实验与项目、通用笔记……随内容增加自动长出来。</p>' +
      svgMap('我的知识库（' + ENTRIES.length + '）', domainNodes) + '</div>';
    html += '<div class="map-wrap"><h2>高等数学 · 章节地图</h2><p class="map-tip">按课件章节：函数极限连续 → 一元微分 → 一元积分 → 常微分方程 → 多元微分 → 二重积分 → 无穷级数 → 空间解析几何 → 多元积分。</p>' +
      svgMap('高等数学', chapterNodes) + '</div>';
    html += '<p class="ai-hint">线代 / 概率 / 各门专业课的导图，等对应条目多起来后再补。</p>';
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

  /* ---------------- 复习计划 ---------------- */
  function dueDateOf(e) {
    const rev = state.reviews[e.id];
    if (rev && rev.next) return rev.next;
    return addDays(e.date || todayStr(), 1);
  }

  function recordReview(id) {
    const today = todayStr();
    const cur = state.reviews[id] || { step: 0 };
    const nextStep = Math.min((cur.step || 0) + 1, INTERVALS.length - 1);
    const next = addDays(today, INTERVALS[nextStep]);
    state.reviews[id] = { step: nextStep, last: today, next: next };
    saveState();
    return '已记录复习，下次回看：' + next;
  }

  function reviewRow(r, today) {
    const e = r.e;
    const d = diffDays(today, r.next);
    const when = d <= 0 ? '今天到期' : (d === 1 ? '明天' : d + ' 天后（' + r.next + '）');
    return '<div class="review-row">' +
      '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
      '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
      '<span class="r-meta">' + esc(e.domain + (e.subject ? ' · ' + e.subject : '')) + ' · ' + when +
      (r.rev ? ' · 已复习 ' + r.rev.step + ' 次' : '') + '</span></span>' +
      '<button type="button" class="btn btn-sm btn-primary" data-review-done="' + esc(e.id) + '">已复习</button></div>';
  }

  function viewReview() {
    const today = todayStr();
    const rows = ENTRIES.map((e) => ({ e: e, next: dueDateOf(e), rev: state.reviews[e.id] }));
    const due = rows.filter((r) => r.next <= today).sort((a, b) => a.next.localeCompare(b.next));
    const upcoming = rows.filter((r) => r.next > today).sort((a, b) => a.next.localeCompare(b.next));

    let html = '<div class="page-head"><h1>复习计划</h1><p class="page-sub">按 1 / 3 / 7 / 15 / 30 天的间隔回看：新条目从录入次日开始；点「已复习」后自动排下一次。</p></div>';
    html += '<section class="section"><div class="section-head"><h2>今天该回看（' + due.length + '）</h2></div>';
    html += due.length
      ? '<div class="review-list">' + due.map((r) => reviewRow(r, today)).join('') + '</div>'
      : '<div class="empty">今天没有到期的条目 🎉</div>';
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
    if (path === '/entries') return '全部条目';
    if (path.startsWith('/entry/')) return '条目详情';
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
      const msg = recordReview(revBtn.getAttribute('data-review-done'));
      render();
      toast(msg);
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
