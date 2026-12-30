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
      anim: null,
      scenes: {},
      camAnims: {},
      sceneAnims: {}
    },
    growthFold: {},
    revFold: {},
    radarFold: {},
    lastListHash: '#/entries',
    currentChapSubject: '高等数学'
  };
  let histIdx = 0;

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
  let state = loadState();
  function saveState() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { /* ignore */ }
  }

  const statusClass = (s) => ({ '未掌握': 'todo', '复习中': 'doing', '已掌握': 'done' }[s] || 'todo');
  const typeClass = (t) => ({ '题目': 'q', '知识卡': 'k', '笔记': 'n', '实验记录': 'e', '项目': 'p' }[t] || 'other');
  const effStatus = (e) => state.status[e.id] || e.status || '未掌握';

  /* ---------------- 日期 ---------------- */
  function pad2(n) { return String(n).padStart(2, '0'); }
  function todayStr() {
    if (typeof window !== 'undefined' && typeof window.__KB_TEST_DATE__ === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(window.__KB_TEST_DATE__)) return window.__KB_TEST_DATE__;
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
    if (!window.MathJax || !window.MathJax.typesetPromise) return Promise.resolve();
    const run = () => { window.MathJax.typesetPromise([el]).catch(() => {}); };
    if (window.MathJax.startup && window.MathJax.startup.promise) {
      return window.MathJax.startup.promise.then(run).catch(() => {});
    }
    return Promise.resolve(run());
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
  /* go 与 updateRoute 在下方统一路由模块中定义（函数声明提升可正常调用） */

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
    ],
    '概率论与数理统计': [
      ['第1章', '随机事件与概率公式'],
      ['第2章', '一维常见分布与数字特征速查'],
      ['第3章', '二维随机变量边缘条件与独立'],
      ['第4章', '协方差与方差运算']
    ],
    '数字信号处理': [
      ['第1章', '离散时间信号与系统卷积基础'],
      ['第2章', '傅里叶变换家族对照'],
      ['第3章', 'DFT 定义性质与循环卷积'],
      ['第4章', 'DFT 频谱分析与 FFT 应用'],
      ['第5章', 'IIR 数字滤波器设计']
    ],
    '信号与系统': [
      ['第2章', '连续时间系统时域分析'],
      ['第3章', '傅里叶变换与频谱分析']
    ],
    '英语六级': [
      ['第1章', '核心词汇与滚动生词积累'],
      ['第2章', '阅读同义替换与做题总纲'],
      ['第3章', '真题精读与长难句翻译']
    ],
    '单片机与嵌入式': [
      ['第1章', 'GPIO 模式与外部中断消抖'],
      ['第2章', '外设框架 定时器 PWM 与灯带驱动'],
      ['第3章', '通信总线 UART I2C SPI'],
      ['第4章', '模数转换与传感器原理'],
      ['第5章', '无线通信 WiFi 与 BLE 选型'],
      ['第6章', '画板流程 报错排查与课设复盘']
    ],
    'FPGA与数字逻辑': [
      ['第1章', 'Verilog 逻辑积木与参数化模块'],
      ['第2章', '阻塞与非阻塞赋值语义'],
      ['第3章', 'Vivado 仿真调试与工程约束'],
      ['第4章', '数字信号处理硬件实现'],
      ['第5章', '竞赛与综合实验复盘']
    ],
    '初三数学': [
      ['第1章', '三角形重心与中线模型'],
      ['第2章', '角平分线与面积比模型'],
      ['第3章', '圆锥侧面展开模型'],
      ['第4章', '圆内相交弦与相似模型'],
      ['第5章', '特殊四边形与圆综合模型']
    ],
    '高中物理必修三': [
      ['第9章', '静电场及其应用'],
      ['第11章', '电路及其应用'],
      ['第12章', '电能 能量守恒定律'],
      ['第13章', '电磁感应与电磁波初步'],
      ['衔接拓展', '选必二预告：磁场对运动电荷的作用']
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
    '微机原理与接口技术': { title: '微机原理与接口技术', subtitle: '微机原理', category: '专业课', stamp: '微', desc: '8086 · 汇编 · 存储器 · 接口' },
    '概率论与数理统计': { title: '概率论与数理统计', subtitle: '概率论', category: '考研数学', stamp: '率', desc: '随机事件 · 分布 · 数字特征' },
    '数字信号处理': { title: '数字信号处理', subtitle: '数信', category: '专业课', stamp: '信', desc: 'DFT · FFT · IIR 滤波器' },
    '信号与系统': { title: '信号与系统', subtitle: '信号', category: '专业课', stamp: '号', desc: '冲激响应 · 傅里叶变换' },
    '英语六级': { title: '英语六级', subtitle: '六级', category: '考研英语', stamp: '英', desc: '滚动生词 · 同义替换 · 长难句' },
    '单片机与嵌入式': { title: '单片机与嵌入式', subtitle: '嵌入式', category: '专业课', stamp: '嵌', desc: 'GPIO · 定时器 · 总线通信' },
    'FPGA与数字逻辑': { title: 'FPGA与数字逻辑', subtitle: 'FPGA', category: '专业课', stamp: 'F', desc: 'Verilog · Vivado · 数字逻辑' },
    '初三数学': { title: '初三数学', subtitle: '几何模型', category: '初中数学', stamp: '初', desc: '重心 · 面积比 · 四点共圆' },
    '高中物理必修三': { title: '高中物理必修三', subtitle: '电学', category: '高中物理', stamp: '物', desc: '静电场 · 恒定电流 · 电学实验' }
  };

  function subjectOf(e) { return String((e && (e.subject || e.domain)) || '未分类'); }

  function subjectMeta(subject, domain) {
    if (SUBJECT_META[subject]) return SUBJECT_META[subject];
    const name = String(subject || '未分类');
    return {
      title: name,
      subtitle: domain && domain !== name ? domain : '',
      category: domain || '拓展学习',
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
    const canToggle = stats.length > 3;
    const headToggle = canToggle
      ? '<button type="button" class="collapse-pill' + (open ? ' is-open' : '') + '" data-toggle-weak="' + esc(key) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' + (open ? '收起 −' : '展开 +') + '</button>'
      : '';
    const previewRows = stats.slice(0, 3).map((w, i) => weakRow(w, i, maxW, g.subject)).join('');
    const moreRows = canToggle ? stats.slice(3).map((w, i) => weakRow(w, i + 3, maxW, g.subject)).join('') : '';
    let h = '<section class="weak-group card pal-' + (pal || ((gi % 6) + 1)) + (open ? ' is-open' : '') + '">' +
      '<div class="weak-group-head"><div class="weak-group-title">' +
      '<span class="subject-stamp small">' + esc(g.meta.stamp) + '</span>' +
      '<div><b>' + esc(g.meta.title) + '</b><span>' + esc(g.meta.subtitle || g.meta.category) + (scope === 'weak' ? ' · ' + esc(String(g.meta.category)) : '') + '</span></div></div>' +
      '<div class="weak-group-actions">' + headToggle +
      '<a href="' + hashWith('/weak', { subject: g.subject }) + '">查看本科目 →</a></div></div>' +
      '<div class="weak-list weak-preview">' + previewRows + '</div>' +
      '<div class="fold-wrap' + (open ? ' is-open' : '') + '"><div class="fold-inner"' + (open ? '' : ' inert') + '><div class="fold-pad weak-fold-pad">' +
        '<div class="weak-list">' + moreRows + '</div>' +
      '</div></div></div>';
    if (canToggle) {
      h += '<button type="button" class="collapse-btn weak-toggle' + (open ? ' is-open' : '') + '" data-toggle-weak="' + esc(key) + '" data-count="' + stats.length + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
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
      html += '<div class="ext-topic ext-group card pal-' + pal + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="ext-topic-head" data-toggle-ext="' + esc(t.id) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="ext-stamp">' + esc(t.stamp || t.name.slice(0, 1)) + '</span>' +
          '<span class="ext-main"><b>' + esc(t.name) + '</b><small>' + esc(t.subtitle || '') + '</small></span>' +
          '<span class="ext-meta">' + c.branches + ' 个分支 · ' + c.items + ' 份资料</span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>' +
        '<div class="fold-wrap' + (open ? ' is-open' : '') + '"><div class="fold-inner"' + (open ? '' : ' inert') + '><div class="fold-pad ext-fold-pad">' +
          '<div class="ext-branches">' + (t.branches || []).map((b) => {
            const n = (b.items || []).length;
            return '<a class="ext-branch" href="' + hashWith('/resources', { topic: t.id, branch: b.id }) + '">' +
              '<span class="ext-branch-dot" aria-hidden="true">▸</span>' +
              '<span class="ext-branch-main"><b>' + esc(b.name) + '</b><small>' + esc(b.desc || '') + '</small></span>' +
              '<span class="ext-branch-count">' + n + ' 份</span><span class="ext-branch-go">查看 →</span></a>';
          }).join('') + '</div>' +
        '</div></div></div></div>';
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
          '<a class="btn btn-primary" data-hero-cta="1" href="#/review">' + esc(reviewCta) + '</a>' +
          '<a class="btn btn-gold" href="#/entries">浏览学习卡片</a>' +
          '<a class="btn btn-berry" href="#/files">复习讲义</a>' +
        '</div>' +
      '</div>' +
      '<div class="hero-journal-note"><span class="note-tape"></span><span class="note-kicker">今日待复习</span>' +
        '<strong data-hero-pending="1">' + pendingCount + '</strong><span class="note-unit">项待复习</span>' +
        '<span class="note-sub" data-hero-sub="1">' + (pendingCount ? '按遗忘曲线及时回看' : (todayRows.length ? '今日已完成 ' + doneRows.length + ' 项' : '今天已经清空啦')) + '</span></div>' +
    '</section>';

    html += makeupPromptHtml();
    html += questHomeHtml();
    html += radarHomeCardHtml();

    html += '<section class="section"><div class="section-head"><div><h2>学习科目</h2>' +
      '<p class="section-desc">按具体科目归档，点进去就是这一科的全部内容</p></div>' +
      '<a class="more" href="#/entries">全部学习卡片 →</a></div>';
    if (!groups.length) {
      html += '<div class="empty">还没有学习卡片。把题目或笔记发给我，或按 AI_PROTOCOL.md 在 content 下新建 .md 文件。</div>';
    } else {
      const mainGroups = groups.filter((g) => SUBJECT_ORDER.includes(g.subject));
      const extraGroups = groups.filter((g) => !SUBJECT_ORDER.includes(g.subject));
      html += '<div class="subject-grid">' + mainGroups.map((g, i) => subjectCard(g, i)).join('') + '</div>';
      if (extraGroups.length) {
        const moreOpen = !!ui.extMoreOpen;
        html += '<div class="more-subjects-box" data-more-subjects><div class="more-subjects-head"><h3>更多科目与方向</h3><button type="button" class="collapse-all-btn" data-toggle-more-subjects="1">' + (moreOpen ? '收起' : '展开') + '</button></div>' +
          '<div class="fold-wrap' + (moreOpen ? ' is-open' : '') + '"><div class="fold-inner"' + (moreOpen ? '' : ' inert') + '><div class="more-subject-grid">' +
          extraGroups.map((g) => '<a class="more-subject-chip" href="' + hashWith('/entries', { subject: g.subject }) + '"><b>' + esc(g.meta.title) + '</b><small>' + esc(g.entries.length) + ' 张学习卡片 · 点进去看</small></a>').join('') +
          '</div></div></div></div>';
      }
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
    const imgs = (e.images || []).filter((img) => !String(e.body || '').includes(img)).map((img) =>
      '<figure class="entry-figure"><img class="entry-img" src="' + esc(img) + '" alt="' + esc(e.title) + ' 配图" data-zoom loading="lazy" /></figure>').join('');

    const backTarget = ui.lastListHash || '#/entries';
    let html = '<a class="back-link" data-entry-back="1" href="' + esc(backTarget) + '">' + esc(listPageLabelForHash(backTarget)) + '</a>';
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
    html += '<div class="prose">' + renderMarkdown(applyLocalPersonal(e.body)) + '</div>';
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
/* ---------------- 知识导图（持久 SVG + 生长/收回位移动画 + 恒定比例镜头） ---------------- */
  function buildTreeMap() {
    const subjectOrder = SUBJECT_ORDER.slice();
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
      id: rid, kind: 'subject', label: meta.subtitle || subject, sub: meta.title + ' · ' + sEntries.length + ' 张学习卡片',
      badge: sEntries.length + ' 张', count: sEntries.length, children: nodes, expanded: ui.map.open.has(rid), href: ''
    };
  }

  function buildMapRootByKey(mapKey) {
    if (mapKey === 'tree') return buildTreeMap();
    return buildChapterMap(mapKey.startsWith('chap:') ? mapKey.slice(5) : mapKey);
  }

  const MAP_COLS = [
    { x: 36, w: 220, h: 68, gap: 26 },
    { x: 330, w: 300, h: 58, gap: 18 },
    { x: 700, w: 332, h: 50, gap: 12 },
    { x: 1092, w: 350, h: 50, gap: 10 }
  ];

  function layoutMapTree(root, opts) {
    const options = opts || {};
    let cursor = 36;
    function visit(node, depth, parent, ancIds, sibIndex) {
      const col = MAP_COLS[Math.min(depth, MAP_COLS.length - 1)];
      node.depth = depth;
      node.x = col.x;
      node.w = col.w;
      node.h = col.h;
      node.parent = parent || null;
      node.sibIndex = sibIndex || 0;
      node.ancIds = (ancIds || []).slice();
      const kids = node.expanded && node.children ? node.children : [];
      if (!kids.length) {
        node.y = cursor + col.h / 2;
        cursor += col.h + col.gap;
      } else {
        kids.forEach((child, ci) => { visit(child, depth + 1, node, [node.id].concat(node.ancIds), ci); });
        const first = kids[0], last = kids[kids.length - 1];
        node.y = (first.y + last.y) / 2;
      }
      node.cx = node.x + node.w / 2;
      node.cy = node.y;
      return node;
    }
    visit(root, 0, null, [], 0);
    if (!(root.expanded && root.children && root.children.length)) {
      const ry = options.prevRootY != null ? options.prevRootY : 180;
      root.y = ry;
      root.cy = ry;
    }
    const W = MAP_COLS[MAP_COLS.length - 1].x + MAP_COLS[MAP_COLS.length - 1].w + 58;
    const H = Math.max(360, cursor + 24, root.cy + 120);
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

  /* 三次贝塞尔缓动求解器（与 CSS cubic-bezier(0.22, 1, 0.36, 1) 一致） */
  function makeCubicBezier(x1, y1, x2, y2) {
    const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx;
    const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
    const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
    const sampleY = (t) => ((ay * t + by) * t + cy) * t;
    const sampleDX = (t) => (3 * ax * t + 2 * bx) * t + cx;
    return (x) => {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      let t = x;
      for (let i = 0; i < 8; i++) {
        const err = sampleX(t) - x;
        if (Math.abs(err) < 1e-6) return sampleY(t);
        const d = sampleDX(t);
        if (Math.abs(d) < 1e-6) break;
        t -= err / d;
      }
      return sampleY(Math.min(1, Math.max(0, t)));
    };
  }
  const MAP_EASE = makeCubicBezier(0.22, 1, 0.36, 1);
  const lerp = (a, b, t) => a + (b - a) * t;

  function mapSafeId(key) { return 'm' + String(key).replace(/[^a-zA-Z0-9]/g, ''); }

  function mapDefs(safe) {
    return '<defs>' +
      '<linearGradient id="' + safe + '-g-root" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#173f35"/><stop offset=".52" stop-color="#356e5d"/><stop offset="1" stop-color="#6f9e8c"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-sub" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#a86834"/><stop offset=".5" stop-color="#cb9060"/><stop offset="1" stop-color="#ecc28e"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-chap" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset=".55" stop-color="#fbf0dd"/><stop offset="1" stop-color="#f1d8b3"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-chap-empty" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fbf7ef"/><stop offset="1" stop-color="#efe5d6"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-entry" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f8fcfa"/><stop offset=".55" stop-color="#e4f0eb"/><stop offset="1" stop-color="#cfe2db"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f6d58f"/><stop offset=".5" stop-color="#d6a052"/><stop offset="1" stop-color="#a76d2d"/></linearGradient>' +
      '<linearGradient id="' + safe + '-g-gloss" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".55"/><stop offset=".48" stop-color="#ffffff" stop-opacity=".06"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>' +
      '<filter id="' + safe + '-shadow" x="-15%" y="-25%" width="130%" height="165%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#4f3a24" flood-opacity=".22"/></filter>' +
      '</defs>';
  }

  /* 三层结构：外层 translate(cx,cy) 控制中心位置；中层 scale(s) 等比缩放；内层平移到左上角沿用原卡片排版 */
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
    const cx = (n.cx != null) ? n.cx : n.x + w / 2;
    const cy = (n.cy != null) ? n.cy : n.y;
    let inner = '<g transform="translate(' + (-w / 2) + ',' + (-h / 2) + ')">' +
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
      const on = !!n.expanded;
      inner += '<g class="map-toggle-g" data-map-toggle-btn="' + esc(n.id) + '" transform="translate(' + w + ',' + (h / 2) + ')">' +
        '<circle class="map-toggle-hit" cx="0" cy="0" r="22"></circle>' +
        '<circle class="map-toggle-shadow" cx="0" cy="1.5" r="14" pointer-events="none"></circle>' +
        '<circle class="map-toggle-circle" cx="0" cy="0" r="14" fill="url(#' + safe + '-g-gold)" pointer-events="none"></circle>' +
        '<line class="map-toggle-line" x1="-6" y1="0" x2="6" y2="0" pointer-events="none"></line>' +
        '<line class="map-toggle-line map-toggle-vline" x1="0" y1="-6" x2="0" y2="6"' + (on ? ' style="display:none"' : '') + ' pointer-events="none"></line>' +
        '</g>';
    } else if (n.href) {
      inner += '<g transform="translate(' + (w - 14) + ',' + (h / 2) + ')" pointer-events="none"><circle r="13" class="map-go-circle"></circle><path d="M -4 0 H 4 M 1 -3 L 4 0 L 1 3" class="map-go-arrow"></path></g>';
    }
    inner += '</g>';
    return '<g class="map-node-g map-node-pos kind-' + n.kind + (hasToggle ? ' has-kids' : '') + (n.href ? ' is-link' : '') + (isEmpty ? ' is-empty' : '') +
      '" data-node-id="' + esc(n.id) + '" data-depth="' + (n.depth || 0) + '" data-cx="' + cx + '" data-cy="' + cy + '" transform="translate(' + cx + ',' + cy + ')"' + attr + '>' +
      '<g class="map-node-sc" transform="scale(1)">' + inner + '</g></g>';
  }

  function linkPathD(x1, y1, x2, y2) {
    const mx = (x1 + x2) / 2;
    return 'M ' + x1.toFixed(2) + ' ' + y1.toFixed(2) + ' C ' + mx.toFixed(2) + ' ' + y1.toFixed(2) + ', ' + mx.toFixed(2) + ' ' + y2.toFixed(2) + ', ' + x2.toFixed(2) + ' ' + y2.toFixed(2);
  }

  function collectVisibleLinks(rootNode) {
    const out = [];
    (function walk(node) {
      if (node.expanded) {
        (node.children || []).forEach((child) => {
          out.push({ parent: node, child: child });
          walk(child);
        });
      }
    })(rootNode);
    return out;
  }

  /* 根据当前帧节点位置与缩放计算连线两端（严丝合缝贴合左右边缘中点） */
  function syncLinkD(linkObj, itemsMap) {
    const p = itemsMap.get(linkObj.parentId);
    const c = itemsMap.get(linkObj.childId);
    if (!p || !c) return;
    const x1 = p.cx + (p.w / 2) * (p.scale || 1);
    const y1 = p.cy;
    const x2 = c.cx - (c.w / 2) * (c.scale || 1);
    const y2 = c.cy;
    linkObj.el.setAttribute('d', linkPathD(x1, y1, x2, y2));
  }

  function mapSvgInnerHtml(rootNode, key) {
    layoutMapTree(rootNode);
    const safe = mapSafeId(key);
    const links = collectVisibleLinks(rootNode).map((lk) => {
      const x1 = lk.parent.x + lk.parent.w, y1 = lk.parent.y;
      const x2 = lk.child.x, y2 = lk.child.y;
      return '<path class="map-link" data-link-for="' + esc(lk.child.id) + '" data-link-from="' + esc(lk.parent.id) + '" d="' + linkPathD(x1, y1, x2, y2) + '" style="opacity:.85"></path>';
    }).join('');
    const nodes = [];
    (function walk(n) { nodes.push(n); if (n.expanded) (n.children || []).forEach(walk); })(rootNode);
    const nodeHtml = nodes.slice().sort((a, b) => a.depth - b.depth).map((n) => mapNodeHtml(n, safe)).join('');
    return '<g class="map-links">' + links + '</g><g class="map-nodes">' + nodeHtml + '</g>';
  }

  function mapStageAspectByKey(key, fallbackSvg) {
    const stage = document.querySelector('.map-stage[data-map-stage="' + key.replace(/"/g, '\\"') + '"]') || (fallbackSvg && fallbackSvg.closest('.map-stage'));
    if (stage) {
      const r = stage.getBoundingClientRect();
      if (r.width > 10 && r.height > 10) return r.width / r.height;
    }
    return 16 / 10;
  }

  function fitCameraCenter(W, H, aspect) {
    const pad = 36;
    const w = Math.max(W + pad * 2, (H + pad * 2) * aspect);
    return { cx: W / 2, cy: H / 2, w: w };
  }

  function fitCamera(W, H, aspect) {
    const c = fitCameraCenter(W, H, aspect || 1.6);
    return { x: c.cx - c.w / 2, y: c.cy - (c.w / aspect) / 2, w: c.w, h: c.w / aspect };
  }

  function mapSvgHtml(rootNode, key) {
    const labs = layoutMapTree(rootNode);
    const W = labs.W, H = labs.H;
    const aspect = mapStageAspectByKey(key, null);
    const stored = ui.map.views[key];
    const fitW0 = fitCamera(W, H, aspect).w;
    const vw = window.innerWidth || 1280;
    const storedTooWide = stored && stored.w > fitW0 * 1.25;
    const vwJumped = ui.map.lastFitVw && Math.abs(vw - ui.map.lastFitVw) > 300;
    ui.map.lastFitVw = vw;
    let vb = (stored && !storedTooWide && !vwJumped) ? stored : fitCamera(W, H, aspect);
    // 强制初始 viewBox 宽高比等于舞台实际宽高比，避免上下留黑边与后续拉伸
    const h = vb.w / aspect;
    const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
    vb = { x: cx - vb.w / 2, y: cy - h / 2, w: vb.w, h: h };
    ui.map.views[key] = vb;
    return '<svg class="map-svg" data-map-key="' + esc(key) + '" data-base-w="' + W + '" data-base-h="' + H + '" viewBox="' + [vb.x, vb.y, vb.w, vb.h].join(' ') + '" preserveAspectRatio="xMidYMid meet" role="img" aria-label="' + esc(rootNode.label || '知识导图') + '">' +
      mapDefs(mapSafeId(key)) + mapSvgInnerHtml(rootNode, key) + '</svg>';
  }

  function mapExpandableIds(rootNode) {
    const ids = [];
    (function walk(n) {
      if (n.children && n.children.length) ids.push(n.id);
      (n.children || []).forEach(walk);
    })(rootNode);
    return ids;
  }

  function mapAllOpen(rootNode) {
    const ids = mapExpandableIds(rootNode);
    return ids.length > 0 && ids.every((id) => ui.map.open.has(id));
  }

  function mapAllChipSubjects() {
    const list = SUBJECT_ORDER.filter((s) => CHAPTER_MAPS[s] || ENTRIES.some((e) => subjectOf(e) === s));
    ENTRIES.forEach((e) => { const s = subjectOf(e); if (s && !list.includes(s)) list.push(s); });
    return list.length ? list : SUBJECT_ORDER.slice(0, 1);
  }

  function ensureMapDefaults(subject) {
    if (!ui.map.treeInit) {
      ui.map.open.add('root');
      ui.map.open.add('s:高等数学');
      ui.map.treeInit = true;
    }
    if (!ui.map.chapInit[subject]) {
      ui.map.open.add('chroot:' + subject);
      ui.map.chapInit[subject] = true;
    }
  }

  function viewMap(params) {
    const allSubs = mapAllChipSubjects();
    let subject = (params && params.get('subject')) || '';
    if (!allSubs.includes(subject)) subject = '高等数学';
    ensureMapDefaults(subject);
    const treeRoot = buildTreeMap();
    const chapRoot = buildChapterMap(subject);
    const treeKey = 'tree', chapKey = 'chap:' + subject;
    ui.map.currentChapSubject = subject;

    let html = '<div class="page-head"><h1>知识导图</h1><p class="page-sub">滚轮 / 双指缩放 · 拖拽平移 · 点节点或 ＋/－ 从父节点平滑生长、收回枝干。</p></div>';

    html += '<section class="map-block card" data-tree-block="1">' +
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

    const mainSubs = allSubs.filter((s) => SUBJECT_ORDER.includes(s));
    const extraSubs = allSubs.filter((s) => !SUBJECT_ORDER.includes(s));
    const extraHasActive = extraSubs.includes(subject);
    const moreOpen = !!ui.map.chipMore || extraHasActive;
    let chips = '<div class="group-chips map-subject-chips" data-chap-chips="1">';
    mainSubs.forEach((s) => {
      chips += '<a class="chip-btn' + (s === subject ? ' active' : '') + '" data-map-chip="' + esc(s) + '" href="' + hashWith('/map', { subject: s }) + '">' + esc(subjectMeta(s, '').title) + '</a>';
    });
    if (extraSubs.length) {
      chips += '<button type="button" class="collapse-pill' + (moreOpen ? ' is-open' : '') + '" data-map-more-chips aria-expanded="' + (moreOpen ? 'true' : 'false') + '">' + (moreOpen ? '收起其他科目 −' : '更多科目 +') + '</button>';
    }
    chips += '</div>';
    if (extraSubs.length) {
      chips += '<div class="fold-wrap' + (moreOpen ? ' is-open' : '') + '" data-more-chips-fold><div class="fold-inner"' + (moreOpen ? '' : ' inert') + '><div class="fold-pad"><div class="group-chips map-extra-chips">';
      extraSubs.forEach((s) => {
        chips += '<a class="chip-btn' + (s === subject ? ' active' : '') + '" data-map-chip="' + esc(s) + '" href="' + hashWith('/map', { subject: s }) + '">' + esc(subjectMeta(s, '').title) + '</a>';
      });
      chips += '</div></div></div></div>';
    }

    html += '<section class="map-block card" data-chap-block="1">' +
      '<div class="map-head"><div><h2 data-chap-title>' + esc(subjectMeta(subject, '').title) + ' · 章节地图</h2><p class="map-tip">点上方科目切换，只换这一张图，上方导图不动；展开章节可看这一章的学习卡片。</p></div>' +
      '<button type="button" class="collapse-all-btn" data-map-all="' + esc(chapKey) + '" data-map-subject="' + esc(subject) + '">' + (mapAllOpen(chapRoot) ? '全部收起' : '全部展开') + '</button></div>' +
      chips +
      '<div class="map-stage" data-map-stage="' + esc(chapKey) + '">' +
        '<div class="map-zoom-ui">' +
          '<button type="button" data-map-zoom="in" data-map-target="' + esc(chapKey) + '" title="放大" aria-label="放大">＋</button>' +
          '<button type="button" data-map-zoom="out" data-map-target="' + esc(chapKey) + '" title="缩小" aria-label="缩小">－</button>' +
          '<button type="button" data-map-zoom="fit" data-map-target="' + esc(chapKey) + '" title="适应窗口" aria-label="适应窗口">适应</button>' +
          '<span class="map-zoom-pct" data-map-pct="' + esc(chapKey) + '">100%</span>' +
        '</div>' +
        mapSvgHtml(chapRoot, chapKey) +
      '</div></section>';
    return html;
  }

  /* ---------------- 相机：只插值 (cx, cy, w)，h 始终 = w / aspect，宽高比严格恒定 ---------------- */
  function readSvgCamera(svg) {
    if (!svg) return null;
    const vb = svg.viewBox.baseVal;
    return { x: vb.x, y: vb.y, w: vb.width, h: vb.height };
  }

  function getSvgAspect(svg) {
    const key = svg.getAttribute('data-map-key') || '';
    return mapStageAspectByKey(key, svg);
  }

  function writeCamera(svg, camCenter) {
    if (!svg) return;
    const aspect = getSvgAspect(svg);
    const w = Math.max(1, camCenter.w);
    const h = w / aspect;
    const x = camCenter.cx - w / 2;
    const y = camCenter.cy - h / 2;
    svg.setAttribute('viewBox', [x, y, w, h].join(' '));
    const key = svg.getAttribute('data-map-key');
    ui.map.views[key] = { x: x, y: y, w: w, h: h };
    const pctEl = document.querySelector('[data-map-pct="' + key.replace(/"/g, '\\"') + '"]');
    if (pctEl) pctEl.textContent = mapZoomPctText(svg);
  }

  function setSvgCamera(svg, cam) {
    if (!svg || !cam) return;
    const cx = cam.cx != null ? cam.cx : cam.x + cam.w / 2;
    const cy = cam.cy != null ? cam.cy : cam.y + (cam.h || cam.w) / 2;
    writeCamera(svg, { cx: cx, cy: cy, w: cam.w });
  }

  function clampCamera(vb, W, H, aspect) {
    const asp = aspect || (vb.h ? vb.w / vb.h : 1.6);
    const minW = Math.min(W, Math.max(240, W / 4));
    const maxW = W * 1.35;
    const w = Math.min(maxW, Math.max(minW, vb.w));
    const cx = Math.max(-0.2 * W, Math.min(1.2 * W, vb.x + vb.w / 2));
    const cy = Math.max(-0.2 * H, Math.min(1.2 * H, vb.y + (vb.h || vb.w / asp) / 2));
    return { x: cx - w / 2, y: cy - (w / asp) / 2, w: w, h: w / asp };
  }

  function cancelCamAnim(key) {
    const anims = ui.map.camAnims || (ui.map.camAnims = {});
    if (anims[key]) {
      cancelAnimationFrame(anims[key].raf);
      delete anims[key];
    }
  }

  function cancelSceneAnim(key) {
    const anims = ui.map.sceneAnims || (ui.map.sceneAnims = {});
    if (anims[key]) {
      cancelAnimationFrame(anims[key].raf);
      delete anims[key];
    }
  }

  function cancelMapAnim(saveCamera) {
    Object.keys(ui.map.camAnims || {}).forEach((k) => cancelCamAnim(k));
  }

  function zoomMapAt(svg, pt, factor) {
    cancelCamAnim(svg.getAttribute('data-map-key'));
    const vb = readSvgCamera(svg);
    if (!vb) return;
    const W = Number(svg.getAttribute('data-base-w')) || 1000;
    const H = Number(svg.getAttribute('data-base-h')) || 600;
    const aspect = getSvgAspect(svg);
    const minW = Math.min(W, Math.max(230, W / 4.5));
    const maxW = Math.min(W * 1.4, Math.max(W, H * aspect) * 1.15);
    const newW = Math.min(maxW, Math.max(minW, vb.w / factor));
    const k = newW / vb.w;
    const nx = pt.x - (pt.x - vb.x) * k;
    const ny = pt.y - (pt.y - vb.y) * k;
    setSvgCamera(svg, clampCamera({ x: nx, y: ny, w: newW, h: newW / aspect }, W, H, aspect));
  }

  function startCameraAnimation(svg, toCenter, dur) {
    const key = svg.getAttribute('data-map-key');
    cancelCamAnim(key);
    const curVb = readSvgCamera(svg);
    if (!curVb) return;
    const from = { cx: curVb.x + curVb.w / 2, cy: curVb.y + curVb.h / 2, w: curVb.w };
    const reduce = reduceMotion();
    if (reduce) {
      writeCamera(svg, toCenter);
      return;
    }
    const anims = ui.map.camAnims || (ui.map.camAnims = {});
    const duration = dur || 440;
    const token = { raf: 0 };
    anims[key] = token;
    const start = performance.now();
    const lnFromW = Math.log(Math.max(1, from.w));
    const lnToW = Math.log(Math.max(1, toCenter.w));
    const step = (now) => {
      if (anims[key] !== token) return;
      const t = Math.min(1, (now - start) / duration);
      const e = MAP_EASE(t);
      writeCamera(svg, {
        cx: lerp(from.cx, toCenter.cx, e),
        cy: lerp(from.cy, toCenter.cy, e),
        w: Math.exp(lerp(lnFromW, lnToW, e))
      });
      if (t < 1) token.raf = requestAnimationFrame(step);
      else {
        delete anims[key];
        writeCamera(svg, toCenter);
      }
    };
    token.raf = requestAnimationFrame(step);
  }

  /* ---------------- 场景（节点 + 连线）原位协调与位移动画 ---------------- */
  function createSvgFragmentEl(html) {
    const tmp = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    tmp.innerHTML = html;
    return tmp.firstElementChild;
  }

  function findMapScene(key) { return (ui.map.scenes || {})[key] || null; }

  function registerMapScene(svg, rootNode) {
    ui.map.scenes = ui.map.scenes || {};
    layoutMapTree(rootNode);
    const key = svg.getAttribute('data-map-key');
    const linksGroup = $('.map-links', svg) || svg.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
    if (!linksGroup.classList.contains('map-links')) linksGroup.setAttribute('class', 'map-links');
    let nodesGroup = $('.map-nodes', svg);
    if (!nodesGroup) {
      nodesGroup = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      nodesGroup.setAttribute('class', 'map-nodes');
      svg.appendChild(nodesGroup);
    }
    const scene = { key: key, svg: svg, linksGroup: linksGroup, nodesGroup: nodesGroup, items: new Map(), links: new Map(), W: Number(svg.getAttribute('data-base-w')) || 1500, H: Number(svg.getAttribute('data-base-h')) || 600, rootCy: 180 };
    $$('.map-node-g[data-node-id]', nodesGroup).forEach((el) => {
      const id = el.getAttribute('data-node-id');
      const n = findMapNode(rootNode, id);
      const cx = parseFloat(el.getAttribute('data-cx')) || (n ? n.cx : 0);
      const cy = parseFloat(el.getAttribute('data-cy')) || (n ? n.cy : 0);
      scene.items.set(id, {
        id: id, el: el, scEl: $('.map-node-sc', el), w: n ? n.w : 300, h: n ? n.h : 50, depth: n ? n.depth : 0,
        parentId: n && n.parent ? n.parent.id : null, ancIds: (n && n.ancIds) ? n.ancIds.slice() : [],
        cx: cx, cy: cy, scale: 1, opacity: 1, exiting: false
      });
    });
    $$('path.map-link[data-link-for]', linksGroup).forEach((el) => {
      const cid = el.getAttribute('data-link-for');
      const cNode = findMapNode(rootNode, cid);
      const pid = (cNode && cNode.parent) ? cNode.parent.id : el.getAttribute('data-link-from');
      scene.links.set(cid, { childId: cid, parentId: pid, el: el, opacity: 0.85, exiting: false });
    });
    scene.rootCy = rootNode.cy;
    ui.map.scenes[key] = scene;
    return scene;
  }

  function updateNodeInnerState(item, node) {
    const subEl = $('.map-fo-sub', item.el);
    if (subEl && subEl.textContent !== (node.sub || '')) subEl.textContent = node.sub || '';
    const badgeEl = $('.map-badge-text', item.el);
    const badgeTxt = String(node.badge || '');
    if (badgeEl && badgeEl.textContent !== badgeTxt) badgeEl.textContent = badgeTxt;
    const vl = $('.map-toggle-vline', item.el);
    if (vl) vl.style.display = node.expanded ? 'none' : '';
    item.w = node.w; item.h = node.h; item.depth = node.depth;
    item.parentId = node.parent ? node.parent.id : null;
    item.ancIds = (node.ancIds || []).slice();
    item.el.classList.toggle('is-empty', node.kind === 'chapter' && !node.count);
  }

  function applyItemFrame(item) {
    item.el.setAttribute('transform', 'translate(' + item.cx.toFixed(2) + ',' + item.cy.toFixed(2) + ')');
    item.el.setAttribute('data-cx', item.cx.toFixed(2));
    item.el.setAttribute('data-cy', item.cy.toFixed(2));
    if (item.scEl) item.scEl.setAttribute('transform', 'scale(' + item.scale.toFixed(4) + ')');
    item.el.style.opacity = item.opacity.toFixed(4);
  }

  function nearestVisibleAncestorTarget(item, targetMap, rootTarget) {
    for (const aid of (item.ancIds || [])) {
      if (targetMap.has(aid)) {
        const n = targetMap.get(aid);
        return { cx: n.cx, cy: n.cy };
      }
    }
    return { cx: rootTarget.cx, cy: rootTarget.cy };
  }

  function updateMapTree(svg, nextRoot, opts) {
    if (!svg || !document.contains(svg)) return;
    const options = opts || {};
    const key = svg.getAttribute('data-map-key');
    let scene = findMapScene(key);
    if (!scene || scene.svg !== svg) scene = registerMapScene(svg, nextRoot);
    const prevRootCy = scene.rootCy;
    const labs = layoutMapTree(nextRoot, { prevRootY: prevRootCy });
    const W = labs.W, H = labs.H;
    svg.setAttribute('data-base-w', W);
    svg.setAttribute('data-base-h', H);
    scene.W = W; scene.H = H;

    const targetMap = new Map();
    (function walk(n) { targetMap.set(n.id, n); if (n.expanded) (n.children || []).forEach(walk); })(nextRoot);
    const rootTarget = targetMap.get(nextRoot.id) || nextRoot;

    // 记录本轮修改前已存在节点的实时位置（作为新节点的出生点，实现从真实父节点长出来）
    const prePos = new Map();
    scene.items.forEach((it, id) => prePos.set(id, { cx: it.cx, cy: it.cy }));

    const reduce = reduceMotion();
    cancelSceneAnim(key);

    // ---- 协调节点
    scene.items.forEach((item) => {
      const n = targetMap.get(item.id);
      item.from = { cx: item.cx, cy: item.cy, scale: item.scale, opacity: item.opacity };
      if (n) {
        item.exiting = false;
        item.to = { cx: n.cx, cy: n.cy, scale: 1, opacity: 1 };
        item.delay = 0;
        updateNodeInnerState(item, n);
      } else {
        const dest = nearestVisibleAncestorTarget(item, targetMap, rootTarget);
        item.exiting = true;
        item.to = { cx: dest.cx, cy: dest.cy, scale: 0.85, opacity: 0 };
        item.delay = 0;
      }
    });

    targetMap.forEach((n, id) => {
      if (scene.items.has(id)) return;
      // 新节点：找到最近的、修改前就已在画面里的祖先实时位置作为出生点
      let birth = { cx: n.cx, cy: n.cy };
      for (const aid of (n.ancIds || [])) {
        if (prePos.has(aid)) { birth = { cx: prePos.get(aid).cx, cy: prePos.get(aid).cy }; break; }
      }
      const el = createSvgFragmentEl(mapNodeHtml(n, mapSafeId(key)));
      scene.nodesGroup.appendChild(el);
      const item = {
        id: id, el: el, scEl: $('.map-node-sc', el), w: n.w, h: n.h, depth: n.depth,
        parentId: n.parent ? n.parent.id : null, ancIds: n.ancIds.slice(),
        cx: birth.cx, cy: birth.cy, scale: 0.85, opacity: 0, exiting: false,
        from: { cx: birth.cx, cy: birth.cy, scale: 0.85, opacity: 0 },
        to: { cx: n.cx, cy: n.cy, scale: 1, opacity: 1 },
        delay: Math.min((n.sibIndex || 0) * 15, 100)
      };
      scene.items.set(id, item);
    });

    // 按层级深度排序 DOM（不重建节点，只调整兄弟顺序，保证连线不压字）
    const sortedItems = Array.from(scene.items.values()).sort((a, b) => (a.depth - b.depth) || (a.exiting === b.exiting ? 0 : (a.exiting ? -1 : 1)));
    sortedItems.forEach((it) => scene.nodesGroup.appendChild(it.el));

    // ---- 协调连线
    const targetLinks = collectVisibleLinks(nextRoot);
    const targetLinkIds = new Set(targetLinks.map((lk) => lk.child.id));
    scene.links.forEach((lk) => {
      lk.fromOpacity = lk.opacity;
      if (targetLinkIds.has(lk.childId)) {
        lk.exiting = false;
        lk.toOpacity = 0.85;
      } else {
        lk.exiting = true;
        lk.toOpacity = 0;
      }
    });
    targetLinks.forEach((lk, idx) => {
      if (scene.links.has(lk.child.id)) return;
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('class', 'map-link');
      path.setAttribute('data-link-for', lk.child.id);
      path.setAttribute('data-link-from', lk.parent.id);
      path.style.opacity = '0';
      scene.linksGroup.appendChild(path);
      const cItem = scene.items.get(lk.child.id);
      scene.links.set(lk.child.id, {
        childId: lk.child.id, parentId: lk.parent.id, el: path,
        fromOpacity: 0, toOpacity: 0.85, opacity: 0, delay: cItem ? cItem.delay : 0, exiting: false
      });
    });
    scene.links.forEach((lk) => {
      if (lk.delay == null || lk.exiting) lk.delay = 0;
      syncLinkD(lk, scene.items);
    });
    scene.rootCy = nextRoot.cy;

    // 先同步落第一帧（t=0），防止新节点先以 opacity=1 闪一下
    scene.items.forEach((it) => {
      if (it.from) { it.cx = it.from.cx; it.cy = it.from.cy; it.scale = it.from.scale; it.opacity = it.from.opacity; }
      applyItemFrame(it);
    });
    scene.links.forEach((lk) => {
      if (lk.fromOpacity != null) lk.opacity = lk.fromOpacity;
      lk.el.style.opacity = lk.opacity.toFixed(4);
      syncLinkD(lk, scene.items);
    });

    const finishCleanup = () => {
      scene.items.forEach((it, id) => {
        if (it.exiting) {
          if (it.el.parentNode) it.el.parentNode.removeChild(it.el);
          scene.items.delete(id);
        }
      });
      scene.links.forEach((lk, cid) => {
        if (lk.exiting || !scene.items.has(cid) || !scene.items.has(lk.parentId)) {
          if (lk.el.parentNode) lk.el.parentNode.removeChild(lk.el);
          scene.links.delete(cid);
        }
      });
      // 兜底清扫孤儿 DOM（不在 scene.items 中的节点一律清掉）
      $$('.map-node-g[data-node-id]', scene.nodesGroup).forEach((el) => {
        if (!scene.items.has(el.getAttribute('data-node-id'))) el.remove();
      });
      $$('path.map-link[data-link-for]', scene.linksGroup).forEach((el) => {
        if (!scene.links.has(el.getAttribute('data-link-for'))) el.remove();
      });
    };

    if (reduce) {
      scene.items.forEach((it) => { it.cx = it.to.cx; it.cy = it.to.cy; it.scale = it.to.scale; it.opacity = it.to.opacity; applyItemFrame(it); });
      scene.links.forEach((lk) => { lk.opacity = lk.toOpacity; lk.el.style.opacity = lk.opacity.toFixed(4); syncLinkD(lk, scene.items); });
      finishCleanup();
      return;
    }

    const dur = options.duration || 480;
    const maxDelay = 105;
    const totalDur = dur + maxDelay;
    const anims = ui.map.sceneAnims || (ui.map.sceneAnims = {});
    const token = { raf: 0 };
    anims[key] = token;
    const start = performance.now();
    const step = (now) => {
      if (anims[key] !== token) return;
      const elapsed = now - start;
      scene.items.forEach((it) => {
        const localT = Math.min(1, Math.max(0, (elapsed - (it.delay || 0)) / dur));
        const e = MAP_EASE(localT);
        it.cx = lerp(it.from.cx, it.to.cx, e);
        it.cy = lerp(it.from.cy, it.to.cy, e);
        it.scale = lerp(it.from.scale, it.to.scale, e);
        it.opacity = lerp(it.from.opacity, it.to.opacity, e);
        applyItemFrame(it);
      });
      scene.links.forEach((lk) => {
        const localT = Math.min(1, Math.max(0, (elapsed - (lk.delay || 0)) / dur));
        const e = MAP_EASE(localT);
        lk.opacity = lerp(lk.fromOpacity != null ? lk.fromOpacity : lk.opacity, lk.toOpacity, e);
        lk.el.style.opacity = lk.opacity.toFixed(4);
        syncLinkD(lk, scene.items);
      });
      if (elapsed < totalDur) {
        token.raf = requestAnimationFrame(step);
      } else {
        delete anims[key];
        finishCleanup();
      }
    };
    token.raf = requestAnimationFrame(step);
  }

  function computeFocusAfterToggle(rootNode, nodeId, exp, fromVb, svg, W, H) {
    const aspect = getSvgAspect(svg);
    const node = findMapNode(rootNode, nodeId);
    if (!node) return { cx: W / 2, cy: H / 2, w: Math.min(W, H * aspect) };
    // 原地生长/收回原则：能不改镜头就不改；绝不突然拉近放大怼脸（只允许超宽时最多 1.35 倍轻拉远）
    const fromW = fromVb ? fromVb.w : Math.min(W, H * aspect);
    const fromCx = fromVb ? (fromVb.x + fromVb.w / 2) : W / 2;
    const fromCy = fromVb ? (fromVb.y + fromVb.h / 2) : H / 2;
    const box = exp ? unionBox([node].concat((node.children || []).slice(0, 6))) : { x: node.cx - node.w / 2, y: node.cy - node.h / 2, w: node.w, h: node.h };
    let targetW = fromW;
    if (exp && box.w > fromW * 0.84) {
      targetW = Math.min(fromW * 1.35, Math.max(fromW, box.w / 0.84));
    }
    const targetH = targetW / aspect;
    let cx = fromCx, cy = fromCy;
    // 最小平移：目标框已在当前舒适视野内时镜头完全不动；超出视野时只挪到刚好露出
    const padX = targetW * 0.08, padY = targetH * 0.08;
    const vx1 = cx - targetW / 2 + padX, vx2 = cx + targetW / 2 - padX;
    const vy1 = cy - targetH / 2 + padY, vy2 = cy + targetH / 2 - padY;
    if (box.x < vx1) cx -= (vx1 - box.x);
    else if (box.x + box.w > vx2) cx += (box.x + box.w - vx2);
    if (box.w > (targetW - padX * 2)) cx = box.x + box.w / 2;
    if (box.y < vy1) cy -= (vy1 - box.y);
    else if (box.y + box.h > vy2) cy += (box.y + box.h - vy2);
    if (box.h > (targetH - padY * 2)) cy = box.y + box.h / 2;
    return { cx: cx, cy: cy, w: targetW };
  }

  function updateMapAllButtons(key, rootNode) {
    $$('[data-map-all]').forEach((b) => {
      if (b.getAttribute('data-map-all') !== key) return;
      b.textContent = mapAllOpen(rootNode) ? '全部收起' : '全部展开';
    });
  }

  function mapNodeToggle(mapKey, nodeId) {
    const svg = document.querySelector('.map-svg[data-map-key="' + mapKey.replace(/"/g, '\\"') + '"]');
    if (!svg) return;
    // 只停镜头动画；节点枝条动画若被连点打断，会在 updateMapTree 里从当前帧反向平滑插值
    cancelCamAnim(mapKey);
    const from = readSvgCamera(svg);
    const exp = !ui.map.open.has(nodeId);
    if (exp) ui.map.open.add(nodeId);
    else ui.map.open.delete(nodeId);

    const rootNode = buildMapRootByKey(mapKey);
    const labs = layoutMapTree(rootNode);
    updateMapTree(svg, rootNode, { mode: 'toggle' });
    updateMapAllButtons(mapKey, rootNode);
    const toCenter = computeFocusAfterToggle(rootNode, nodeId, exp, from, svg, labs.W, labs.H);
    startCameraAnimation(svg, toCenter, 440);
  }

  function mapToggleAll(btn) {
    const mapKey = btn.getAttribute('data-map-all');
    const svg = document.querySelector('.map-svg[data-map-key="' + mapKey.replace(/"/g, '\\"') + '"]');
    if (!svg) return;
    cancelCamAnim(mapKey);
    const from = readSvgCamera(svg);
    const rootNode = buildMapRootByKey(mapKey);
    const ids = mapExpandableIds(rootNode);
    const wantOpen = !ids.every((id) => ui.map.open.has(id));
    ids.forEach((id) => {
      if (wantOpen) ui.map.open.add(id);
      else if (id !== rootNode.id) ui.map.open.delete(id);
    });
    const newRoot = buildMapRootByKey(mapKey);
    const labs = layoutMapTree(newRoot);
    updateMapTree(svg, newRoot, { mode: wantOpen ? 'expandAll' : 'collapseAll' });
    updateMapAllButtons(mapKey, newRoot);
    const aspect = getSvgAspect(svg);
    let toCenter;
    if (!wantOpen) {
      toCenter = { cx: newRoot.cx, cy: newRoot.cy, w: Math.min(labs.W, Math.max(680, from ? from.w * 0.95 : 900)) };
    } else {
      const fullFit = fitCameraCenter(labs.W, labs.H, aspect);
      // 全部展开不要一下缩成芝麻字：优先看根与主干骨架的清晰视野
      const capW = Math.max(from ? from.w * 1.55 : 1000, Math.min(labs.W, 1500));
      toCenter = { cx: labs.W * 0.42, cy: newRoot.cy, w: Math.min(fullFit.w, capW) };
    }
    startCameraAnimation(svg, toCenter, 500);
  }

  /* 章节地图切科目：只局部替换下方 SVG，上方导图 DOM、镜头、滚动位置一律不动 */
  function switchMapSubject(subject, opts) {
    const options = opts || {};
    const allSubs = mapAllChipSubjects();
    if (!allSubs.includes(subject)) subject = '高等数学';
    ensureMapDefaults(subject);
    ui.map.currentChapSubject = subject;
    ui.map.chipMore = ui.map.chipMore || false;

    // 原地更新 chips 高亮（不重建按钮）
    $$('[data-map-chip]').forEach((a) => {
      const on = a.getAttribute('data-map-chip') === subject;
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    });

    // 同步 URL（pushState 产生真实历史项，浏览器后退可切回上一科目）
    const targetHash = hashWith('/map', { subject: subject });
    if (!options.fromPop && location.hash !== targetHash) {
      ui.lastHashBeforePush = location.hash;
      histIdx += 1;
      history.pushState({ kbIdx: histIdx, kbScroll: window.scrollY }, '', targetHash);
    } else if (options.fromPop) {
      const st = history.state || {};
      if (typeof st.kbIdx === 'number') histIdx = st.kbIdx;
    }
    ui.lastListHash = location.hash;
    lastRenderedHash = location.hash;

    const block = $('[data-chap-block]');
    if (!block) { render({ transition: null }); return; }
    const chapKey = 'chap:' + subject;
    const chapRoot = buildChapterMap(subject);
    const meta = subjectMeta(subject, '');
    const h2 = $('[data-chap-title]', block);
    if (h2) h2.textContent = meta.title + ' · 章节地图';
    const allBtn = $('[data-map-all]', block);
    if (allBtn) {
      allBtn.setAttribute('data-map-all', chapKey);
      allBtn.setAttribute('data-map-subject', subject);
      allBtn.textContent = mapAllOpen(chapRoot) ? '全部收起' : '全部展开';
    }
    const stage = $('.map-stage', block);
    if (!stage) return;
    stage.setAttribute('data-map-stage', chapKey);
    $$('[data-map-target]', stage).forEach((b) => b.setAttribute('data-map-target', chapKey));
    const pctSpan = $('[data-map-pct]', stage);
    if (pctSpan) { pctSpan.setAttribute('data-map-pct', chapKey); pctSpan.textContent = '100%'; }

    const oldSvg = $('.map-svg', stage);
    // 释放旧 key 的场景动画，不影响上方 tree
    cancelCamAnim(oldSvg ? (oldSvg.getAttribute('data-map-key') || '') : chapKey);
    if (oldSvg) {
      const oldKey = oldSvg.getAttribute('data-map-key');
      cancelCamAnim(oldKey);
      cancelSceneAnim(oldKey);
    }

    // 先建 detached 新 svg，计算宽高比时使用 stage 实际尺寸
    const tempWrap = document.createElement('div');
    tempWrap.innerHTML = mapSvgHtml(chapRoot, chapKey);
    const newSvg = tempWrap.firstElementChild;
    const token = (ui.map.switchToken = (ui.map.switchToken || 0) + 1);

    let mountedOnce = false;
    const mountNew = () => {
      if (mountedOnce) return;
      if (ui.map.switchToken !== token || !document.contains(stage)) return;
      mountedOnce = true;
      const freshRoot = buildChapterMap(subject);
      layoutMapTree(freshRoot);
      if (oldSvg && oldSvg.parentNode === stage) oldSvg.replaceWith(newSvg);
      else stage.appendChild(newSvg);
      ui.map.scenes = ui.map.scenes || {};
      delete ui.map.scenes[chapKey];
      bindMapSvgEvents(newSvg);
      registerMapScene(newSvg, freshRoot);
      if (!reduceMotion()) {
        // 新树从根节点柔和生长淡入（260~380ms）
        const scene = findMapScene(chapKey);
        const rootItem = scene.items.get(freshRoot.id);
        scene.items.forEach((it) => {
          if (it.id === freshRoot.id) {
            it.from = { cx: it.cx, cy: it.cy, scale: 1, opacity: 0 };
          } else {
            const birth = rootItem ? { cx: rootItem.to ? rootItem.to.cx : rootItem.cx, cy: rootItem.to ? rootItem.to.cy : rootItem.cy } : { cx: it.cx, cy: it.cy };
            it.cx = birth.cx; it.cy = birth.cy; it.scale = 0.85; it.opacity = 0;
            it.from = { cx: birth.cx, cy: birth.cy, scale: 0.85, opacity: 0 };
          }
          it.to = { cx: it.cx, cy: it.cy, scale: 1, opacity: 1 };
          // to 应保持布局目标坐标
          const n = findMapNode(freshRoot, it.id);
          if (n) it.to = { cx: n.cx, cy: n.cy, scale: 1, opacity: 1 };
          it.delay = it.id === freshRoot.id ? 0 : Math.min((n && n.sibIndex ? n.sibIndex : 0) * 15, 100);
          applyItemFrame(it);
        });
        scene.links.forEach((lk) => { lk.fromOpacity = 0; lk.toOpacity = 0.85; lk.opacity = 0; lk.el.style.opacity = '0'; });
        // 手动跑一遍位置补间到目标
        cancelSceneAnim(chapKey);
        const dur = 340;
        const anims = ui.map.sceneAnims || (ui.map.sceneAnims = {});
        const tokenAnim = { raf: 0 };
        anims[chapKey] = tokenAnim;
        const start = performance.now();
        const step = (now) => {
          if (anims[chapKey] !== tokenAnim) return;
          const elapsed = now - start;
          let done = true;
          scene.items.forEach((it) => {
            const lt = Math.min(1, Math.max(0, (elapsed - (it.delay || 0)) / dur));
            if (lt < 1) done = false;
            const e = MAP_EASE(lt);
            it.cx = lerp(it.from.cx, it.to.cx, e);
            it.cy = lerp(it.from.cy, it.to.cy, e);
            it.scale = lerp(it.from.scale, it.to.scale, e);
            it.opacity = lerp(it.from.opacity, it.to.opacity, e);
            applyItemFrame(it);
          });
          scene.links.forEach((lk) => {
            lk.opacity = lerp(0, 0.85, MAP_EASE(Math.min(1, elapsed / dur)));
            lk.el.style.opacity = lk.opacity.toFixed(4);
            syncLinkD(lk, scene.items);
          });
          if (!done && elapsed < dur + 110) tokenAnim.raf = requestAnimationFrame(step);
          else {
            delete anims[chapKey];
            scene.items.forEach((it) => { const n = findMapNode(freshRoot, it.id); if (n) { it.cx = n.cx; it.cy = n.cy; it.scale = 1; it.opacity = 1; applyItemFrame(it); } });
            scene.links.forEach((lk) => { lk.opacity = 0.85; lk.el.style.opacity = '0.85'; syncLinkD(lk, scene.items); });
          }
        };
        tokenAnim.raf = requestAnimationFrame(step);
      }
    };

    if (oldSvg && !reduceMotion()) {
      const anim = oldSvg.animate(
        [{ opacity: 1, transform: 'translateY(0px)' }, { opacity: 0, transform: 'translateY(6px)' }],
        { duration: 160, easing: 'ease-in', fill: 'forwards' }
      );
      window.__kbLastMapSwitch = { subject: subject, mode: 'partial', ts: Date.now() };
      anim.onfinish = mountNew;
      setTimeout(() => { if (ui.map.switchToken === token && oldSvg.parentNode === stage && oldSvg !== newSvg) mountNew(); }, 220);
    } else {
      mountNew();
    }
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

  function dispatchMapTap(origin, svg, fallbackKey, ev) {
    if (!origin || !origin.closest) return;
    const tb = origin.closest('[data-map-toggle-btn]');
    if (tb && svg.contains(tb)) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (ev && ev.stopPropagation) ev.stopPropagation();
      mapNodeToggle(svg.getAttribute('data-map-key') || fallbackKey, tb.getAttribute('data-map-toggle-btn'));
      return;
    }
    const tg = origin.closest('[data-map-toggle]');
    if (tg && svg.contains(tg)) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (ev && ev.stopPropagation) ev.stopPropagation();
      mapNodeToggle(svg.getAttribute('data-map-key') || fallbackKey, tg.getAttribute('data-map-toggle'));
      return;
    }
    const link = origin.closest('[data-map-href]');
    if (link && svg.contains(link)) {
      if (ev && ev.preventDefault) ev.preventDefault();
      if (ev && ev.stopPropagation) ev.stopPropagation();
      cancelCamAnim(svg.getAttribute('data-map-key') || fallbackKey);
      go(link.getAttribute('data-map-href'));
    }
  }

  function bindMapSvgEvents(svg) {
    if (!svg || svg.getAttribute('data-bound') === '1') return;
    svg.setAttribute('data-bound', '1');
    const key = svg.getAttribute('data-map-key');
    const pointers = new Map();
    let pinchDist = 0;
    let pinchMid = null;
    let moved = false;
    let gestureDragged = false;
    let downNodeEl = null;
    let ignoreClickUntil = 0;

    const capturePointer = (pid) => {
      try { if (svg.setPointerCapture) svg.setPointerCapture(pid); } catch (e) { /* ignore */ }
    };
    const releasePointer = (pid) => {
      try { if (svg.hasPointerCapture && svg.hasPointerCapture(pid)) svg.releasePointerCapture(pid); } catch (e) { /* ignore */ }
    };
    const closestNodeOf = (el) => {
      try { return el && el.closest ? el.closest('.map-node-g') : null; } catch (e) { return null; }
    };

    const vb0 = readSvgCamera(svg);
    if (vb0) setSvgCamera(svg, vb0);
    if (!findMapScene(key)) {
      registerMapScene(svg, buildMapRootByKey(key));
    }

    svg.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      cancelCamAnim(key);
      const vb = readSvgCamera(svg);
      if (!vb) return;
      const pt = clientToSvg(svg, ev.clientX, ev.clientY);
      const factor = ev.deltaY < 0 ? 1.13 : (1 / 1.13);
      zoomMapAt(svg, pt, factor);
    }, { passive: false });

    svg.addEventListener('pointerdown', (ev) => {
      if (ev.button != null && ev.button !== 0 && ev.pointerType === 'mouse') return;
      cancelCamAnim(key);
      // 关键：按下时不立刻捕获指针！否则松手后的 click 会被浏览器强制改派到 svg 根节点上，加减按钮永远收不到。
      pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY });
      if (pointers.size === 1) {
        moved = false;
        gestureDragged = false;
        downNodeEl = closestNodeOf(ev.target);
      } else {
        moved = true;
        gestureDragged = true;
        downNodeEl = null;
        pointers.forEach((_, pid) => capturePointer(pid));
        const pts = Array.from(pointers.values());
        pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        pinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      }
    });

    svg.addEventListener('pointermove', (ev) => {
      if (!pointers.has(ev.pointerId)) return;
      const prev = pointers.get(ev.pointerId);
      const dx = ev.clientX - prev.x, dy = ev.clientY - prev.y;
      prev.x = ev.clientX; prev.y = ev.clientY;
      if (pointers.size === 1) {
        const totalDist = Math.hypot(ev.clientX - prev.sx, ev.clientY - prev.sy);
        if (!moved && totalDist > 5) {
          moved = true;
          gestureDragged = true;
          // 真正开始拖动后再捕获指针，保证拖出画布边缘仍能连续平移
          capturePointer(ev.pointerId);
        }
        if (moved) {
          const vb = readSvgCamera(svg);
          if (!vb) return;
          const W = Number(svg.getAttribute('data-base-w')) || 1000;
          const H = Number(svg.getAttribute('data-base-h')) || 600;
          const rect = svg.getBoundingClientRect();
          const scaleX = vb.w / Math.max(1, rect.width);
          const nx = vb.x - dx * scaleX;
          const ny = vb.y - dy * (vb.h / Math.max(1, rect.height));
          cancelCamAnim(key);
          setSvgCamera(svg, clampCamera({ x: nx, y: ny, w: vb.w, h: vb.h }, W, H, getSvgAspect(svg)));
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
          zoomMapAt(svg, pSvg, dist / pinchDist);
          const vb2 = readSvgCamera(svg);
          if (vb2 && pinchMid) {
            const rect = svg.getBoundingClientRect();
            const scaleX = vb2.w / Math.max(1, rect.width);
            const scaleY = vb2.h / Math.max(1, rect.height);
            setSvgCamera(svg, clampCamera({ x: vb2.x - (mid.x - pinchMid.x) * scaleX, y: vb2.y - (mid.y - pinchMid.y) * scaleY, w: vb2.w, h: vb2.h }, W, H, getSvgAspect(svg)));
          }
        }
        pinchDist = dist;
        pinchMid = mid;
      }
    });

    const endPointer = (ev) => {
      if (!pointers.has(ev.pointerId)) return;
      const before = pointers.size;
      const p = pointers.get(ev.pointerId);
      pointers.delete(ev.pointerId);
      releasePointer(ev.pointerId);
      if (pointers.size < 2) { pinchDist = 0; pinchMid = null; }
      const totalDist = Math.hypot(ev.clientX - p.sx, ev.clientY - p.sy);
      const isTap = ev.type === 'pointerup' && before === 1 && pointers.size === 0 && !moved && !gestureDragged && totalDist <= 8;
      if (isTap) {
        // 在 pointerup 阶段按屏幕真实几何位置找命中元素，并屏蔽紧接着补发的原生 click（防止一次点按触发两次展开/收起）
        ignoreClickUntil = performance.now() + 500;
        const hitEl = document.elementFromPoint(ev.clientX, ev.clientY);
        const targetEl = (hitEl && svg.contains(hitEl)) ? hitEl : (downNodeEl && svg.contains(downNodeEl) ? downNodeEl : ev.target);
        dispatchMapTap(targetEl, svg, key, null);
      }
      if (pointers.size === 0) downNodeEl = null;
    };
    svg.addEventListener('pointerup', endPointer);
    svg.addEventListener('pointercancel', endPointer);
    svg.addEventListener('click', (ev) => {
      // pointerup 已处理的 tap 在 500ms 时间窗内忽略原生 click；键盘 Enter/辅助技术触发（detail===0）正常响应
      if (ev.detail !== 0 && performance.now() < ignoreClickUntil) return;
      if (ev.detail === 0) {
        const kbTarget = closestNodeOf(document.activeElement) || ev.target;
        dispatchMapTap(kbTarget, svg, key, ev);
        return;
      }
      dispatchMapTap(ev.target, svg, key, ev);
    });
  }

  function initMapInteractions(rootEl) {
    $$('.map-svg', rootEl).forEach((svg) => {
      bindMapSvgEvents(svg);
      setSvgCamera(svg, readSvgCamera(svg));
    });
  }

  function zoomButton(btn) {
    const key = btn.getAttribute('data-map-target');
    const svg = document.querySelector('.map-svg[data-map-key="' + key.replace(/"/g, '\\"') + '"]');
    if (!svg) return;
    cancelCamAnim(key);
    const vb = readSvgCamera(svg);
    if (!vb) return;
    const action = btn.getAttribute('data-map-zoom');
    const W = Number(svg.getAttribute('data-base-w')) || 1000;
    const H = Number(svg.getAttribute('data-base-h')) || 600;
    if (action === 'fit') {
      startCameraAnimation(svg, fitCameraCenter(W, H, getSvgAspect(svg)), 420);
      return;
    }
    const rect = svg.getBoundingClientRect();
    const center = clientToSvg(svg, rect.left + rect.width / 2, rect.top + rect.height / 2);
    zoomMapAt(svg, center, action === 'in' ? 1.22 : (1 / 1.22));
  }

  function mapZoomPctText(svg) {
    const vb = readSvgCamera(svg);
    if (!vb || !svg) return '100%';
    const W = Number(svg.getAttribute('data-base-w')) || 1000;
    const H = Number(svg.getAttribute('data-base-h')) || 600;
    let fitW = Number(svg.getAttribute('data-fit-w'));
    if (!fitW) {
      fitW = Math.max(W + 72, (H + 72) * getSvgAspect(svg));
      svg.setAttribute('data-fit-w', fitW);
    }
    return Math.max(10, Math.round(fitW / vb.w * 100)) + '%';
  }


  /* ---------------- 每日科技风向与电子就业雷达（#/radar） ---------------- */
  const RADAR_COIN = 15;
  function radarData() {
    const d = (typeof window !== 'undefined' && window.KB_RADAR) ? window.KB_RADAR : null;
    if (!d || !Array.isArray(d.days)) return { updatedAt: '', days: [] };
    const days = d.days.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    return { updatedAt: d.updatedAt || '', days: days };
  }
  function radarTagCls(tag) {
    const s = String(tag || '');
    if (s.indexOf('就业') >= 0 || s.indexOf('风口') >= 0) return 'job';
    if (s.indexOf('AI') >= 0 || s.indexOf('人工智能') >= 0) return 'ai';
    if (s.indexOf('GitHub') >= 0 || s.indexOf('开源项目') >= 0) return 'gh';
    if (s.indexOf('芯片') >= 0 || s.indexOf('电子') >= 0 || s.indexOf('嵌入式') >= 0) return 'chip';
    return 'sci';
  }
  function radarWeekday(ds) {
    const p = String(ds || '').split('-').map(Number);
    if (p.length < 3 || !p[0]) return '';
    return '周' + '日一二三四五六'[new Date(p[0], p[1] - 1, p[2]).getDay()];
  }
  function radarIsRead(dateStr) {
    return !!(growth.radarRead && growth.radarRead[dateStr]);
  }
  function radarClaimBtnHtml(dateStr, compact) {
    const done = radarIsRead(dateStr);
    const label = done ? (compact ? '已读打卡 ✓' : '已读打卡完成 ✓（已领 +' + RADAR_COIN + ' 星币）')
      : (compact ? '打卡 +' + RADAR_COIN + ' 星币' : '读完了，打卡领 +' + RADAR_COIN + ' 星币');
    return '<button type="button" class="btn ' + (compact ? 'btn-berry rd-claim-compact' : 'btn-gold rd-claim-btn') + (done ? ' is-done' : '') + '" data-radar-claim="' + esc(dateStr) + '"' + (compact ? ' data-compact="1"' : '') + ' aria-pressed="' + (done ? 'true' : 'false') + '">' + esc(label) + '</button>';
  }
  function syncRadarRewardDom() {
    $$('[data-radar-claim-hint]').forEach((el) => {
      el.textContent = radarIsRead(el.getAttribute('data-radar-claim-hint')) ? '已领星币 · 去页面看往期' : '读完点一下领星币';
    });
    $$('[data-radar-claim]').forEach((btn) => {
      const d = btn.getAttribute('data-radar-claim');
      const done = radarIsRead(d);
      const compact = btn.hasAttribute('data-compact');
      btn.classList.toggle('is-done', done);
      btn.setAttribute('aria-pressed', done ? 'true' : 'false');
      btn.textContent = done
        ? (compact ? '已读打卡 ✓' : '已读打卡完成 ✓（已领 +' + RADAR_COIN + ' 星币）')
        : (compact ? '打卡 +' + RADAR_COIN + ' 星币' : '读完了，打卡领 +' + RADAR_COIN + ' 星币');
    });
    $$('[data-radar-wallet]').forEach((el) => { el.textContent = '🪙 ' + growth.coins + ' 星币'; });
    $$('[data-radar-read-count]').forEach((el) => { el.textContent = String(Object.keys(growth.radarRead || {}).length); });
  }
  function claimRadar(dateStr) {
    if (!dateStr) return;
    if (radarIsRead(dateStr)) {
      toast('这一天的风向星币已经领过啦，去看点学习卡片或明天 21:15 的新简报吧～', 3200);
      return;
    }
    growth.radarRead = growth.radarRead || {};
    growth.radarRead[dateStr] = Date.now();
    changeCoins(RADAR_COIN, '风向雷达简报打卡（' + dateStr + '）');
    saveGrowth();
    syncRadarRewardDom();
    spawnFloatingStars('+' + RADAR_COIN + ' 星币');
    toast('🎉 风向已读！+' + RADAR_COIN + ' 星币入账，攒够星币去心愿商店换好物～', 3600);
  }
  function radarUrlsHtml(urls) {
    if (!Array.isArray(urls) || !urls.length) return '';
    const links = urls.filter((u) => u && /^https?:\/\//i.test(String(u.url || ''))).map((u) => {
      const label = u.label ? String(u.label) : String(u.url).replace(/^https?:\/\//i, '').slice(0, 28);
      return '<a class="rd-src" href="' + esc(u.url) + '" target="_blank" rel="noopener noreferrer">' + esc(label) + ' ↗</a>';
    }).join('');
    return links ? '<div class="rd-links"><span class="rd-links-label">来源</span>' + links + '</div>' : '';
  }
  function radarCardsHtml(day) {
    const items = Array.isArray(day.items) ? day.items : [];
    if (!items.length) return '<div class="empty-inline">本期简报还在整理中。</div>';
    const circled = ['①', '②', '③', '④', '⑤', '⑥'];
    return '<div class="rd-grid">' + items.map((it, idx) => {
      const cls = radarTagCls(it.tag);
      const isLead = idx === 0 || cls === 'job';
      let inner = '';
      if (Array.isArray(it.points) && it.points.length) {
        inner += '<div class="rd-points">' + it.points.map((p, pi) =>
          '<div class="rd-point"><b>' + esc(circled[pi] || (pi + 1) + '.') + ' ' + esc(p.k || '') + '</b><p>' + esc(p.v || '') + '</p></div>'
        ).join('') + '</div>';
      }
      if (it.text) {
        String(it.text).split(/\n+/).map((s) => s.trim()).filter(Boolean).forEach((para) => {
          inner += '<p class="rd-text">' + esc(para) + '</p>';
        });
      }
      inner += radarUrlsHtml(it.urls);
      return '<article class="rd-note rd-c-' + cls + (isLead ? ' rd-note-lead' : '') + '" data-radar-note="' + idx + '">' +
        '<span class="rd-tape" aria-hidden="true"></span>' +
        '<div class="rd-note-head"><span class="rd-tag">' + esc(it.tag || '精选') + '</span><span class="rd-idx">' + (idx + 1) + '</span></div>' +
        (it.title ? '<h3 class="rd-title">' + esc(it.title) + '</h3>' : '') +
        inner +
        '</article>';
    }).join('') + '</div>';
  }
  function radarNotesHtml(day) {
    let h = '';
    if (day.trendTip || day.trendTitle) {
      h += '<div class="rd-trend-strip"><span class="rd-trend-kicker">一句话风口</span><div><b>' + esc(day.trendTitle || '') + '</b>' + (day.trendTip ? '<p>' + esc(day.trendTip) + '</p>' : '') + '</div></div>';
    }
    h += radarCardsHtml(day);
    if (day.verified || day.pending) {
      h += '<div class="rd-honest-box">' +
        (day.verified ? '<p class="rd-ok">✅ 已核实：' + esc(day.verified) + '</p>' : '') +
        (day.pending ? '<p class="rd-pend">🔎 趋势判断/待观察：' + esc(day.pending) + '</p>' : '') +
        '</div>';
    }
    return h;
  }
  function viewRadar(params) {
    const data = radarData();
    const days = data.days;
    const readCount = Object.keys(growth.radarRead || {}).length;

    let html = '<div class="page-head"><h1>每日风向雷达</h1><p class="page-sub">每晚 21:15 自动推送电子就业风口、AI 前沿、芯片动态和 GitHub 飙升好项目；精选 3～5 则，读完点打卡领 +' + RADAR_COIN + ' 星币。</p></div>';

    html += '<div class="rd-topbar card">' +
      '<div class="rd-topbar-stats">' +
        '<span class="rd-wallet-pill" data-radar-wallet>🪙 ' + growth.coins + ' 星币</span>' +
        '<span class="rd-read-pill">已读打卡 <b data-radar-read-count>' + readCount + '</b> 期</span>' +
        '<span class="rd-rule-note">每期简报星币只发一次，攒星币可去心愿商店兑换奖励</span>' +
      '</div>' +
      '<div class="rd-topbar-actions">' +
        '<button type="button" class="btn btn-paper" data-radar-refresh="1">↻ 拉取最新简报</button>' +
        '<a class="btn btn-berry" href="#/growth">去心愿商店看看 →</a>' +
      '</div>' +
    '</div>';

    if (!days.length) {
      return html + '<section class="rd-empty card"><span class="rd-tape"></span><h2>风向雷达即将开刊</h2><p>第一期简报会由每晚 21:15 的定时任务自动推送到这里。你也可以点上方「拉取最新简报」立即检查一次。</p></section>';
    }

    const dateParam = (params && params.get('date')) || '';
    let activeDay = days[0];
    if (dateParam) {
      const found = days.find((d) => d.date === dateParam);
      if (found) activeDay = found;
    }
    ui.radarActiveDate = activeDay.date;

    if (activeDay.date !== days[0].date) {
      html += '<div class="rd-not-latest"><span>正在回看 <b>' + esc(activeDay.date) + '</b> 的简报，最新一期是 <b>' + esc(days[0].date) + '</b></span>' +
        '<a class="btn btn-gold btn-sm" href="#/radar">回到最新一期 →</a></div>';
    }

    const dtParts = activeDay.date.split('-');
    html += '<section class="rd-current card" data-radar-current="' + esc(activeDay.date) + '">' +
      '<span class="rd-tape rd-tape-main" aria-hidden="true"></span>' +
      '<div class="rd-current-head">' +
        '<div class="rd-date-stamp"><b>' + esc(dtParts[2] || '') + '</b><span>' + esc(dtParts[1] || '') + '月 · ' + esc(radarWeekday(activeDay.date)) + '</span></div>' +
        '<div class="rd-current-titlebox">' +
          '<div class="rd-kicker-row"><span class="rd-issue-badge">' + (activeDay.issue ? '第 ' + esc(String(activeDay.issue)) + ' 期' : '风向简报') + '</span><span class="rd-count-pill">' + (Array.isArray(activeDay.items) ? activeDay.items.length : 0) + ' 则精选</span></div>' +
          '<h2>' + esc(activeDay.date) + ' · 科技风向与电子就业雷达</h2>' +
          '<p>适用：电子信息考研 · FPGA / 嵌入式 · 就业方向与风口观察</p>' +
        '</div>' +
        '<div class="rd-current-claim">' + radarClaimBtnHtml(activeDay.date, false) + '</div>' +
      '</div>' +
      radarNotesHtml(activeDay) +
    '</section>';

    const histDays = days.filter((d) => d.date !== activeDay.date);
    if (histDays.length) {
      const allOpen = histDays.every((d) => !!ui.radarFold[d.date]);
      html += '<section class="section rd-history-sec">' +
        '<div class="section-head"><div><h2>往期简报回看</h2><p class="section-desc">保留最近 30 天简报，点任意日期原地展开，或进入主视图细看</p></div>' +
        '<button type="button" class="collapse-all-btn' + (allOpen ? ' is-open' : '') + '" data-radar-all="1" aria-pressed="' + (allOpen ? 'true' : 'false') + '">' + (allOpen ? '全部收起' : '全部展开') + '</button></div>';
      html += histDays.map((d) => {
        const isOpen = !!ui.radarFold[d.date];
        const tagsPreview = (Array.isArray(d.items) ? d.items : []).map((it) => it.tag).filter(Boolean).slice(0, 5).join(' · ');
        return '<section class="rd-hist card' + (isOpen ? ' is-open' : '') + '" data-radar-box="' + esc(d.date) + '">' +
          '<button type="button" class="rd-hist-head" data-radar-fold="' + esc(d.date) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' +
            '<span class="rd-hist-date"><b>' + esc(d.date.slice(5).replace('-', '/')) + '</b><small>' + esc(radarWeekday(d.date)) + '</small></span>' +
            '<span class="rd-hist-title"><b>' + esc(d.trendTitle || '科技风向简报') + '</b><small>' + esc(tagsPreview) + '</small></span>' +
            '<span class="collapse-pill' + (isOpen ? ' is-open' : '') + '">' + (isOpen ? '收起 −' : '展开 +') + '</span>' +
          '</button>' +
          '<div class="fold-wrap' + (isOpen ? ' is-open' : '') + '"><div class="fold-inner"' + (isOpen ? '' : ' inert') + '><div class="fold-pad rd-hist-pad">' +
            '<div class="rd-hist-tools"><span>简报日期：' + esc(d.date) + '</span><div class="rd-hist-tool-btns">' + radarClaimBtnHtml(d.date, true) + '<a class="btn btn-paper btn-sm" href="' + hashWith('/radar', { date: d.date }) + '">放到上方主视图 ↑</a></div></div>' +
            radarNotesHtml(d) +
          '</div></div></div>' +
        '</section>';
      }).join('') + '</section>';
    }
    return html;
  }

  function syncRadarAllBtn() {
    const data = radarData();
    const hist = data.days.filter((d) => d.date !== ui.radarActiveDate);
    const allOpen = hist.length > 0 && hist.every((d) => !!ui.radarFold[d.date]);
    $$('[data-radar-all]').forEach((b) => {
      b.textContent = allOpen ? '全部收起' : '全部展开';
      b.classList.toggle('is-open', allOpen);
      b.setAttribute('aria-pressed', allOpen ? 'true' : 'false');
    });
  }

  function toggleAllRadarFold() {
    const data = radarData();
    const hist = data.days.filter((d) => d.date !== ui.radarActiveDate);
    const want = !hist.every((d) => !!ui.radarFold[d.date]);
    hist.forEach((d, i) => {
      ui.radarFold[d.date] = want;
      const box = $('[data-radar-box="' + d.date.replace(/"/g, '\\"') + '"]');
      if (box) syncSectionFoldDom(box, want, '[data-radar-fold]', { staggerDelay: i < 8 ? i * 25 : 0 });
    });
    syncRadarAllBtn();
  }

  function refreshRadarNow(btn) {
    if (btn && btn.disabled) return;
    if (btn) { btn.disabled = true; btn.textContent = '正在拉取…'; }
    const s = document.createElement('script');
    s.src = location.protocol === 'file:' ? 'data/radar.js' : ('data/radar.js?ts=' + Date.now());
    s.onload = () => {
      if (s.parentNode) s.parentNode.removeChild(s);
      const latest = radarData().days[0];
      toast(latest ? ('已拉取最新风向数据，当前最新一期：' + latest.date) : '已拉取风向数据', 3200);
      if (parseHash().path === '/radar') {
        ui.radarActiveDate = '';
        const cleanHash = '#/radar';
        if (location.hash !== cleanHash) history.replaceState(history.state, '', cleanHash);
        rerenderKeepScroll();
      }
    };
    s.onerror = () => {
      if (s.parentNode) s.parentNode.removeChild(s);
      if (btn) { btn.disabled = false; btn.textContent = '↻ 拉取最新简报'; }
      toast('暂时连不上网络或数据文件还没生成，稍后再试一次', 3200);
    };
    document.head.appendChild(s);
  }

  function radarHomeCardHtml() {
    const data = radarData();
    const days = data.days;
    if (!days.length) return '';
    const d = days[0];
    const p = String(d.date || '').split('-');
    const isToday = d.date === todayStr();
    const items = Array.isArray(d.items) ? d.items : [];
    const listHtml = items.slice(0, 4).map((it) => {
      const cls = radarTagCls(it.tag);
      return '<li class="rd-hl-li"><span class="rd-dot rd-dot-' + cls + '"></span><span class="rd-hl-text">' + esc(it.title || it.tag || '') + '</span></li>';
    }).join('') + (items.length > 4 ? '<li class="rd-hl-more">还有 ' + (items.length - 4) + ' 则，点右侧看完整简报 →</li>' : '');

    return '<section class="rd-home card">' +
      '<span class="rd-home-tape" aria-hidden="true"></span>' +
      '<div class="rd-home-left">' +
        '<span class="rd-home-stamp"><b>' + esc(p[2] || '') + '</b><small>' + esc(p[1] || '') + '月 · ' + esc(radarWeekday(d.date)) + '</small></span>' +
        '<span class="rd-home-time">每晚 21:15 送达</span>' +
      '</div>' +
      '<div class="rd-home-main">' +
        '<div class="rd-home-head"><h2>科技风向 · 电子就业雷达</h2><span class="rd-status-pill' + (isToday ? ' is-today' : '') + '">' + (isToday ? '今日已更新' : ('最新 ' + esc(d.date.slice(5).replace('-', '/')))) + '</span></div>' +
        '<p class="rd-home-trend"><b>本期风向：</b>' + esc(d.trendTitle || '点击查看今日就业与科技精选') + '</p>' +
        '<ul class="rd-home-list">' + listHtml + '</ul>' +
      '</div>' +
      '<div class="rd-home-side">' +
        '<a class="btn btn-gold" href="#/radar">看完整简报 →</a>' +
        radarClaimBtnHtml(d.date, true) +
        '<small data-radar-claim-hint="' + esc(d.date) + '">' + (radarIsRead(d.date) ? '已领星币 · 去页面看往期' : '读完点一下领星币') + '</small>' +
      '</div>' +
    '</section>';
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

    let html = '<div class="page-head"><h1>电子书库</h1><p class="page-sub">共 ' + BOOKS.length + ' 份资料（PDF / PPT / Word）· 按 ' + subjects.length + ' 个科目分书架收纳 · 本地默认用 WPS 打开</p></div>';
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
          '<span class="book-shelf-title"><b>' + esc(meta.title) + '</b><small>' + esc(meta.subtitle || s) + ' · ' + list.length + ' 份 · ' + fmtSize(sizeKB) + '</small></span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>';
      {
        html += '<div class="fold-wrap' + (open ? ' is-open' : '') + '"><div class="fold-inner"' + (open ? '' : ' inert') + '><div class="fold-pad"><div class="book-shelf-body">';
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
        html += '</div></div></div></div>';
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

  const KIND_LABEL = { pdf: 'PDF', word: 'Word', gallery: '图片卷', text: '文本', note: '站内笔记', wordpair: '举一反三', entry: '学习卡片' };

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
      '<div class="res-actions">' + localWpsAction(item.key, 'WPS 打开 ↗') + (item.previewUrl ? '<a class="btn btn-sm" href="' + esc(encodeBookPath(item.previewUrl)) + '" target="_blank" rel="noopener">网页预览 ↗</a>' : '') + '</div>' +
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

  function resourceCard(item, topicId, branchId) {
    if (item.kind === 'gallery') {
      const cover = (item.images || [])[0] || '';
      return '<a class="res-card res-gallery" href="' + hashWith('/gallery', { topic: topicId, item: item.id, branch: branchId || '' }) + '">' +
        '<div class="res-cover"><img src="' + esc(encodeBookPath(cover)) + '" alt="' + esc(item.title) + '" loading="lazy" /></div>' +
        '<div class="res-card-top"><span class="res-kind res-kind-gallery">图片卷</span><span class="res-size">' + (item.pages || 0) + ' 页 · ' + fmtSize(item.sizeKB) + '</span></div>' +
        '<h3 class="res-title">' + esc(item.title) + '</h3>' +
        '<div class="res-actions"><span class="res-go">浏览原卷 →</span></div></a>';
    }
    if (item.kind === 'text' || item.kind === 'note') {
      const label = item.kind === 'note' ? '站内笔记' : '文本';
      return '<a class="res-card res-read" href="' + hashWith('/resources', { topic: topicId, read: item.id, branch: branchId || '' }) + '">' +
        '<div class="res-card-top"><span class="res-kind res-kind-' + esc(item.kind) + '">' + label + '</span>' +
        (item.sizeKB ? '<span class="res-size">' + fmtSize(item.sizeKB) + '</span>' : '') + '</div>' +
        '<h3 class="res-title">' + esc(item.title) + '</h3>' +
        '<p class="res-note">' + (item.kind === 'note' ? 'Obsidian 笔记已整理成站内页面，点开直接读' : '文字版试卷，点开即可在线读题') + '</p>' +
        '<div class="res-actions"><span class="res-go">在线阅读 →</span></div></a>';
    }
    if (item.kind === 'entry') {
      return '<a class="res-card res-read" href="#/entry/' + encodeURIComponent(item.entryId || '') + '">' +
        '<div class="res-card-top"><span class="res-kind res-kind-entry">学习卡片</span></div>' +
        '<h3 class="res-title">' + esc(item.title) + '</h3>' +
        (item.note ? '<p class="res-note">' + esc(item.note) + '</p>' : '') +
        '<div class="res-actions"><span class="res-go">打开学习卡片 →</span></div></a>';
    }
    if (item.kind === 'wordpair') return resourceWordPairCard(item);
    return resourceFileCard(item);
  }

  function resourceReader(topic, found) {
    const item = found.item;
    const isNote = item.kind === 'note';
    let body;
    if (isNote) {
      body = '<div class="prose resource-prose">' + renderMarkdown(applyLocalPersonal(item.content || '')) + '</div>';
    } else {
      body = '<pre class="resource-text">' + esc(item.content || '') + '</pre>';
    }
    const backBranchHref = hashWith('/resources', { topic: topic.id, branch: found.branch.id });
    return '<a class="back-link" href="#/" data-back-home="1">← 返回首页</a>' +
      '<article class="entry-detail card resource-reader">' +
      '<header class="entry-head"><div class="entry-card-top">' +
        '<span class="res-kind res-kind-' + esc(item.kind) + '">' + (isNote ? '站内笔记' : '文本试卷') + '</span>' +
        '<span class="crumb">' + esc(topic.name) + ' · ' + esc(found.branch.name) + '</span></div>' +
        '<h1>' + esc(item.title) + '</h1></header>' + body +
        '<div class="reader-back-branch" style="margin-top:18px;padding-top:12px;border-top:1px dashed #ddc6a8"><a class="back-link" style="margin:0" href="' + backBranchHref + '">↩ 回到本科目「' + esc(found.branch.name) + '」展开栏</a></div></article>';
  }

  function viewResources(params) {
    const topicId = params.get('topic') || '';
    const readId = params.get('read') || '';
    const topic = findTopic(topicId);
    if (!topic) return viewHome();
    ui.currentResTopic = topic.id;
    if (readId) {
      const found = findResourceItem(topic, readId);
      if (found && (found.item.kind === 'note' || found.item.kind === 'text')) return resourceReader(topic, found);
    }
    const branchParam = params.get('branch') || '';
    const branches = topic.branches || [];
    const c = resourceCounts(topic);
    const isLocal = isLocalMode();

    let html = '<a class="back-link" href="#/" data-back-home="1">← 返回首页</a>' +
      '<div class="res-head pal-' + (EXT_TOPIC_PAL[topic.id] || 1) + '">' +
        '<span class="subject-stamp">' + esc(topic.stamp || topic.name.slice(0, 1)) + '</span>' +
        '<div class="res-head-main"><h1>' + esc(topic.name) + '</h1><p class="page-sub">' + esc(topic.subtitle || '') + ' · ' + c.branches + ' 个分支 · ' + c.items + ' 份资料</p></div>' +
      '</div>';
    if (isLocal) {
      html += '<div class="book-tip">📂 当前是<b>本地打开</b>：PDF / Word 点按钮默认调用本机 WPS（第一次浏览器会问是否打开 WPS Office，点允许即可）；图片卷、文本和笔记可直接在网页看。</div>';
    } else {
      html += '<div class="book-tip offline">🌐 当前是<b>在线访问</b>：图片卷、文本试卷和站内笔记可直接在线看；PDF / Word 原件只在你电脑本地，在线会标为「仅本机」。要打开请用本地版 <code>打开本地版知识库.bat</code>。</div>';
    }

    const allOpen = branches.length > 0 && branches.every((b, bi) => resCurrentOpen(topic, b, bi, branchParam));
    html += '<div class="list-tools-row res-toolbar"><div class="res-tip-inline">' + esc(topic.name) + ' · 共 ' + c.items + ' 份资料，可逐组折叠</div>' +
      '<button type="button" class="collapse-all-btn" data-all-res="' + esc(topic.id) + '">' + (allOpen ? '全部收起' : '全部展开') + '</button></div>';

    html += branches.map((b, bi) => {
      const k = topic.id + '|' + b.id;
      const open = resCurrentOpen(topic, b, bi, branchParam);
      const items = b.items || [];
      let bh = '<section class="res-branch res-topic card pal-' + (EXT_TOPIC_PAL[topic.id] || 1) + (open ? ' is-open' : '') + '">' +
        '<button type="button" class="res-branch-head" data-toggle-res="' + esc(k) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="res-branch-title"><b>' + esc(b.name) + '</b><small>' + esc(b.desc || '') + '</small></span>' +
          '<span class="res-branch-count">' + items.length + ' 份</span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>' +
        '<div class="fold-wrap' + (open ? ' is-open' : '') + '"><div class="fold-inner"' + (open ? '' : ' inert') + '><div class="fold-pad res-fold-pad">' +
          '<div class="res-grid">' + items.map((it) => resourceCard(it, topic.id, b.id)).join('') + '</div>' +
        '</div></div></div></section>';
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
      const refund = revokeCardPoints(id);
      return { done: false, msg: '已恢复为待复习' + (refund > 0 ? ('，退回今日已发 ' + refund + ' 星币（撤销重打不刷分）') : '，今天再来一次也可以') };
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
    const earned4 = (typeof awardCardPoints === 'function') ? awardCardPoints(id, 4, '列表快速标记已复习：' + (entry ? entry.title : id)) : 0;
    if (typeof checkGoalAwards === 'function') checkGoalAwards();
    if (typeof checkBadges === 'function') checkBadges();
    if (typeof saveGrowth === 'function') saveGrowth();
    const roundNo = Math.min(nextStep + 1, INTERVALS.length);
    return { done: true, msg: '已划掉，下次回看：' + next + '（' + INTERVALS[nextStep] + ' 天后 · 第 ' + roundNo + ' 轮）' + (earned4 > 0 ? (' · +' + earned4 + ' 星币（翻面自评可得更多）') : ' · 今天已给过星币') + '；再点可撤销' };
  }

  function reviewRow(r, today) {
    const e = r.e;
    const info = r.info || reviewRoundInfo(e);
    const subject = subjectMeta(subjectOf(e), e.domain).title;
    const pal = subjectPalIndex(subjectOf(e));
    if (info.doneToday) {
      const d = diffDays(today, info.next);
      const nextText = d < 0 ? '已排期 ' + info.next : (d === 0 ? '今天' : (d === 1 ? '明天（' + info.next + '）' : d + ' 天后（' + info.next + '）'));
      return '<div class="review-row done pal-' + pal + '" data-review-row="' + esc(e.id) + '">' +
        '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
        '<span class="r-meta">' + esc(subject) + ' · 今天已复习 · 下一轮：' + esc(nextText) + '</span></span>' +
        reviewButtonHtml(e, true) + '</div>';
    }
    const d = diffDays(today, info.next);
    const when = d < 0 ? '已逾期 ' + (-d) + ' 天' : (d === 0 ? '今天到期' : (d === 1 ? '明天' : d + ' 天后（' + info.next + '）'));
    return '<div class="review-row pal-' + pal + '" data-review-row="' + esc(e.id) + '">' +
      '<span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
      '<span class="r-main"><a class="r-title" href="#/entry/' + encodeURIComponent(e.id) + '">' + esc(e.title) + '</a>' +
      '<span class="r-meta">' + esc(subject) + ' · ' + when + ' · 第 ' + info.round + ' 轮（间隔 ' + info.interval + ' 天）' +
      (info.rev ? ' · 已复习 ' + info.step + ' 轮' : ' · 尚未复习') + '</span></span>' +
      reviewButtonHtml(e, true) + '</div>';
  }

  function viewReview() {
    ui.revFold = ui.revFold || {};
    const today = todayStr();
    const rows = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }));
    const todayRows = sortTodayRows(rows.filter((r) => r.info.next <= today || (r.info.doneToday && r.info.wasDueToday)));
    const upcoming = rows.filter((r) => r.info.next > today && !r.info.doneToday)
      .sort((a, b) => a.info.next.localeCompare(b.info.next) || String(a.e.title).localeCompare(String(b.e.title), 'zh'));
    const activeRounds = todayRows.map((r) => r.info.round);
    const pendingCount = todayRows.filter((r) => !r.info.doneToday).length;
    const doneCount = todayRows.length - pendingCount;
    const dueTitle = doneCount
      ? '今天该回看（待复习 ' + pendingCount + ' · 已完成 ' + doneCount + '）'
      : '今天该回看（' + pendingCount + '）';

    let html = '<div class="page-head"><h1>复习计划</h1><p class="page-sub">按艾宾浩斯遗忘曲线安排：学完后第 1、2、4、7、15、30 天各回看一次；按科目折叠分组，点「已复习」原地划线、再点「撤销」恢复并退回星币。</p></div>';
    html += '<div class="review-board card">' + stageStrip(activeRounds) + depositReviewBanner() + '</div>' +
      overdueDepositHtml() +
      '<div class="section-tools" style="justify-content:flex-end;margin-bottom:8px"><a class="btn btn-gold btn-sm" href="' + hashWith('/quest', { mode: 'due' }) + '">按到期队列去闯关翻面 →</a></div>';
    html += '<section class="section"><div class="section-head"><h2>' + dueTitle + '</h2></div>';
    html += todayRows.length
      ? (doneCount && !pendingCount ? '<div class="today-done-tip">今天的复习都划掉啦，点「撤销」可以恢复。</div>' : '') + reviewSubjectGroupsHtml(todayRows, today, 'due')
      : '<div class="empty">今天没有到期的学习卡片 🎉</div>';
    html += '</section>';

    html += '<section class="section"><div class="section-head"><h2>接下来（' + upcoming.length + '）</h2></div>';
    html += upcoming.length
      ? reviewSubjectGroupsHtml(upcoming, today, 'up')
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

/* ================================================================
     学习激励与闯关系统（本地存储 kb_growth_v1）+ 本地个人信息隔离
     ================================================================ */
  const GROWTH_KEY = 'kb_growth_v1';
  const PERSONAL_KEY = 'kb_local_personal_v1';
  const FOLD_SESSION_KEY = 'kb_fold_v1';
  const BACKUP_ARCHIVE_KEY = 'kb_last_import_backup_v1';

  function reduceMotion() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }

  /* ---------------- 本地个人信息（绝不上传 GitHub） ---------------- */
  function isLocalPersonalEnv() {
    return location.protocol === 'file:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.hostname === '[::1]';
  }

  let personalOverride = null;
  function readPersonalOverride() {
    try {
      const raw = localStorage.getItem(PERSONAL_KEY);
      personalOverride = raw ? JSON.parse(raw) : null;
    } catch (e) { /* ignore */ }
    return personalOverride;
  }

  function getEffectivePersonal() {
    const ov = readPersonalOverride();
    const fileCfg = (isLocalPersonalEnv() && window.KB_LOCAL_PERSONAL && typeof window.KB_LOCAL_PERSONAL === 'object') ? window.KB_LOCAL_PERSONAL : null;
    const name = (ov && ov.name != null && String(ov.name).trim() !== '') ? String(ov.name).trim() : (fileCfg && fileCfg.name ? String(fileCfg.name).trim() : '');
    const studentId = (ov && ov.studentId != null && String(ov.studentId).trim() !== '') ? String(ov.studentId).trim() : (fileCfg && fileCfg.studentId ? String(fileCfg.studentId).trim() : '');
    const showPersonal = ov ? (ov.showPersonal === false || ov.show === false ? false : true) : true;
    return { name: name, studentId: studentId, showPersonal: showPersonal };
  }

  function personalInfoLine() {
    const p = getEffectivePersonal();
    if (!p.showPersonal) return '';
    const parts = [];
    if (p.name) parts.push(p.name);
    if (p.studentId) parts.push('学号：' + p.studentId);
    return parts.join(' · ');
  }

  /* 在 Markdown 渲染前处理 {{LOCAL_PERSONAL_INFO}} 行：本地有信息则替换，无信息则整行删除 */
  function applyLocalPersonal(md) {
    const src = String(md == null ? '' : md);
    if (src.indexOf('{{LOCAL_PERSONAL_INFO}}') < 0) return src;
    const lineVal = personalInfoLine();
    if (!lineVal) {
      return src.replace(/^[^\n]*\{\{LOCAL_PERSONAL_INFO\}\}[^\n]*(?:\r?\n|$)/gm, '').replace(/\{\{LOCAL_PERSONAL_INFO\}\}/g, '');
    }
    return src.replace(/^[^\n]*\{\{LOCAL_PERSONAL_INFO\}\}[^\n]*$/gm, (line) => {
      if (line.trim() === '{{LOCAL_PERSONAL_INFO}}') return '实验人：' + lineVal;
      return line.replace('{{LOCAL_PERSONAL_INFO}}', lineVal);
    });
  }

  function loadLocalPersonalScript() {
    if (!isLocalPersonalEnv()) return Promise.resolve(false);
    if (window.KB_LOCAL_PERSONAL) return Promise.resolve(true);
    return new Promise((resolve) => {
      try {
        const s = document.createElement('script');
        const baseHref = location.href.split('#')[0].split('?')[0];
        s.src = new URL('data/local-personal.js', baseHref).href;
        s.async = true;
        s.onload = () => { resolve(true); };
        s.onerror = () => { resolve(false); };
        document.head.appendChild(s);
      } catch (e) { resolve(false); }
    });
  }

  /* ---------------- 激励存档结构与默认值 ---------------- */
  const SKINS = [
    { id: 'default', name: '暖白墨绿焦糖', desc: '默认手帐配色', ruleText: '默认拥有', unlock: () => true },
    { id: 'berry', name: '草莓奶油', desc: '暖粉奶油配焦糖', ruleText: '累计赚取 200 星币解锁', unlock: () => growth.totalEarned >= 200 },
    { id: 'lavender', name: '薰衣草手帐', desc: '淡紫奶杏色纸面', ruleText: '累计赚取 600 星币解锁', unlock: () => growth.totalEarned >= 600 },
    { id: 'seasalt', name: '海盐柠檬', desc: '奶油蓝配暖焦糖', ruleText: '累计赚取 1000 星币或最长连续 5 天解锁', unlock: () => growth.totalEarned >= 1000 || growth.maxStreak >= 5 },
    { id: 'kraft', name: '复古牛皮纸', desc: '牛皮纸与深咖啡墨色', ruleText: '累计赚取 2000 星币或最长连续 14 天解锁', unlock: () => growth.totalEarned >= 2000 || growth.maxStreak >= 14 }
  ];

  const BADGE_DEFS = [
    { id: 'first_quest', icon: '🎖️', name: '初来乍到', desc: '首次完成今日打卡（标准三件事或 5 分钟保底）' },
    { id: 'streak3', icon: '🔥', name: '小焰苗 · 连打 3 天', desc: '连续打卡满 3 天' },
    { id: 'streak7', icon: '🔥', name: '旺火 · 连打 7 天', desc: '连续打卡满 7 天' },
    { id: 'streak21', icon: '🔥', name: '烈焰 · 连打 21 天', desc: '连续打卡满 21 天' },
    { id: 'streak50', icon: '🌟', name: '不灭星火 · 连打 50 天', desc: '连续打卡满 50 天' },
    { id: 'streak100', icon: '👑', name: '百日之约 · 连打 100 天', desc: '连续打卡满 100 天' },
    { id: 'rev100', icon: '📚', name: '百卡斩', desc: '累计完成复习/自评 100 次' },
    { id: 'rev500', icon: '📖', name: '五百次回眸', desc: '累计完成复习/自评 500 次' },
    { id: 'focus10h', icon: '⏳', name: '专注十小时', desc: '累计专注时长达到 10 小时' },
    { id: 'coin5000', icon: '💰', name: '星币小富翁', desc: '累计赚取星币达 5000' },
    { id: 'loot1', icon: '🧋', name: '第一次兑现', desc: '首次把心愿券标记为已兑现' },
    { id: 'pledge1', icon: '🤝', name: '一诺千金', desc: '首次完成每周押金守约' }
  ];

  function defaultWishes() {
    return [
      { id: 'w-milktea', title: '一杯喜欢的奶茶', price: 200 },
      { id: 'w-hotpot', title: '周末一顿火锅 / 看场电影', price: 600 },
      { id: 'w-rest', title: '彻底躺平半天、无负罪感休息券', price: 300 },
      { id: 'w-gear', title: '买一件种草的学习/硬件好物（预算内）', price: 1500 }
    ];
  }

  function defaultGrowth() {
    return {
      coins: 0, totalEarned: 0, totalReviews: 0, totalFocusMin: 0,
      streak: 0, maxStreak: 0, lastCheckinDate: '', lastMissResolvedDate: '', streakBroken: false,
      makeupCards: 2, pendingMakeup: null,
      daily: {}, cardLedger: {}, weakWatch: {}, ledger: [],
      wishes: defaultWishes(), loot: [],
      deposit: { active: false, amount: 50, targetDays: 5, penaltyText: '', weekStart: '', awaitingPenalty: false },
      depositHistory: [], penaltyTotal: 0,
      badges: [], stickers: [], skin: 'default',
      pomodoro: null,
      questCfg: { debtCount: 8, weakCount: 4, freshCount: 2 },
      radarRead: {}
    };
  }

  function normalizeGrowth(raw) {
    const base = defaultGrowth();
    const o = (raw && typeof raw === 'object') ? raw : {};
    Object.keys(base).forEach((k) => {
      if (o[k] !== undefined && o[k] !== null) base[k] = o[k];
    });
    base.deposit = Object.assign(defaultGrowth().deposit, o.deposit || {});
    base.questCfg = Object.assign(defaultGrowth().questCfg, o.questCfg || {});
    if (!Array.isArray(base.wishes) || !base.wishes.length) base.wishes = defaultWishes();
    if (!Array.isArray(base.loot)) base.loot = [];
    if (!Array.isArray(base.depositHistory)) base.depositHistory = [];
    if (!Array.isArray(base.badges)) base.badges = [];
    if (!Array.isArray(base.stickers)) base.stickers = [];
    if (!base.daily || typeof base.daily !== 'object') base.daily = {};
    if (!base.cardLedger || typeof base.cardLedger !== 'object') base.cardLedger = {};
    if (!base.ledger || !Array.isArray(base.ledger)) base.ledger = [];
    base.coins = Math.max(0, Math.round(Number(base.coins) || 0));
    base.makeupCards = Math.max(0, Math.min(5, Math.round(Number(base.makeupCards) || 0)));
    if (!SKINS.some((s) => s.id === base.skin)) base.skin = 'default';
    return base;
  }

  function loadGrowth() {
    try {
      const raw = localStorage.getItem(GROWTH_KEY);
      if (raw) return normalizeGrowth(JSON.parse(raw));
    } catch (e) { /* ignore */ }
    return normalizeGrowth(defaultGrowth());
  }

  let growth = loadGrowth();

  function saveGrowth() {
    try { localStorage.setItem(GROWTH_KEY, JSON.stringify(growth)); } catch (e) { /* ignore */ }
  }

  function getDaily(dateStr) {
    const ds = dateStr || todayStr();
    if (!growth.daily[ds]) growth.daily[ds] = {};
    return growth.daily[ds];
  }

  /* 积分流水账本（保留最近 100 条，界面展示最近 50 条） */
  function changeCoins(delta, reason) {
    const before = growth.coins;
    const after = Math.max(0, Math.round(before + delta));
    const actual = after - before;
    growth.coins = after;
    if (actual > 0) growth.totalEarned = (growth.totalEarned || 0) + actual;
    const d = getDaily(todayStr());
    if (actual > 0) d.earned = (d.earned || 0) + actual;
    if (actual !== 0) {
      growth.ledger.unshift({ ts: Date.now(), date: todayStr(), delta: actual, balance: after, reason: String(reason || '') });
      if (growth.ledger.length > 100) growth.ledger.length = 100;
    }
    return actual;
  }

  /* ---------------- 单卡星币防刷与撤销退回（当日上限差额法） ---------------- */
  function getCardLedger(id) {
    const t = todayStr();
    if (!growth.cardLedger[t]) growth.cardLedger[t] = {};
    if (!growth.cardLedger[t][id]) growth.cardLedger[t][id] = { grantedCap: 0, active: 0, everAwarded: false, counted: false };
    return growth.cardLedger[t][id];
  }

  function awardCardPoints(id, nominalPoints, reason) {
    const e = getCardLedger(id);
    const target = e.everAwarded ? Math.min(nominalPoints, e.grantedCap) : nominalPoints;
    const delta = Math.max(0, target - e.active);
    if (delta > 0) {
      changeCoins(delta, reason);
      e.active += delta;
      e.everAwarded = true;
      e.grantedCap = Math.max(e.grantedCap, e.active);
    }
    if (!e.counted) {
      e.counted = true;
      growth.totalReviews = (growth.totalReviews || 0) + 1;
    }
    return delta;
  }

  function revokeCardPoints(id) {
    const e = getCardLedger(id);
    const refund = e.active || 0;
    if (refund > 0) {
      changeCoins(-refund, '撤销复习，退回该卡已发星币');
      e.active = 0;
    }
    saveGrowth();
    return refund;
  }

  /* ---------------- 周日期与打卡状态 ---------------- */
  function mondayOf(dateStr) {
    const p = String(dateStr || todayStr()).split('-').map(Number);
    const d = new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
    const offset = (d.getDay() + 6) % 7; // 周一为一周开始
    d.setDate(d.getDate() - offset);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function weekCheckinDays(weekStart) {
    let n = 0;
    for (let i = 0; i < 7; i++) {
      const ds = addDays(weekStart, i);
      const d = growth.daily[ds];
      if (d && (d.checkinAwarded || d.makeupUsed)) n++;
    }
    return n;
  }

  function applyBreakPenalty(missDate) {
    growth.streak = 0;
    growth.streakBroken = true;
    growth.lastMissResolvedDate = missDate || addDays(todayStr(), -1);
    growth.pendingMakeup = null;
    changeCoins(-50, '断签惩罚：扣除 50 星币');
    saveGrowth();
  }

  function resolveMakeup(useCard) {
    const pm = growth.pendingMakeup;
    if (!pm) return { ok: false };
    const missDate = pm.missDate;
    if (useCard && growth.makeupCards > 0) {
      growth.makeupCards -= 1;
      growth.streak = (pm.prevStreak || 0) + 1;
      growth.maxStreak = Math.max(growth.maxStreak || 0, growth.streak);
      growth.lastCheckinDate = missDate;
      growth.streakBroken = false;
      growth.lastMissResolvedDate = missDate;
      const d = getDaily(missDate);
      d.makeupUsed = true;
      d.checkedIn = true;
      growth.pendingMakeup = null;
      saveGrowth();
      checkBadges();
      return { ok: true, used: true, streak: growth.streak };
    }
    applyBreakPenalty(missDate);
    return { ok: true, used: false, streak: 0 };
  }

  /* 跨天断签检测（幂等，可在加载/渲染/定时器里反复调用） */
  function ensureDailyRollover() {
    const today = todayStr();
    const yesterday = addDays(today, -1);
    const twoDaysAgo = addDays(today, -2);
    if (growth.pendingMakeup && growth.pendingMakeup.missDate !== yesterday) {
      // 补签提示对应的日期已不再是昨天（又跨天了），按未补签处理
      applyBreakPenalty(growth.pendingMakeup.missDate);
    }
    if (growth.lastCheckinDate === today || growth.lastCheckinDate === yesterday) {
      if (growth.lastMissResolvedDate !== yesterday) { growth.lastMissResolvedDate = yesterday; saveGrowth(); }
      return;
    }
    if (growth.lastMissResolvedDate === yesterday) return;

    if (!growth.lastCheckinDate) {
      // 全新用户从不惩罚
      growth.lastMissResolvedDate = yesterday;
      saveGrowth();
      return;
    }
    if (growth.lastCheckinDate === twoDaysAgo) {
      if (growth.makeupCards > 0) {
        if (!growth.pendingMakeup || growth.pendingMakeup.missDate !== yesterday) {
          growth.pendingMakeup = { missDate: yesterday, prevStreak: growth.streak || 0, prevLast: growth.lastCheckinDate };
          saveGrowth();
        }
        return;
      }
      applyBreakPenalty(yesterday);
      toast('昨天断签了：连续火苗清零，星币扣 50（不足扣到 0）', 4200);
      return;
    }
    // 连续断签超过 1 天，补签卡无法跨越中间缺口
    applyBreakPenalty(yesterday);
    toast('已多日未打卡，火苗重新累计并扣 50 星币（可用补签卡保 1 天缺口）', 4200);
  }

  function completeDailyCheckin(sourceLabel) {
    const today = todayStr();
    const d = getDaily(today);
    if (d.checkinAwarded) return false;
    d.checkinAwarded = true;
    d.checkedIn = true;
    d.checkinSource = sourceLabel || '今日打卡';
    const prevStreak = growth.streak || 0;
    if (growth.lastCheckinDate !== today) {
      if (growth.lastCheckinDate === addDays(today, -1) && !growth.streakBroken) {
        growth.streak = prevStreak + 1;
      } else {
        growth.streak = 1;
      }
    }
    growth.streakBroken = false;
    growth.lastCheckinDate = today;
    growth.maxStreak = Math.max(growth.maxStreak || 0, growth.streak);
    growth.lastMissResolvedDate = addDays(today, -1);
    let giftMsg = '';
    if (prevStreak > 0 && Math.floor(growth.streak / 7) > Math.floor(prevStreak / 7) || (prevStreak === 0 && growth.streak % 7 === 0 && growth.streak > 0)) {
      const beforeCards = growth.makeupCards;
      growth.makeupCards = Math.min(5, growth.makeupCards + 1);
      if (growth.makeupCards > beforeCards) giftMsg = '，另送 1 张补签卡（每满 7 天赠 1 张）';
    }
    changeCoins(20, '今日打卡奖励（' + (sourceLabel || '') + '）' + giftMsg);
    saveGrowth();
    checkBadges();
    spawnConfetti();
    toast('🏆 打卡成功！+20 星币，连续火苗第 ' + growth.streak + ' 天' + giftMsg, 3600);
    return true;
  }

  /* ---------------- 每日三件事固定计划与进度 ---------------- */
  function shuffleArr(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function weakPoolEntries() {
    return ENTRIES.filter((e) => (e.weaknesses && e.weaknesses.length) || effStatus(e) !== '已掌握');
  }

  function ensureDailyPlan() {
    const today = todayStr();
    const yesterday = addDays(today, -1);
    const d = getDaily(today);
    if (d.plan && Array.isArray(d.plan.debtIds) && Array.isArray(d.plan.weakIds) && Array.isArray(d.plan.freshIds)) return d.plan;
    const cfg = growth.questCfg || { debtCount: 8, weakCount: 4, freshCount: 2 };
    const dueRows = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }))
      .filter((r) => r.info.next <= today || (r.info.doneToday && r.info.wasDueToday));
    const sortedDue = sortTodayRows(dueRows).map((r) => r.e.id);
    const debtIds = sortedDue.slice(0, Math.max(1, Number(cfg.debtCount) || 8));

    const weakAll = weakPoolEntries();
    const debtSet = new Set(debtIds);
    let weakOrdered = shuffleArr(weakAll.filter((e) => !debtSet.has(e.id)).map((e) => e.id));
    if (weakOrdered.length < (Number(cfg.weakCount) || 4)) {
      const extra = shuffleArr(weakAll.filter((e) => !weakOrdered.includes(e.id)).map((e) => e.id));
      weakOrdered = weakOrdered.concat(extra);
    }
    const weakIds = weakOrdered.slice(0, Number(cfg.weakCount) || 4);

    const freshCandidates = ENTRIES.filter((e) => !state.reviews[e.id]);
    freshCandidates.sort((a, b) => {
      const ya = a.date === yesterday ? 0 : 1;
      const yb = b.date === yesterday ? 0 : 1;
      if (ya !== yb) return ya - yb;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    const used = new Set(debtIds.concat(weakIds));
    let freshOrdered = freshCandidates.filter((e) => !used.has(e.id)).map((e) => e.id);
    if (freshOrdered.length < (Number(cfg.freshCount) || 2)) {
      freshOrdered = freshOrdered.concat(freshCandidates.filter((e) => freshOrdered.includes(e.id)).map((e) => e.id));
    }
    const freshIds = freshOrdered.slice(0, Number(cfg.freshCount) || 2);
    d.plan = { debtIds: debtIds, weakIds: weakIds, freshIds: freshIds };
    saveGrowth();
    return d.plan;
  }

  function isCardDoneToday(id) {
    const r = state.reviews[id];
    return !!(r && r.doneOn === todayStr());
  }

  function todayQuestStats() {
    const plan = ensureDailyPlan();
    const d = getDaily(todayStr());
    const debtTotal = plan.debtIds.length;
    const weakTotal = plan.weakIds.length;
    const freshTotal = plan.freshIds.length;
    const debtDoneN = plan.debtIds.filter(isCardDoneToday).length;
    const weakDoneN = plan.weakIds.filter(isCardDoneToday).length;
    const freshDoneN = plan.freshIds.filter(isCardDoneToday).length;
    const focusMin = d.focusMin || 0;
    const freshOk = freshDoneN >= freshTotal || focusMin >= 25 || (d.pomCount || 0) >= 1;
    const debtOk = debtDoneN >= debtTotal;
    const weakOk = weakDoneN >= weakTotal;
    const dueAll = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }));
    const dueTodayAll = dueAll.filter((r) => r.info.next <= todayStr() || (r.info.doneToday && r.info.wasDueToday)).length;
    return {
      plan: plan, d: d,
      debtDoneN: debtDoneN, debtTotal: debtTotal, debtOk: debtOk,
      weakDoneN: weakDoneN, weakTotal: weakTotal, weakOk: weakOk,
      freshDoneN: freshDoneN, freshTotal: freshTotal, freshOk: freshOk, focusMin: focusMin,
      allDone: debtOk && weakOk && freshOk,
      dueTodayAll: dueTodayAll,
      todayClearedDebt: ENTRIES.filter((e) => { const inf = reviewRoundInfo(e); return inf.doneToday && inf.wasDueToday; }).length
    };
  }

  function checkGoalAwards() {
    const st = todayQuestStats();
    if (st.debtTotal > 0 && st.debtOk && !st.d.debtBonus) {
      st.d.debtBonus = true;
      changeCoins(30, '清账红包：完成今日第一关清旧账计划');
      spawnConfetti();
      toast('🧧 清完第一关旧账，额外掉落清账红包 +30 星币！', 3600);
    }
    if (st.allDone) completeDailyCheckin('标准三件事');
    saveGrowth();
  }

  /* 底层复习记录推进（与 toggleReview 结构一致，支持 prev 撤销） */
  function applyReviewProgress(id, mode) {
    const today = todayStr();
    const cur = state.reviews[id] || null;
    const curStep = cur && Number.isFinite(Number(cur.step)) ? Math.max(0, Math.min(Number(cur.step), INTERVALS.length - 1)) : 0;
    const entry = ENTRIES.find((x) => x.id === id);
    const oldNext = cur && cur.next ? cur.next : addDays((entry && entry.date) || today, INTERVALS[0]);
    const prev = cur ? { step: cur.step, last: cur.last, next: cur.next } : null;
    let nextStep = curStep, nextDate = today, wasDue = oldNext <= today;
    if (mode === 'good') {
      nextStep = Math.min(curStep + 1, INTERVALS.length - 1);
      nextDate = addDays(today, INTERVALS[nextStep]);
    } else if (mode === 'mid') {
      nextStep = Math.max(0, curStep - 1);
      nextDate = addDays(today, INTERVALS[nextStep]);
    } else { // giveup：今天先尽力，明天优先再看
      nextStep = curStep;
      nextDate = addDays(today, 1);
    }
    state.reviews[id] = { step: nextStep, last: today, next: nextDate, doneOn: today, wasDue: wasDue, prev: prev };
    saveState();
    return { next: nextDate, interval: INTERVALS[nextStep], round: nextStep + 1 };
  }

  /* ---------------- 勋章、贴纸与撒花 ---------------- */
  function checkBadgeCondition(id) {
    const unlocked = (growth.badges || []).includes(id);
    if (unlocked) return true;
    switch (id) {
      case 'first_quest': return Object.values(growth.daily || {}).some((d) => d && (d.checkinAwarded || d.makeupUsed));
      case 'streak3': return growth.maxStreak >= 3 || growth.streak >= 3;
      case 'streak7': return growth.maxStreak >= 7 || growth.streak >= 7;
      case 'streak21': return growth.maxStreak >= 21 || growth.streak >= 21;
      case 'streak50': return growth.maxStreak >= 50 || growth.streak >= 50;
      case 'streak100': return growth.maxStreak >= 100 || growth.streak >= 100;
      case 'rev100': return (growth.totalReviews || 0) >= 100;
      case 'rev500': return (growth.totalReviews || 0) >= 500;
      case 'focus10h': return (growth.totalFocusMin || 0) >= 600;
      case 'coin5000': return (growth.totalEarned || 0) >= 5000;
      case 'loot1': return growth.loot.some((l) => l && l.redeemed);
      case 'pledge1': return growth.depositHistory.some((h) => h && h.result === 'redeemed');
      default: return false;
    }
  }

  function checkBadges() {
    const newly = [];
    BADGE_DEFS.forEach((b) => {
      if (!growth.badges.includes(b.id) && checkBadgeCondition(b.id)) {
        growth.badges.push(b.id);
        newly.push(b);
      }
    });
    if (newly.length) {
      saveGrowth();
      spawnConfetti();
      toast('🎖️ 解锁新勋章：' + newly.map((b) => b.name).join('、'), 3600);
      const box = $('#badge-unlock-toast');
      if (box) {
        box.innerHTML = newly.map((b) => '<div class="badge-pop"><span>' + b.icon + '</span><div><b>解锁勋章：' + esc(b.name) + '</b><small>' + esc(b.desc) + '</small></div></div>').join('');
        box.hidden = false;
        setTimeout(() => { box.hidden = true; }, 3800);
      }
      if (parseHash().path === '/growth') rerenderKeepScroll();
    }
    return newly;
  }

  function spawnConfetti() {
    if (reduceMotion()) return;
    let box = $('#kb-confetti-box');
    if (!box) {
      box = document.createElement('div');
      box.id = 'kb-confetti-box';
      box.setAttribute('aria-hidden', 'true');
      document.body.appendChild(box);
    }
    const colors = ['#e2b267', '#d38463', '#c77d85', '#8fb2a5', '#e8c990', '#a984b5'];
    for (let i = 0; i < 20; i++) {
      const s = document.createElement('i');
      s.className = 'confetti-p';
      s.style.left = (12 + Math.random() * 76) + '%';
      s.style.background = colors[i % colors.length];
      s.style.animationDelay = (Math.random() * 0.18) + 's';
      s.style.transform = 'rotate(' + Math.round(Math.random() * 180) + 'deg)';
      box.appendChild(s);
      setTimeout(() => { if (s.parentNode) s.remove(); }, 1700);
    }
  }

  /* ---------------- 自定义手帐弹窗（替代原生 confirm，键盘鼠标友好） ---------------- */
  let modalCallbacks = {};
  function openModal(opts) {
    closeModal();
    const o = opts || {};
    modalCallbacks = o.onAction || {};
    const wrap = document.createElement('div');
    wrap.className = 'kb-modal-mask';
    wrap.id = 'kb-modal-mask';
    wrap.innerHTML = '<div class="kb-modal" role="dialog" aria-modal="true" aria-label="' + esc(o.title || '提示') + '">' +
      '<h3 class="kb-modal-title">' + esc(o.title || '提示') + '</h3>' +
      '<div class="kb-modal-body">' + (o.html || ('<p>' + esc(o.text || '') + '</p>')) + '</div>' +
      '<div class="kb-modal-actions">' +
        (o.cancelLabel !== '' ? '<button type="button" class="btn btn-paper" data-modal-close="1">' + esc(o.cancelLabel || '先不弄') + '</button>' : '') +
        (o.confirmLabel ? '<button type="button" class="btn ' + (o.confirmClass || 'btn-primary') + '" data-modal-confirm="1">' + esc(o.confirmLabel) + '</button>' : '') +
      '</div></div>';
    document.body.appendChild(wrap);
    if (typeof modalCallbacks._onOpen === 'function') modalCallbacks._onOpen(wrap);
    const cBtn = $('[data-modal-confirm]', wrap) || $('.kb-modal button', wrap);
    if (cBtn) setTimeout(() => { try { cBtn.focus(); } catch (e) { /* ignore */ } }, 20);
  }
  function closeModal() {
    const m = $('#kb-modal-mask');
    if (m) m.remove();
    modalCallbacks = {};
  }

  /* ---------------- 皮肤 ---------------- */
  let skinPreviewId = null;
  function applySkin() {
    const id = skinPreviewId || growth.skin || 'default';
    SKINS.forEach((s) => document.documentElement.classList.remove('theme-' + s.id));
    document.documentElement.classList.add('theme-' + (SKINS.some((s) => s.id === id) ? id : 'default'));
  }

  /* ---------------- 心愿商店与战利品 ---------------- */
  function buyWish(wishId) {
    const w = growth.wishes.find((x) => x.id === wishId);
    if (!w || growth.coins < w.price) return false;
    growth.coins -= w.price; // 心愿兑换是真实扣减余额，不计入惩罚
    growth.ledger.unshift({ ts: Date.now(), date: todayStr(), delta: -w.price, balance: growth.coins, reason: '心愿兑换：' + w.title });
    if (growth.ledger.length > 100) growth.ledger.length = 100;
    growth.loot.unshift({ id: 'loot-' + Date.now() + '-' + Math.floor(Math.random() * 999), wishId: w.id, title: w.title, price: w.price, date: todayStr(), redeemed: false, redeemedDate: '' });
    saveGrowth();
    checkBadges();
    return true;
  }

  /* ---------------- 每周押金契约（纯本地账本，不碰支付） ---------------- */
  function depositProgressHtml(compact) {
    const dep = growth.deposit;
    if (!dep || !dep.active) return '';
    const done = weekCheckinDays(dep.weekStart || mondayOf(todayStr()));
    const left = Math.max(0, (dep.targetDays || 0) - done);
    const pct = Math.min(100, Math.round(done / Math.max(1, dep.targetDays || 1) * 100));
    let h = '<div class="deposit-mini' + (compact ? ' compact' : '') + '" data-deposit-banner>' +
      '<div class="deposit-mini-top"><b>本周对赌进度</b><span>本周押金 ¥' + esc(dep.amount) + ' · 目标 ' + esc(dep.targetDays) + ' 天 · 已打卡 ' + done + ' 天 · 还剩 ' + left + ' 天</span></div>' +
      '<div class="q-bar"><i style="width:' + pct + '%"></i></div>';
    if (dep.penaltyText) h += '<div class="deposit-penalty-note">未做到约定：' + esc(dep.penaltyText) + '</div>';
    if (dep.awaitingPenalty) {
      h += '<div class="deposit-warn">本周押金暂未达标（已打卡 ' + done + ' / ' + esc(dep.targetDays) + ' 天）。<button type="button" class="btn btn-berry btn-sm" data-deposit-forfeit="1">按约认罚（记录这笔损失）</button></div>';
    }
    h += '</div>';
    return h;
  }

  function overdueDepositHtml() {
    const dep = growth.deposit;
    if (!dep || !dep.active) return '';
    const curMon = mondayOf(todayStr());
    if (!dep.weekStart || dep.weekStart === curMon) return '';
    const done = weekCheckinDays(dep.weekStart);
    const met = done >= (dep.targetDays || 0);
    return '<div class="deposit-overdue card" data-deposit-overdue>' +
      '<b>📌 上一周（' + esc(dep.weekStart) + ' 起）押金契约还没结算</b>' +
      '<p>押金 ¥' + esc(dep.amount) + ' · 目标 ' + esc(dep.targetDays) + ' 天 · 实际打卡 ' + done + ' 天 · ' + (met ? '已达标，快来赎回！' : '未达标') + '</p>' +
      '<div class="row-actions">' +
        (met ? '<button type="button" class="btn btn-gold btn-sm" data-deposit-redeem-week="' + esc(dep.weekStart) + '">守约成功 · 赎回押金 +100</button>' : '<button type="button" class="btn btn-berry btn-sm" data-deposit-forfeit-week="' + esc(dep.weekStart) + '">按约认罚（记录 ¥' + esc(dep.amount) + ' 损失）</button>') +
      '</div></div>';
  }

  function settleDepositRedeem(weekStart) {
    const wk = weekStart || growth.deposit.weekStart || mondayOf(todayStr());
    const already = growth.depositHistory.some((h) => h.weekStart === wk && h.result === 'redeemed');
    if (already) { toast('这一周已经结算过守约奖励啦，不重复发放'); return false; }
    const done = weekCheckinDays(wk);
    if (done < (growth.deposit.targetDays || 0)) {
      toast('本周打卡 ' + done + ' 天，尚未达到目标 ' + growth.deposit.targetDays + ' 天');
      if (weekStart === mondayOf(todayStr())) { growth.deposit.awaitingPenalty = true; saveGrowth(); rerenderKeepScroll(); }
      return false;
    }
    const dep = growth.deposit;
    growth.depositHistory.unshift({ weekStart: wk, amount: dep.amount, targetDays: dep.targetDays, doneDays: done, result: 'redeemed', penaltyText: dep.penaltyText || '', closedOn: todayStr() });
    if (dep.weekStart === wk) { dep.active = false; dep.awaitingPenalty = false; }
    changeCoins(100, '押金契约守约赎回奖励');
    growth.stickers.unshift({ name: '守约贴纸 · 一诺千金', weekStart: wk, date: todayStr() });
    saveGrowth();
    checkBadges();
    spawnConfetti();
    toast('🎉 守约成功！押金 ¥' + dep.amount + ' 已赎回，额外奖励 +100 星币！', 4200);
    rerenderKeepScroll();
    return true;
  }

  function forfeitDeposit(weekStart) {
    const wk = weekStart || growth.deposit.weekStart || mondayOf(todayStr());
    if (growth.depositHistory.some((h) => h.weekStart === wk && h.result !== 'pending')) {
      if (growth.deposit.weekStart === wk && !growth.deposit.active) { rerenderKeepScroll(); return; }
    }
    const dep = growth.deposit;
    const done = weekCheckinDays(wk);
    growth.penaltyTotal = (Number(growth.penaltyTotal) || 0) + (Number(dep.amount) || 0);
    growth.depositHistory.unshift({ weekStart: wk, amount: dep.amount, targetDays: dep.targetDays, doneDays: done, result: 'penalized', penaltyText: dep.penaltyText || '', closedOn: todayStr() });
    dep.active = false;
    dep.awaitingPenalty = false;
    saveGrowth();
    toast('已按约记录违约成本 ¥' + dep.amount + '（累计 ¥' + growth.penaltyTotal + '），现实兑现别赖账哦', 4200);
    rerenderKeepScroll();
  }

  /* ---------------- 番茄钟（本地持久化计时状态，切后台如实标记） ---------------- */
  function pomodoroState() { return growth.pomodoro; }

  function pomRemainMs() {
    const p = growth.pomodoro;
    if (!p) return 0;
    if (p.running && p.endAt) return Math.max(0, p.endAt - Date.now());
    return Math.max(0, p.remainMs || 0);
  }

  function formatMsClock(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60), s = totalSec % 60;
    return pad2(m) + ':' + pad2(s);
  }

  function setPomMode(minutes) {
    const m = [15, 25, 45].includes(Number(minutes)) ? Number(minutes) : 25;
    const prev = growth.pomodoro;
    growth.pomodoro = { minutes: m, remainMs: m * 60000, running: false, endAt: 0, leftTab: false, label: (prev && prev.label) || '' };
    saveGrowth();
    renderPomClockInPlace();
  }

  function togglePomRun() {
    let p = growth.pomodoro;
    if (!p) { setPomMode(25); p = growth.pomodoro; }
    if (p.running) {
      p.remainMs = pomRemainMs();
      p.running = false;
      p.endAt = 0;
    } else {
      if (p.remainMs <= 1000) p.remainMs = (p.minutes || 25) * 60000;
      p.endAt = Date.now() + p.remainMs;
      p.running = true;
    }
    saveGrowth();
    renderPomClockInPlace();
  }

  function finishPomodoro(autoEnded) {
    const p = growth.pomodoro;
    if (!p) return;
    const totalMs = (p.minutes || 25) * 60000;
    const remain = autoEnded ? 0 : pomRemainMs();
    const elapsedMin = Math.floor((totalMs - remain) / 60000);
    if (elapsedMin < 1 && !autoEnded) {
      toast('这次专注还不到 1 分钟，再坐一会儿吧');
      return;
    }
    const creditMin = autoEnded ? (p.minutes || 25) : Math.min(p.minutes || 25, elapsedMin);
    const leftTab = !!p.leftTab;
    const label = p.label || '';
    const minutesFull = p.minutes || 25;
    p.running = false; p.endAt = 0; p.remainMs = creditMin >= minutesFull ? minutesFull * 60000 : remain;
    saveGrowth();
    openModal({
      title: autoEnded ? '⏰ 专注时间到！' : '⏳ 结束并记账',
      html: '<p>本次已专注 <b>' + creditMin + ' 分钟</b>' + (label ? '（目标：' + esc(label) + '）' : '') + '。</p>' +
        (leftTab ? '<p class="modal-warn-text">系统记录到这次计时<b>中途切出过标签页</b>。诚实一点：这 ' + creditMin + ' 分钟还算专注吗？</p>' : '<p>确认入账后会按每分钟 1 星币发放专注奖励（每天最多计 8 个番茄的星币）。</p>'),
      confirmLabel: '算专注，确认入账',
      cancelLabel: '不计入，重新计时',
      onAction: {
        confirm: () => { creditPomodoro(creditMin, label); }
      }
    });
  }

  function creditPomodoro(minutes, label) {
    const today = todayStr();
    const d = getDaily(today);
    d.focusMin = (d.focusMin || 0) + minutes;
    growth.totalFocusMin = (growth.totalFocusMin || 0) + minutes;
    if (d.pomRewardCount == null) d.pomRewardCount = 0;
    let reward = 0;
    if (d.pomRewardCount < 8) {
      d.pomRewardCount += 1;
      d.pomCount = (d.pomCount || 0) + 1;
      reward = changeCoins(minutes, '专注番茄钟入账（' + minutes + ' 分钟' + (label ? '：' + label : '') + '）');
    }
    growth.pomodoro = { minutes: (growth.pomodoro && growth.pomodoro.minutes) || 25, remainMs: ((growth.pomodoro && growth.pomodoro.minutes) || 25) * 60000, running: false, endAt: 0, leftTab: false, label: label || '' };
    saveGrowth();
    checkGoalAwards();
    checkBadges();
    toast('⏳ 已入账 ' + minutes + ' 分钟专注' + (reward > 0 ? '，+' + reward + ' 星币' : '（今日番茄奖励已达上限，仅记时长）'), 3400);
    if (parseHash().path === '/growth') rerenderKeepScroll();
    else renderPomClockInPlace();
  }

  function renderPomClockInPlace() {
    const clockEl = $('[data-pomo-clock]');
    const p = growth.pomodoro;
    if (!clockEl || !p) return;
    clockEl.textContent = formatMsClock(pomRemainMs());
    const bar = $('[data-pomo-bar]');
    if (bar) bar.style.width = Math.min(100, Math.round((1 - pomRemainMs() / Math.max(1, p.minutes * 60000)) * 100)) + '%';
    const runBtn = $('[data-pomo-toggle]');
    if (runBtn) runBtn.textContent = p.running ? '暂停' : (p.remainMs < p.minutes * 60000 ? '继续' : '开始专注');
    const leftMark = $('[data-pomo-lefttab]');
    if (leftMark) leftMark.hidden = !p.leftTab;
    $$('[data-pomo-mode]').forEach((b) => b.classList.toggle('active', Number(b.getAttribute('data-pomo-mode')) === p.minutes));
  }

  /* ---------------- 首页「今日闯关」指挥台 ---------------- */
  function flameTitle(streak) {
    if (streak >= 50) return '烈焰不灭';
    if (streak >= 21) return '旺火正燃';
    if (streak >= 7) return '小焰苗长大中';
    if (streak >= 3) return '小火苗';
    return '星火初燃';
  }

  function biasReminderHtml() {
    const map = new Map();
    ENTRIES.forEach((e) => {
      const s = subjectOf(e);
      if (!map.has(s)) map.set(s, { subject: s, last: '' });
      const r = state.reviews[e.id];
      const dt = r ? String(r.doneOn || r.last || '') : '';
      if (dt > map.get(s).last) map.get(s).last = dt;
    });
    if (map.size < 2) return '';
    const arr = Array.from(map.values()).map((x) => ({
      subject: x.subject,
      last: x.last,
      days: x.last ? diffDays(x.last, todayStr()) : null
    }));
    arr.sort((a, b) => {
      if (!a.last && !b.last) return 0;
      if (!a.last) return -1;
      if (!b.last) return 1;
      return a.last.localeCompare(b.last);
    });
    const two = arr.slice(0, 2);
    if (!two.length) return '';
    const text = two.map((it) => it.days == null
      ? '还没复习过《' + subjectMeta(it.subject, '').title + '》'
      : '你已经 ' + it.days + ' 天没碰《' + subjectMeta(it.subject, '').title + '》了').join('；');
    const btns = two.map((it) => '<a class="q-bias-btn" href="' + hashWith('/quest', { mode: 'random', subject: it.subject, count: 3, seed: 'b' + it.days }) + '">抽 3 张看看</a>').join('');
    return '<div class="q-bias-bar"><span>📌 ' + esc(text) + '</span><span class="q-bias-btns">' + btns + '</span></div>';
  }

  function makeupPromptHtml() {
    const pm = growth.pendingMakeup;
    if (!pm) return '';
    return '<div class="makeup-banner card" data-makeup-banner>' +
      '<div class="makeup-banner-main"><b>🔥 昨天的火苗差点灭了！</b><span>手上有 ' + growth.makeupCards + ' 张补签卡。要用 1 张补上昨天（连续火苗不断、不扣 50 星币），还是让它重新计算？</span></div>' +
      '<div class="row-actions">' +
        '<button type="button" class="btn btn-gold btn-sm" data-makeup-use="1">用 1 张补签卡补上</button>' +
        '<button type="button" class="btn btn-paper btn-sm" data-makeup-skip="1">不补签，重新累计</button>' +
      '</div></div>';
  }

  function questHomeHtml() {
    const st = todayQuestStats();
    const d = st.d;
    const coinPct = Math.min(100, (growth.coins % 200) / 2);
    const debtBarPct = st.debtTotal ? Math.round(st.debtDoneN / st.debtTotal * 100) : 100;
    const weakPct = st.weakTotal ? Math.round(st.weakDoneN / st.weakTotal * 100) : 100;
    const freshPct = st.freshOk ? 100 : (st.freshTotal ? Math.round(Math.min(st.freshDoneN / st.freshTotal, (st.focusMin || 0) / 25) * 100) : 100);
    const taskRow = (key, title, detail, doneN, totalN, doneFlag, pct) =>
      '<div class="q-task' + (doneFlag ? ' is-done' : '') + '" data-q-task="' + key + '">' +
        '<span class="q-check">' + (doneFlag ? '✓' : '○') + '</span>' +
        '<div class="q-task-main"><div class="q-task-line"><b>' + esc(title) + '</b><span data-q-count="' + key + '">' + doneN + ' / ' + totalN + '</span></div>' +
        '<div class="q-bar"><i data-q-bar="' + key + '" style="width:' + pct + '%"></i></div>' +
        '<small data-q-detail="' + key + '">' + esc(detail) + '</small></div></div>';

    return '<section class="quest-home card" data-quest-home>' +
      '<div class="q-home-tape" aria-hidden="true"></div>' +
      '<div class="q-home-grid">' +
        '<div class="q-stats-col">' +
          '<div class="q-stat-row"><span class="q-flame-ico">🔥</span><div><div class="q-big-num"><span data-qstat="streak">' + growth.streak + '</span><small> 天连续火苗</small></div><span class="q-streak-title" data-qstat="streakTitle">' + esc(flameTitle(growth.streak)) + '</span></div></div>' +
          '<div class="q-coin-pill">🪙 星币 <b data-qstat="coins">' + growth.coins + '</b><span class="q-coin-tip"> · 补签卡 <em data-qstat="makeup">' + growth.makeupCards + '</em> 张</span></div>' +
          '<div class="q-deposit-slot" data-q-deposit-slot>' + depositProgressHtml(true) + '</div>' +
        '</div>' +
        '<div class="q-tasks-col">' +
          '<div class="q-tasks-head"><h2>今日闯关</h2><span data-qstat="headline">' + (d.checkinAwarded ? '今日已打卡 ✓ 继续保持' : '约 15～20 分钟，三件事清完今天打卡') + '</span></div>' +
          taskRow('debt', '第一关 · 清旧账', st.dueTodayAll > debtQuotaText(st) ? ('今天共到期 ' + st.dueTodayAll + ' 张，先拿下最紧要的 ' + st.debtTotal + ' 张') : '今日到期复习卡，按遗忘曲线清账', st.debtDoneN, st.debtTotal, st.debtOk, debtBarPct) +
          taskRow('weak', '第二关 · 攻薄弱', '专挑薄弱点与未掌握、复习中的卡', st.weakDoneN, st.weakTotal, st.weakOk, weakPct) +
          taskRow('fresh', '第三关 · 新收获', '新入库首次回看（完成 1 个 25 分钟番茄钟也算）', st.freshDoneN, st.freshTotal, st.freshOk, freshPct) +
        '</div>' +
        '<div class="q-actions-col">' +
          '<a class="btn btn-gold q-cta-main" href="' + hashWith('/quest', { mode: 'daily' }) + '" data-q-link="start">开始今日闯关 →</a>' +
          '<a class="btn btn-paper q-cta-sub" href="' + hashWith('/quest', { mode: 'saver' }) + '">太累？5 分钟保底打卡</a>' +
          '<a class="btn btn-berry q-cta-sub" href="' + hashWith('/quest', { mode: 'random', count: 5, seed: 'r' + todayStr() }) + '">随机抽 5 题考考我</a>' +
          '<a class="q-growth-link" href="#/growth">去闯关激励页看心愿与账本 →</a>' +
        '</div>' +
      '</div>' +
      biasReminderHtml() +
      '</section>';
  }

  function debtQuotaText(st) { return st.debtTotal; }

  function syncQuestHomeDom() {
    const root = $('[data-quest-home]');
    if (!root) return;
    const st = todayQuestStats();
    const setText = (sel, txt) => { const el = $(sel, root); if (el && el.textContent !== String(txt)) el.textContent = String(txt); };
    setText('[data-qstat="streak"]', growth.streak);
    setText('[data-qstat="streakTitle"]', flameTitle(growth.streak));
    setText('[data-qstat="coins"]', growth.coins);
    setText('[data-qstat="makeup"]', growth.makeupCards);
    setText('[data-qstat="headline"]', st.d.checkinAwarded ? '今日已打卡 ✓ 继续保持' : '约 15～20 分钟，三件事清完今天打卡');
    setText('[data-q-count="debt"]', st.debtDoneN + ' / ' + st.debtTotal);
    setText('[data-q-count="weak"]', st.weakDoneN + ' / ' + st.weakTotal);
    setText('[data-q-count="fresh"]', st.freshDoneN + ' / ' + st.freshTotal);
    const bars = [['debt', st.debtTotal ? st.debtDoneN / st.debtTotal * 100 : 100], ['weak', st.weakTotal ? st.weakDoneN / st.weakTotal * 100 : 100], ['fresh', st.freshOk ? 100 : (st.freshTotal ? Math.min(100, Math.max(st.freshDoneN / st.freshTotal, (st.focusMin || 0) / 25) * 100) : 100)]];
    bars.forEach(([k, p]) => { const b = $('[data-q-bar="' + k + '"]', root); if (b) b.style.width = Math.round(p) + '%'; });
    const flags = [['debt', st.debtOk], ['weak', st.weakOk], ['fresh', st.freshOk]];
    flags.forEach(([k, ok]) => {
      const box = $('[data-q-task="' + k + '"]', root);
      if (!box) return;
      box.classList.toggle('is-done', ok);
      const ck = $('.q-check', box);
      if (ck) ck.textContent = ok ? '✓' : '○';
    });
    const depSlot = $('[data-q-deposit-slot]', root);
    if (depSlot) depSlot.innerHTML = depositProgressHtml(true);
    const freshDetail = $('[data-q-detail="fresh"]', root);
    if (freshDetail) freshDetail.textContent = st.freshOk && st.focusMin >= 25 ? '今日专注已满 25 分钟，新收获关达成 ✓' : '新入库首次回看（完成 1 个 25 分钟番茄钟也算）';
    const debtDetail = $('[data-q-detail="debt"]', root);
    if (debtDetail) debtDetail.textContent = st.dueTodayAll > st.debtTotal ? ('今天共到期 ' + st.dueTodayAll + ' 张，先拿下最紧要的 ' + st.debtTotal + ' 张') : '今日到期复习卡，按遗忘曲线清账';
    syncGrowthChromeCounters();
  }

  function syncGrowthChromeCounters() {
    $$('[data-growth-coin-chip]').forEach((el) => { el.textContent = '🪙 ' + growth.coins; });
  }

  /* ---------------- 闯关会话构建与视图 ---------------- */
  let questSession = null;

  function buildSaverQueue() {
    const today = todayStr();
    const duePending = sortTodayRows(ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) })).filter((r) => r.info.next <= today && !r.info.doneToday)).map((r) => r.e.id);
    const weakIds = weakPoolEntries().map((e) => e.id);
    const picked = [];
    duePending.slice(0, 2).forEach((id) => { if (!picked.includes(id)) picked.push(id); });
    weakIds.forEach((id) => { if (picked.length < 3 && !picked.includes(id)) picked.push(id); });
    ENTRIES.forEach((e) => { if (picked.length < 3 && !picked.includes(e.id)) picked.push(e.id); });
    return picked.slice(0, 3);
  }

  function ensureQuestSession(params) {
    const mode = params.get('mode') || 'daily';
    const subject = params.get('subject') || '';
    const weak = params.get('weak') || '';
    const count = Math.max(1, Math.min(30, Number(params.get('count')) || 5));
    const seed = params.get('seed') || '';
    const key = [mode, subject, weak, count, seed, todayStr()].join('|');
    if (questSession && questSession.key === key && !questSession.forceNew) return questSession;

    let queue = [];
    let label = '今日闯关';
    let extra = {};
    if (mode === 'saver') {
      queue = buildSaverQueue();
      label = '5 分钟保底打卡';
      extra.saverTargetIds = queue.slice();
    } else if (mode === 'random') {
      let pool = ENTRIES.slice();
      if (subject) pool = pool.filter((e) => subjectOf(e) === subject);
      if (weak) pool = pool.filter((e) => (e.weaknesses || []).includes(weak));
      const qPool = pool.filter((e) => e.type === '题目');
      const usePool = qPool.length >= count ? qPool : pool;
      queue = shuffleArr(usePool.map((e) => e.id)).slice(0, count);
      label = subject ? (subjectMeta(subject, '').title + ' · 抽考') : (weak ? '薄弱点抽考' : '随机抽题小测');
      extra.quizTotal = queue.length;
    } else if (mode === 'due') {
      queue = sortTodayRows(ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) })).filter((r) => r.info.next <= todayStr() && !r.info.doneToday)).map((r) => r.e.id);
      label = '清旧账 · 到期复习';
    } else {
      const plan = ensureDailyPlan();
      const seen = new Set();
      const rawList = plan.debtIds.map((id) => ({ id: id, stage: '清旧账' }))
        .concat(plan.weakIds.map((id) => ({ id: id, stage: '攻薄弱' })))
        .concat(plan.freshIds.map((id) => ({ id: id, stage: '新收获' })));
      rawList.forEach((it) => {
        if (!seen.has(it.id) && !isCardDoneToday(it.id)) {
          seen.add(it.id);
          queue.push(it.id);
          if (!extra.stageMap) extra.stageMap = {};
          extra.stageMap[it.id] = it.stage;
        }
      });
      label = '今日闯关';
      extra.allPlanIds = Array.from(new Set(plan.debtIds.concat(plan.weakIds, plan.freshIds)));
    }
    questSession = Object.assign({
      key: key, mode: mode, label: label, queue: queue, initialLen: queue.length,
      doneIds: [], gaveUpIds: [], retries: {}, firstTryTotal: 0, firstTryRight: 0, seenFirstTry: {},
      coinsStart: growth.coins, sessionEarned: 0, flipped: false, finished: queue.length === 0,
      notice: '', lastEarnDelta: 0, finishedRecorded: false
    }, extra);
    return questSession;
  }

  function extractQuestionStem(body, summary) {
    const src = String(body || '');
    const m = src.match(/(^|\n)##\s*题干\s*\n([\s\S]*?)(?=\n##\s|\s*$)/);
    if (m && m[2].trim()) return m[2].trim();
    return '';
  }

  function questStageLabel(q, id) {
    if (q.mode === 'saver') return '5 分钟保底';
    if (q.mode === 'random') return '随机自测';
    return (q.stageMap && q.stageMap[id]) || q.label || '今日闯关';
  }

  function viewQuest(params) {
    const q = ensureQuestSession(params);
    return '<div class="page-head quest-page-head"><div><h1>' + esc(q.label) + '</h1>' +
      '<p class="page-sub">先合上书本回忆，再翻面看解析，最后诚实自评。快捷键：空格翻面，1 / 2 / 3 自评。</p></div>' +
      '<div class="q-top-wallet"><span class="q-wallet-chip" data-growth-coin-chip>🪙 ' + growth.coins + '</span>' +
      '<span class="q-wallet-chip streak">🔥 ' + growth.streak + ' 天</span></div></div>' +
      '<div id="quest-stage" class="quest-stage">' + questStageInnerHtml(q) + '</div>';
  }

  function questProgressBar(q, labelText) {
    const finishedCount = q.mode === 'daily'
      ? Math.max(0, (q.initialLen || 0) - q.queue.length)
      : (q.doneIds.length + q.gaveUpIds.length);
    const denom = Math.max(1, q.initialLen || q.quizTotal || 1);
    const pct = q.finished ? 100 : Math.min(99, Math.round(finishedCount / denom * 100));
    return '<div class="quest-progress-wrap"><div class="quest-progress-meta"><b>' + esc(labelText) + '</b><span>' + pct + '%</span></div>' +
      '<div class="quest-progress-track"><i style="width:' + pct + '%"></i></div></div>';
  }

  function questSettlementHtml(q) {
    const today = todayStr();
    const todayDoneAll = ENTRIES.filter((e) => state.reviews[e.id] && state.reviews[e.id].doneOn === today).length;
    const rate = q.firstTryTotal ? Math.round(q.firstTryRight / q.firstTryTotal * 100) : 0;
    const earned = Math.max(0, (q.sessionEarned != null) ? q.sessionEarned : (growth.coins - q.coinsStart));
    const dep = growth.deposit;
    const depLine = dep && dep.active
      ? '本周押金 ¥' + dep.amount + ' 还差 ' + Math.max(0, dep.targetDays - weekCheckinDays(dep.weekStart)) + ' 天打卡达标'
      : '今天未开启押金契约，学习轻松无负债';
    const quotes = [
      '你不需要一次学完所有，只需要今天比昨天多记牢一点点。',
      '把不会的诚实标出来，比假装会了更接近上岸。',
      '手帐上每一道划线，都是以后考场上的底气。',
      '火苗不怕小，怕的是灭。明天也来添一根柴吧。'
    ];
    const quote = quotes[(todayDoneAll + growth.streak) % quotes.length];
    return '<article class="quest-settle card">' +
      '<span class="q-home-tape" aria-hidden="true"></span>' +
      '<div class="settle-stamp">' + (growth.daily[today] && (growth.daily[today].checkinAwarded || growth.daily[today].makeupUsed) ? '今日已打卡' : '本组完成') + '</div>' +
      '<h2>今日手帐结算单</h2>' +
      '<p class="settle-quote">「' + quote + '」</p>' +
      '<div class="settle-grid">' +
        '<div><small>今日累计复习/自评</small><b>' + todayDoneAll + '</b><span>张学习卡片</span></div>' +
        '<div><small>本组首次答对率</small><b>' + rate + '%</b><span>' + q.firstTryRight + ' / ' + q.firstTryTotal + ' 张一次很顺</span></div>' +
        '<div><small>当前连续火苗</small><b>' + growth.streak + '</b><span>天 · ' + esc(flameTitle(growth.streak)) + '</span></div>' +
        '<div><small>本组共赚星币</small><b>+' + earned + '</b><span>当前余额 ' + growth.coins + '</span></div>' +
      '</div>' +
      (q.gaveUpIds.length ? '<p class="settle-note">有 ' + q.gaveUpIds.length + ' 张卡今天已尽力、标为「复习中」并排明天优先回看，明天先拿它们开刀。</p>' : '') +
      '<p class="settle-note">' + esc(depLine) + '</p>' +
      '<div class="row-actions settle-actions">' +
        '<a class="btn btn-gold" href="#/growth">去心愿商店看看</a>' +
        '<button type="button" class="btn btn-primary" data-quest-stamp-home="1">领取今日印章回首页</button>' +
        '<button type="button" class="btn btn-paper" data-quest-restart="1">再来一组</button>' +
      '</div></article>';
  }

  function questStageInnerHtml(q) {
    if (q.finished || !q.queue.length) {
      if (q.mode === 'daily' && q.initialLen === 0) {
        return '<div class="quest-empty card"><h2>🎉 今日三件事里的卡片都已经复习过啦！</h2><p class="page-sub">可以去做心愿商店看看战利品，或者再来一组随机抽考巩固一下。</p>' +
          '<div class="row-actions"><button type="button" class="btn btn-gold" data-quest-restart="1">重新载入今日队列</button>' +
          '<a class="btn btn-berry" href="' + hashWith('/quest', { mode: 'random', count: 5, seed: 'again' + Date.now() }) + '">随机抽 5 题再练</a>' +
          '<a class="btn btn-paper" href="#/">回首页</a></div></div>';
      }
      return questSettlementHtml(q);
    }
    const id = q.queue[0];
    const e = ENTRIES.find((x) => x.id === id);
    if (!e) { q.queue.shift(); if (!q.queue.length) q.finished = true; return questStageInnerHtml(q); }
    const idx = q.doneIds.length + q.gaveUpIds.length + 1;
    const total = Math.max(idx, q.initialLen || q.queue.length);
    const label = questProgressLabel(q, idx, total);
    const meta = subjectMeta(subjectOf(e), e.domain);
    const bodyHtml = applyLocalPersonal(e.body);
    const isQ = e.type === '题目';
    const stem = isQ ? extractQuestionStem(bodyHtml, e.summary) : '';
    let promptHtml;
    if (!q.flipped) {
      if (isQ && stem) {
        promptHtml = '<div class="prose quest-stem">' + renderMarkdown(stem) + '</div>' +
          '<div class="quest-mask"><b>🙈 解析与举一反三已遮住</b><span>先在心里（或草稿纸上）把解题步骤完整走一遍，卡在哪一步记下来，再翻面核对。</span></div>';
      } else {
        promptHtml = '<div class="quest-recall-prompt">' +
          '<div class="recall-icon">📖</div><h3>先合上书本，自己说一遍</h3>' +
          '<p>围绕「<b>' + esc(e.title) + '</b>」：核心结论 / 公式是什么？适用条件是什么？最容易混淆的点在哪？</p>' +
          '<p class="recall-sub">尽量出声说出来或写两行关键词，再点开正文对照——主动回忆 1 分钟胜过扫读 10 分钟。</p></div>';
      }
    } else {
      promptHtml = '<div class="prose quest-full-body">' + renderMarkdown(bodyHtml) + '</div>';
    }
    const imgs = (e.images || []).filter((img) => !String(e.body || '').includes(img)).map((img) => '<figure class="entry-figure"><img class="entry-img" src="' + esc(img) + '" alt="' + esc(e.title) + ' 配图" data-zoom loading="lazy" /></figure>').join('');

    return questProgressBar(q, label) +
      (q.notice ? '<div class="quest-inline-notice">' + esc(q.notice) + '</div>' : '') +
      '<article class="quest-card card' + (q.flipped ? ' is-flipped' : '') + '" data-quest-card="' + esc(e.id) + '">' +
        '<div class="quest-card-meta"><span class="badge t-' + typeClass(e.type) + '">' + esc(e.type) + '</span>' +
        '<span class="crumb">' + esc(meta.title) + '</span>' +
        (e.chapter ? '<span class="crumb">📖 ' + esc(e.chapter) + '</span>' : '') +
        '<a class="quest-open-detail" href="#/entry/' + encodeURIComponent(e.id) + '">单独打开卡片 ↗</a></div>' +
        '<h2 class="quest-title">' + esc(e.title) + '</h2>' +
        (!q.flipped && isQ && stem ? imgs : '') +
        promptHtml +
        (q.flipped ? imgs : '') +
        '<div class="quest-ctrl-area">' +
          (!q.flipped
            ? '<button type="button" class="btn btn-gold quest-flip-btn" data-quest-flip="1">看答案 / 翻面（空格键）</button>'
            : '<div class="quest-grade-box"><p class="grade-hint">刚才那次回忆，诚实打个分（1 / 2 / 3 键也能选）：</p>' +
              '<div class="quest-grade-btns">' +
                '<button type="button" class="grade-btn grade-good" data-quest-grade="good"><b>① 很顺，记住了</b><small>正常推进复习 · +10 星币</small></button>' +
                '<button type="button" class="grade-btn grade-mid" data-quest-grade="mid"><b>② 有点模糊</b><small>间隔缩短/保持 · +5 星币</small></button>' +
                '<button type="button" class="grade-btn grade-bad" data-quest-grade="bad"><b>③ 还是不会</b><small>排到本轮末尾再练 · +2 星币</small></button>' +
              '</div></div>') +
        '</div>' +
      '</article>';
  }

  function questProgressLabel(q, idx, total) {
    const stage = q.queue.length ? questStageLabel(q, q.queue[0]) : q.label;
    return '第 ' + Math.min(idx, total) + ' / ' + total + ' 张 · ' + stage;
  }

  function renderQuestStage(animateDir) {
    const stage = $('#quest-stage');
    if (!stage || !questSession) return;
    const q = questSession;
    stage.innerHTML = questStageInnerHtml(q);
    typeset(stage);
    const cardEl = $('.quest-card', stage);
    if (cardEl && !reduceMotion()) {
      const dx = animateDir === 'left' ? -22 : 22;
      cardEl.animate([{ opacity: 0.2, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 260, easing: 'cubic-bezier(.22,1,.36,1)' });
    }
    syncGrowthChromeCounters();
  }

  function flipQuestCard() {
    if (!questSession || questSession.finished || questSession.flipped) return;
    questSession.flipped = true;
    questSession.notice = '';
    renderQuestStage();
  }

  function gradeQuestCard(grade) {
    const q = questSession;
    if (!q || q.finished || !q.flipped || !q.queue.length) return;
    const id = q.queue[0];
    const entry = ENTRIES.find((e) => e.id === id);
    if (!entry) { q.queue.shift(); renderQuestStage(); return; }
    const coinsBefore = growth.coins;
    const doneBefore = isCardDoneToday(id);
    let res = null;
    q.notice = '';

    if (grade === 'good') {
      if (!doneBefore) res = applyReviewProgress(id, 'good');
      awardCardPoints(id, 10, '自评「很顺，记住了」：' + entry.title);
      q.queue.shift();
      q.doneIds.push(id);
      if (!q.seenFirstTry[id]) { q.seenFirstTry[id] = true; q.firstTryTotal++; q.firstTryRight++; }
      q.notice = (res ? ('已记下，下次 ' + res.next + ' 回看') : '今天已复习过，保持记忆') + ' · 奖励已计入';
    } else if (grade === 'mid') {
      if (!doneBefore) res = applyReviewProgress(id, 'mid');
      awardCardPoints(id, 5, '自评「有点模糊」：' + entry.title);
      q.queue.shift();
      q.doneIds.push(id);
      if (!q.seenFirstTry[id]) { q.seenFirstTry[id] = true; q.firstTryTotal++; }
      q.notice = (res ? ('间隔缩短，下次 ' + res.next + ' 再看') : '今天已复习过') + ' · 鼓励星币已计入';
    } else {
      state.status[id] = '复习中';
      saveState();
      growth.weakWatch[id] = todayStr();
      awardCardPoints(id, 2, '自评「还是不会」（诚实鼓励）：' + entry.title);
      if (!q.seenFirstTry[id]) { q.seenFirstTry[id] = true; q.firstTryTotal++; }
      q.retries[id] = (q.retries[id] || 0) + 1;
      if (q.retries[id] <= 2) {
        q.queue.push(q.queue.shift());
        q.notice = '诚实标记不会！已排到本轮末尾（第 ' + q.retries[id] + ' 次重练），过几张再见面';
      } else {
        if (!doneBefore) applyReviewProgress(id, 'giveup');
        q.queue.shift();
        q.gaveUpIds.push(id);
        q.notice = '这张卡今天已尽力：已标为「复习中」并排明天优先回看，不死磕';
      }
    }

    checkGoalAwards();
    if (q.mode === 'saver' && Array.isArray(q.saverTargetIds) && q.saverTargetIds.length > 0 && q.saverTargetIds.every(isCardDoneToday)) {
      completeDailyCheckin('5 分钟保底');
    }
    checkBadges();
    saveGrowth();
    saveState();

    q.lastEarnDelta = Math.max(0, growth.coins - coinsBefore);
    q.sessionEarned = (q.sessionEarned || 0) + q.lastEarnDelta;
    q.flipped = false;

    // 今日三件事模式下，若三张计划卡今天已全部完成则直接收尾结算
    if (q.mode === 'daily') {
      const st = todayQuestStats();
      if (st.allDone || !q.queue.length) {
        // 若还有因「不会」排到末尾的卡未做，且三件事已经全达成，直接展示结算单更清爽
        q.finished = true;
      }
    } else if (!q.queue.length) {
      q.finished = true;
    }

    renderQuestStage(grade === 'bad' ? 'left' : 'right');
    if (q.lastEarnDelta > 0) spawnFloatingStars('+' + q.lastEarnDelta + ' 星币');
    if (window.__kbLastQuestLog !== undefined || true) {
      window.__kbLastQuestLog = { cardId: id, grade: grade, delta: q.lastEarnDelta, at: Date.now() };
    }
  }

  function spawnFloatingStars(text) {
    if (reduceMotion()) return;
    const el = document.createElement('div');
    el.className = 'float-star-coin';
    el.textContent = '✨ ' + text;
    document.body.appendChild(el);
    const anim = el.animate([{ opacity: 0, transform: 'translate(-50%, 10px) scale(.9)' }, { opacity: 1, transform: 'translate(-50%, -8px) scale(1.06)' }, { opacity: 0, transform: 'translate(-50%, -56px) scale(1)' }], { duration: 1150, easing: 'ease-out' });
    anim.onfinish = () => { if (el.parentNode) el.remove(); };
    setTimeout(() => { if (el.parentNode) el.remove(); }, 1300);
  }

  /* ---------------- 复习页顶部押金横幅与分组手风琴 ---------------- */
  function depositReviewBanner() {
    const dep = growth.deposit;
    if (!dep || !dep.active) return '';
    return '<div class="review-deposit-wrap">' + depositProgressHtml(false) + '</div>';
  }

  /* ---------------- 闯关激励页 #/growth 五个分区 ---------------- */
  function foldSectionHtml(key, title, sub, innerHtml, defaultOpen) {
    const isOpen = Object.prototype.hasOwnProperty.call(ui.growthFold, key) ? !!ui.growthFold[key] : defaultOpen !== false;
    ui.growthFold[key] = isOpen;
    return '<section class="growth-sec card' + (isOpen ? ' is-open' : '') + '" data-gfold="' + esc(key) + '">' +
      '<button type="button" class="growth-sec-head" data-toggle-gfold="' + esc(key) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' +
        '<span class="growth-sec-title"><b>' + esc(title) + '</b><small>' + esc(sub || '') + '</small></span>' +
        '<span class="collapse-pill' + (isOpen ? ' is-open' : '') + '">' + (isOpen ? '收起 −' : '展开 +') + '</span>' +
      '</button>' +
      '<div class="fold-wrap' + (isOpen ? ' is-open' : '') + '"><div class="fold-inner"' + (isOpen ? '' : ' inert') + '><div class="fold-pad growth-sec-pad">' + innerHtml + '</div></div></div>' +
    '</section>';
  }

  function heatmapHtml() {
    const today = todayStr();
    const thisMon = mondayOf(today);
    const startMon = addDays(thisMon, -19 * 7); // 近 20 周（含本周）
    let cells = '';
    for (let w = 0; w < 20; w++) {
      for (let r = 0; r < 7; r++) {
        const ds = addDays(startMon, w * 7 + r);
        const future = ds > today;
        const reviewsN = ENTRIES.filter((e) => state.reviews[e.id] && state.reviews[e.id].doneOn === ds).length;
        const d = growth.daily[ds] || {};
        const focusMin = Number(d.focusMin) || 0;
        const earned = Number(d.earned) || 0;
        const score = reviewsN + Math.floor(focusMin / 20);
        const lv = future ? -1 : (score === 0 ? 0 : (score <= 2 ? 1 : (score <= 5 ? 2 : (score <= 9 ? 3 : 4))));
        const info = ds + '：复习/自评 ' + reviewsN + ' 张 · 专注 ' + focusMin + ' 分钟 · 赚 ' + earned + ' 星币';
        cells += '<span class="hm-cell hm-lv' + lv + '" data-hm-cell="' + ds + '" data-hm-info="' + esc(info) + '" title="' + esc(info) + '"' + (future ? ' style="visibility:hidden"' : '') + '></span>';
      }
    }
    const focusH = ((growth.totalFocusMin || 0) / 60).toFixed(1);
    return '<div class="heat-legend"><span>少</span><i class="hm-cell hm-lv0"></i><i class="hm-cell hm-lv1"></i><i class="hm-cell hm-lv2"></i><i class="hm-cell hm-lv3"></i><i class="hm-cell hm-lv4"></i><span>多（点任意格子看明细）</span></div>' +
      '<div class="heatmap-scroll"><div class="heatmap-grid">' + cells + '</div></div>' +
      '<div class="heat-detail" data-hm-detail>点上方任意纸片格子，查看那天的复习张数、专注时长和星币收入。</div>' +
      '<div class="stat4-grid">' +
        '<div class="stat4 pal-2"><small>累计复习次数</small><b data-g-stat="totalReviews">' + (growth.totalReviews || 0) + '</b><span>次自评/复习</span></div>' +
        '<div class="stat4 pal-3"><small>累计专注时长</small><b>' + focusH + '</b><span>小时</span></div>' +
        '<div class="stat4 pal-5"><small>已赚总星币</small><b>' + (growth.totalEarned || 0) + '</b><span>当前余额 ' + growth.coins + '</span></div>' +
        '<div class="stat4 pal-6"><small>最长连续打卡</small><b>' + (growth.maxStreak || 0) + '</b><span>天（当前 ' + growth.streak + ' 天）</span></div>' +
      '</div>';
  }

  function pomodoroHtml() {
    if (!growth.pomodoro) setPomMode(25);
    const p = growth.pomodoro;
    return '<div class="pom-wrap">' +
      '<div class="pom-card">' +
        '<div class="pom-modes">' + [15, 25, 45].map((m) => '<button type="button" class="chip-btn' + (p.minutes === m ? ' active' : '') + '" data-pomo-mode="' + m + '">' + m + ' 分钟</button>').join('') + '</div>' +
        '<div class="pom-clock-box' + (p.running ? ' is-running' : '') + '" data-pomo-box><div class="pom-clock" data-pomo-clock>' + formatMsClock(pomRemainMs()) + '</div></div>' +
        '<div class="q-bar pom-bar"><i data-pomo-bar style="width:' + Math.min(100, Math.round((1 - pomRemainMs() / (p.minutes * 60000)) * 100)) + '%"></i></div>' +
        '<p class="pom-left-tab" data-pomo-lefttab' + (p.leftTab ? '' : ' hidden') + '>⚠️ 本次计时中途切出过标签页，结束入账时会问你一句算不算专注。</p>' +
        '<div class="pom-label-row"><input type="text" data-pomo-label placeholder="这 25 分钟我要学什么？（可选，如：微机第 4 章）" value="' + esc(p.label || '') + '" maxlength="60" /></div>' +
        '<div class="row-actions pom-btns">' +
          '<button type="button" class="btn btn-gold" data-pomo-toggle="1">' + (p.running ? '暂停' : (p.remainMs < p.minutes * 60000 ? '继续' : '开始专注')) + '</button>' +
          '<button type="button" class="btn btn-primary" data-pomo-finish="1">结束并记账</button>' +
          '<button type="button" class="btn btn-paper" data-pomo-reset="1">重置</button>' +
        '</div>' +
      '</div>' +
      '<div class="pom-tip"><b>专注也能赚星币，还能替代「新收获」任务</b><p>完成 1 个 25 分钟专注番茄钟：今日「新收获」自动达成；满时长入账按每分钟 1 星币奖励（15 分钟 +15、25 分钟 +25、45 分钟 +45，每天最多计 8 个番茄的星币，防止挂机刷分）。不锁屏、不强监控，纯靠自律记录。</p>' +
      '<p class="muted-small">今天已专注：<b>' + ((growth.daily[todayStr()] && growth.daily[todayStr()].focusMin) || 0) + '</b> 分钟 · 今日已计星币番茄：<b>' + ((growth.daily[todayStr()] && growth.daily[todayStr()].pomRewardCount) || 0) + ' / 8</b></p></div>' +
    '</div>';
  }

  function wishShopHtml() {
    const wishesHtml = growth.wishes.map((w, i) => {
      const can = growth.coins >= w.price;
      return '<article class="wish-card pal-' + ((i % 6) + 1) + '">' +
        '<div class="wish-top"><span class="wish-tag">心愿奖励</span><span class="wish-price">🪙 ' + w.price + '</span></div>' +
        '<h3>' + esc(w.title) + '</h3>' +
        '<div class="wish-actions">' +
          '<button type="button" class="btn btn-gold btn-sm" data-buy-wish="' + esc(w.id) + '"' + (can ? '' : ' disabled') + '>' + (can ? '兑换心愿' : '星币不足') + '</button>' +
          '<button type="button" class="btn btn-paper btn-sm" data-edit-wish="' + esc(w.id) + '">编辑</button>' +
          '<button type="button" class="wish-del" data-del-wish="' + esc(w.id) + '" aria-label="删除心愿">×</button>' +
        '</div></article>';
    }).join('');

    const lootHtml = growth.loot.length
      ? growth.loot.map((l) => '<article class="loot-ticket' + (l.redeemed ? ' is-redeemed' : '') + '" data-loot-id="' + esc(l.id) + '">' +
          '<span class="loot-stamp">' + (l.redeemed ? '已兑现 ✓' : '待兑现') + '</span>' +
          '<h4>' + esc(l.title) + '</h4>' +
          '<p>兑换于 ' + esc(l.date) + ' · 花费 🪙 ' + l.price + '</p>' +
          (l.redeemed ? '<span class="loot-done-note">已于 ' + esc(l.redeemedDate || '') + ' 兑现 · 纪念保留</span>' : '<button type="button" class="btn btn-primary btn-sm" data-redeem-loot="' + esc(l.id) + '">盖章：已兑现</button>') +
        '</article>').join('')
      : '<div class="empty-inline">还没有战利品。攒够星币去上面兑换第一个心愿，会生成一张手帐兑换券放在这里。</div>';

    return '<div class="wish-wallet-row">当前可用星币：<b data-growth-coin-chip>🪙 ' + growth.coins + '</b><span>兑换后星币真实扣减，战利品兑换券永久保留在陈列架，兑现了也不会消失。</span></div>' +
      '<div class="wish-grid">' + wishesHtml + '</div>' +
      '<details class="wish-add-box"><summary>＋ 添加我自己的心愿奖励</summary>' +
        '<form class="wish-add-form" data-form-wish-add>' +
          '<input type="text" name="title" placeholder="心愿名称，例如：吃一次烤肉" required maxlength="50" />' +
          '<input type="number" name="price" placeholder="所需星币" min="1" max="99999" value="200" required />' +
          '<button type="submit" class="btn btn-primary btn-sm">添加心愿</button>' +
        '</form></details>' +
      '<h3 class="loot-title">🏆 我的战利品陈列架（' + growth.loot.length + ' 张兑换券）</h3>' +
      '<div class="loot-shelf">' + lootHtml + '</div>';
  }

  function depositSectionHtml() {
    const dep = growth.deposit;
    const curMon = mondayOf(todayStr());
    let curHtml;
    if (!dep.active) {
      curHtml = '<div class="deposit-start-box">' +
        '<p class="page-sub">纯本地承诺账本（绝不碰微信/支付宝/银行卡）：提前押一笔钱，本周打卡不达标就按你写的方式兑现惩罚。默认不自动开启，由你决定押多少。</p>' +
        '<form class="deposit-form" data-form-deposit-start>' +
          '<label>① 本周押多少钱（元）<input type="number" name="amount" min="1" max="100000" value="' + esc(dep.amount || 50) + '" required /></label>' +
          '<label>② 本周至少打卡几天<input type="number" name="targetDays" min="1" max="7" value="' + esc(dep.targetDays || 5) + '" required /></label>' +
          '<label class="full-span">③ 没做到的话这笔钱怎么处理（写一个真心疼的兑现方式）<input type="text" name="penaltyText" placeholder="例如：直接转给妈妈，不许要回来 / 请室友喝奶茶" value="' + esc(dep.penaltyText || '') + '" required maxlength="80" /></label>' +
          '<button type="submit" class="btn btn-gold">开启本周押金契约</button>' +
        '</form></div>';
    } else {
      const done = weekCheckinDays(dep.weekStart || curMon);
      const left = Math.max(0, dep.targetDays - done);
      curHtml = depositProgressHtml(false) +
        '<p class="muted-small">统计周期：' + esc(dep.weekStart || curMon) + ' 至 ' + esc(addDays(dep.weekStart || curMon, 6)) + '（周一至周日）。达标可赎回并额外得 +100 星币和守约贴纸。</p>' +
        '<div class="row-actions">' +
          '<button type="button" class="btn btn-gold btn-sm" data-deposit-redeem-now="1">结算本周：达标赎回 +100</button>' +
          '<button type="button" class="btn btn-paper btn-sm" data-deposit-early="1">提前结算本周</button>' +
        '</div>' +
        (dep.awaitingPenalty ? '<p class="modal-warn-text">本周暂未达标，可继续打卡冲刺，或点上方进度条里的「按约认罚」记录这笔损失。</p>' : '');
    }
    const hist = growth.depositHistory.length
      ? '<div class="dep-hist-list">' + growth.depositHistory.slice(0, 20).map((h) =>
          '<div class="dep-hist-row"><b>' + esc(h.weekStart) + ' 周</b><span>押 ¥' + h.amount + ' · 目标 ' + h.targetDays + ' 天 · 实际打卡 ' + h.doneDays + ' 天</span>' +
          '<span class="dep-hist-badge ' + (h.result === 'redeemed' ? 'ok' : 'bad') + '">' + (h.result === 'redeemed' ? '守约成功（已赎回）' : '未达标（已认罚）') + '</span></div>'
        ).join('') + '</div>'
      : '<p class="muted-small">暂无历史账本。</p>';
    return curHtml +
      '<div class="penalty-total-box">累计已付出违约成本（真实记入本地账本）：<b>¥' + (growth.penaltyTotal || 0) + '</b><span>每次想偷懒时，回来看看这个数字。</span></div>' +
      '<h4>历史契约账本</h4>' + hist;
  }

  function badgesSkinsDataHtml() {
    const badgesHtml = BADGE_DEFS.map((b) => {
      const on = growth.badges.includes(b.id);
      return '<div class="badge-item' + (on ? ' is-unlocked' : '') + '"><span class="badge-ico">' + b.icon + '</span><div><b>' + esc(b.name) + '</b><small>' + esc(b.desc) + '</small></div><em>' + (on ? '已解锁' : '未解锁') + '</em></div>';
    }).join('');
    const stickersHtml = growth.stickers.length
      ? '<div class="stickers-row">' + growth.stickers.map((s) => '<span class="sticker-chip">🏅 ' + esc(s.name) + '（' + esc(s.weekStart) + '）</span>').join('') + '</div>' : '';

    const skinsHtml = SKINS.map((s) => {
      const unlocked = s.unlock();
      const using = growth.skin === s.id;
      return '<div class="skin-card skin-prev-' + s.id + (using ? ' is-using' : '') + '">' +
        '<div class="skin-swatch"><i></i><i></i><i></i></div>' +
        '<b>' + esc(s.name) + '</b><small>' + esc(s.desc) + '</small><p>' + esc(unlocked ? '已解锁' : s.ruleText) + '</p>' +
        '<div class="skin-btns">' +
          (unlocked
            ? '<button type="button" class="btn ' + (using ? 'btn-gold' : 'btn-primary') + ' btn-sm" data-skin-use="' + s.id + '">' + (using ? '正在使用 ✓' : '使用这套') + '</button>'
            : '<button type="button" class="btn btn-paper btn-sm" data-skin-preview="' + s.id + '">预览试穿</button>') +
        '</div></div>';
    }).join('');

    const p = getEffectivePersonal();
    const ov = readPersonalOverride() || {};
    const nameVal = ov.name != null && ov.name !== '' ? ov.name : p.name;
    const sidVal = ov.studentId != null && ov.studentId !== '' ? ov.studentId : p.studentId;
    const showVal = p.showPersonal;
    const hasBackup = !!localStorage.getItem(BACKUP_ARCHIVE_KEY);

    const ledgerHtml = growth.ledger.length
      ? '<div class="ledger-list">' + growth.ledger.slice(0, 50).map((l) =>
          '<div class="ledger-row"><span class="ledger-date">' + esc(l.date) + '</span><span class="ledger-reason">' + esc(l.reason) + '</span>' +
          '<b class="ledger-delta ' + (l.delta >= 0 ? 'plus' : 'minus') + '">' + (l.delta >= 0 ? '+' : '') + l.delta + '</b><span class="ledger-bal">余 ' + l.balance + '</span></div>'
        ).join('') + '</div>'
      : '<p class="muted-small">还没有星币收支流水。去复习几道题或专注一个番茄钟就会开始记账。</p>';

    return '<h4>🏅 勋章墙（' + growth.badges.length + ' / ' + BADGE_DEFS.length + '）</h4><div class="badges-grid">' + badgesHtml + '</div>' + stickersHtml +
      '<h4>🎨 手帐皮肤装扮（字体与圆润非绿按钮保持手帐风）</h4><div class="skins-grid">' + skinsHtml + '</div>' +
      '<h4>🔒 个人本地信息设置（只存本机，不上传 GitHub）</h4>' +
      '<form class="personal-form" data-form-personal>' +
        '<label>姓名<input type="text" id="lp-name" value="' + esc(nameVal || '') + '" placeholder="你的姓名（仅本机显示）" maxlength="30" /></label>' +
        '<label>学号<input type="text" id="lp-student-id" value="' + esc(sidVal || '') + '" placeholder="你的学号（可留空，待你核对后填）" maxlength="40" /></label>' +
        '<label class="personal-check"><input type="checkbox" id="lp-show"' + (showVal ? ' checked' : '') + ' /> 在学习卡片 / 实验记录里显示本地姓名学号（占位符 {{LOCAL_PERSONAL_INFO}}）</label>' +
        '<div class="personal-save-row"><button type="submit" class="btn btn-gold btn-sm" data-save-personal="1">保存到本机浏览器</button>' +
        '<span data-personal-status class="personal-status">' + (isLocalPersonalEnv() ? '当前为本机环境：本地文件配置与浏览器设置都在这台电脑上生效。' : '当前为网页环境：不会读取本机配置文件，此处保存也只留在当前浏览器。') + '</span></div>' +
      '</form>' +
      '<p class="privacy-explain">说明：这里修改的姓名学号只写入浏览器 localStorage，绝不改写磁盘上的公开文件；本机默认配置存在 tools/local-personal.json 并已被 .gitignore 忽略。卡片里含占位符的行在本地有信息时显示「实验人：…」，线上没有本地信息时整行自动删除。</p>' +
      '<h4>💾 学习存档导出 / 导入（换电脑、换浏览器或本地↔线上同步进度）</h4>' +
      '<p class="privacy-explain">本地 <code>file://</code> 打开的网页与线上 GitHub Pages 网页的浏览器存储是互相分开的。换地方学习时，在这边「导出学习存档」把 .json 文件拷过去（比如放到 D 盘备份文件夹），在那边点「导入学习存档」即可同步积分、火苗、复习进度、心愿战利品、押金账本和皮肤设置。导入前会自动备份当前存档，导错也能一键回滚。</p>' +
      '<div class="row-actions">' +
        '<button type="button" class="btn btn-primary" data-export-archive="1">导出学习存档 (.json)</button>' +
        '<button type="button" class="btn btn-gold" data-trigger-import-archive="1">导入学习存档</button>' +
        '<input type="file" id="archive-file-input" accept=".json,application/json" style="display:none" />' +
        '<button type="button" class="btn btn-paper" data-rollback-archive="1"' + (hasBackup ? '' : ' disabled') + '>回滚到导入前存档</button>' +
      '</div>' +
      '<h4>🧾 积分流水账本（最近 50 条）</h4>' + ledgerHtml;
  }

  function viewGrowth() {
    const sec1 = foldSectionHtml('score', '1. 我的成绩单与学习热力日历', '近 20 周圆角纸片热力图 · 复习、专注与星币统计', heatmapHtml(), true);
    const sec2 = foldSectionHtml('pomo', '2. 专注番茄钟', '治“坐下来学不进去” · 15 / 25 / 45 分钟可选', pomodoroHtml(), true);
    const sec3 = foldSectionHtml('wish', '3. 心愿商店与战利品陈列架', '把星币换成现实里的奖励，兑换券永久留存', wishShopHtml(), true);
    const sec4 = foldSectionHtml('deposit', '4. 每周自律押金契约', '纯本地记账本 · 事先承诺 + 损失兑现（默认不自动开启）', depositSectionHtml(), true);
    const sec5 = foldSectionHtml('badges', '5. 勋章墙、手帐皮肤与数据管理', '勋章解锁 · 皮肤换装 · 本地姓名学号 · 存档导入导出与流水', badgesSkinsDataHtml(), true);
    return '<div class="page-head"><h1>🏆 闯关激励</h1><p class="page-sub">把学习变成有目标、有奖励、有代价的闯关游戏：所有积分与账本只存在本机浏览器，不上传 GitHub。</p></div>' +
      '<div class="growth-top-strip card"><div class="gts-item">🪙 星币余额 <b>' + growth.coins + '</b></div><div class="gts-item">🔥 连续火苗 <b>' + growth.streak + '</b> 天</div>' +
      '<div class="gts-item">🎫 补签卡 <b>' + growth.makeupCards + '</b> / 5 张</div><div class="gts-item">✨ 累计赚取 <b>' + (growth.totalEarned || 0) + '</b></div>' +
      '<a class="btn btn-gold btn-sm" href="' + hashWith('/quest', { mode: 'daily' }) + '">去今日闯关 →</a></div>' +
      overdueDepositHtml() + makeupPromptHtml() +
      '<div class="section-tools growth-fold-tools"><span class="muted-small">下面 5 个分区都可以单独折叠：</span><button type="button" class="collapse-all-btn" data-all-gfold="1">' + (growthAllFoldOpen() ? '全部收起' : '全部展开') + '</button></div>' +
      sec1 + sec2 + sec3 + sec4 + sec5 +
      '<div class="ai-box card"><details><summary>奖惩数值规则透明表（点开展开看）</summary><div class="prose" style="margin-top:10px">' +
      '<ul>' +
      '<li>自评「很顺，记住了」+10 星币（正常推进 1/2/4/7/15/30 天间隔）；「有点模糊」+5 星币（间隔退一档/缩短）；「还是不会」+2 星币（排到本轮末尾最多重出 2 次，第 3 次仍不会则标「复习中」并排明天优先）。</li>' +
      '<li>列表里快速点「已复习」不翻面，只给 +4 星币（鼓励真正动脑回忆）；同一张卡当天只按首次自评档位给分、最多不超过当天最高档额度，撤销时把该卡今天发的星币退回，反复「撤销再打卡」净收益永远不超过一次应得分。</li>' +
      '<li>清完第一关「清旧账」计划份额额外 +30 清账红包；完成标准三件事或 5 分钟保底 3 张卡 → 每日打卡奖 +20 星币、连续火苗 +1。</li>' +
      '<li>断签：次日首次打开若昨天没打卡，火苗清零并扣 50 星币（星币不为负）；手上有补签卡时会先问你用不用（初始 2 张，每连续满 7 天送 1 张，最多持 5 张；用卡补签则昨天记补签达标，火苗续上）。</li>' +
      '<li>押金契约纯本地记账：达标赎回奖励 +100 星币与守约贴纸；未达标由你亲手点「按约认罚」记入累计违约成本，本站不接入任何真实支付或转账。</li>' +
      '</ul></div></details></div>';
  }

  function growthAllFoldOpen() {
    const keys = ['score', 'pomo', 'wish', 'deposit', 'badges'];
    return keys.every((k) => !!ui.growthFold[k]);
  }

  function applyGrowthFoldDom() {
    $$('[data-gfold]').forEach((sec) => {
      const k = sec.getAttribute('data-gfold');
      const open = !!ui.growthFold[k];
      sec.classList.toggle('is-open', open);
      const headBtn = $('[data-toggle-gfold]', sec);
      if (headBtn) headBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      const pill = $('.collapse-pill', sec);
      if (pill) { pill.classList.toggle('is-open', open); pill.textContent = open ? '收起 −' : '展开 +'; }
      const wrap = $('.fold-wrap', sec);
      if (wrap) wrap.classList.toggle('is-open', open);
      const inner = $('.fold-inner', sec);
      if (inner) { if (open) inner.removeAttribute('inert'); else inner.setAttribute('inert', ''); }
    });
    const allBtn = $('[data-all-gfold]');
    if (allBtn) allBtn.textContent = growthAllFoldOpen() ? '全部收起' : '全部展开';
    saveFoldSession();
  }

  /* ---------------- 学习存档导出 / 导入（含导入前自动备份与回滚） ---------------- */
  function buildArchiveObj() {
    return {
      app: 'knowledge-base-archive',
      version: 1,
      exportedAt: new Date().toISOString(),
      kb_state_v1: { status: state.status, reviews: state.reviews },
      kb_growth_v1: growth,
      kb_local_personal_v1: readPersonalOverride()
    };
  }

  function applyArchiveObj(obj) {
    const stObj = obj.kb_state_v1 || obj.state || { status: {}, reviews: {} };
    const grObj = obj.kb_growth_v1 || obj.growth || {};
    localStorage.setItem(LS_KEY, JSON.stringify({ status: stObj.status || {}, reviews: stObj.reviews || {} }));
    state = loadState();
    growth = normalizeGrowth(grObj);
    if (obj.kb_local_personal_v1 && typeof obj.kb_local_personal_v1 === 'object') {
      personalOverride = obj.kb_local_personal_v1;
      try { localStorage.setItem(PERSONAL_KEY, JSON.stringify(personalOverride)); } catch (e) { /* ignore */ }
    }
    saveState();
    saveGrowth();
    applySkin();
  }

  function exportArchiveToFile() {
    const obj = buildArchiveObj();
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = '知识库学习存档-' + todayStr() + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 1500);
    toast('📦 学习存档已导出（浏览器下载目录里查看 .json 文件）', 3200);
  }

  function handleArchiveFileSelected(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      let obj = null;
      try { obj = JSON.parse(String(reader.result || '')); } catch (e) { toast('文件不是有效的 JSON 存档，未做任何修改', 3600); return; }
      if (!obj || typeof obj !== 'object' || (!obj.kb_state_v1 && !obj.kb_growth_v1 && !obj.state && !obj.growth)) {
        toast('这不是知识库学习存档文件，未做任何修改', 3600);
        return;
      }
      ui.pendingArchiveImport = obj;
      const expDate = obj.exportedAt ? String(obj.exportedAt).slice(0, 16).replace('T', ' ') : '未知日期';
      const revCount = obj.kb_state_v1 && obj.kb_state_v1.reviews ? Object.keys(obj.kb_state_v1.reviews).length : 0;
      openModal({
        title: '📥 确认导入学习存档',
        html: '<p>备份时间：<b>' + esc(expDate) + '</b></p><p>包含复习记录约 <b>' + revCount + '</b> 条。</p>' +
          '<p class="modal-warn-text">导入会覆盖当前这个浏览器里的学习数据。放心：<b>覆盖前会自动把当前存档在浏览器里备份一份</b>，万一导错了可以点「回滚到导入前存档」恢复。</p>',
        confirmLabel: '备份并导入',
        onAction: {
          confirm: () => {
            try {
              localStorage.setItem(BACKUP_ARCHIVE_KEY, JSON.stringify(buildArchiveObj()));
            } catch (e) { /* ignore */ }
            applyArchiveObj(ui.pendingArchiveImport || {});
            ui.pendingArchiveImport = null;
            rerenderKeepScroll();
            toast('✅ 学习存档已恢复！如需还原可点「回滚到导入前存档」', 3800);
          }
        }
      });
    };
    reader.readAsText(file, 'utf-8');
  }

  /* ---------------- 杂项视图与交互 ---------------- */
  function notFound(msg) {
    return '<div class="empty"><b>页面不存在</b><br>' + esc(msg || '') + '<br><a class="back-link" href="#/">← 回首页</a></div>';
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

/* ---------------- 渲染、转场与事件 ---------------- */
  let lastPath = null;
  let lastRenderedHash = '';
  let activeVt = null;
  const scrollMemory = new Map();
  let scrollSaveTick = 0;

  function saveCurrentScroll() {
    try {
      const keyHash = lastRenderedHash || location.hash || '#/';
      if (keyHash) scrollMemory.set(keyHash, window.scrollY || 0);
      if (location.hash === keyHash && history.state && typeof history.state === 'object') {
        history.replaceState(Object.assign({}, history.state, { kbScroll: window.scrollY || 0 }), '', location.href);
      }
    } catch (e) { /* ignore */ }
  }

  function pageTitle(path) {
    if (path === '/') return '首页';
    if (path === '/entries') return '学习卡片';
    if (path.startsWith('/entry/')) return '学习卡片详情';
    if (path === '/weak') return '薄弱点';
    if (path === '/map') return '知识导图';
    if (path === '/radar') return '风向雷达';
    if (path === '/books') return '电子书库';
    if (path === '/files') return '复习讲义';
    if (path === '/resources') return '资料浏览';
    if (path === '/gallery') return '试卷图片';
    if (path === '/review') return '复习计划';
    if (path === '/quest') return '今日闯关';
    if (path === '/growth') return '闯关激励';
    if (path === '/ai') return 'AI 规则';
    return '未找到';
  }

  let uiCurrentHasPersonalPh = false;

  function renderDom(opts) {
    const o = opts || {};
    let route = parseHash();
    let path = route.path;
    const params = route.params;
    // 彻底砍掉「拓展资料总览」：/resources 无 topic 或 topic 不存在时 replaceState 替换为首页
    if (path === '/resources') {
      const topicId = params.get('topic') || '';
      if (!topicId || !findTopic(topicId)) {
        const keepIdx = (history.state && typeof history.state.kbIdx === 'number') ? history.state.kbIdx : histIdx;
        history.replaceState({ kbIdx: keepIdx, kbScroll: 0 }, '', '#/');
        route = { path: '/', params: new URLSearchParams() };
        path = '/';
      }
    }

    const prevLastPath = lastPath;
    ensureDailyRollover();

    const viewEl = $('#view');
    let html = '';
    uiCurrentHasPersonalPh = false;
    if (path === '/') html = viewHome();
    else if (path === '/entries') html = viewEntries(params);
    else if (path.startsWith('/entry/')) {
      const id = decodeURIComponent(path.slice(7));
      const entryObj = ENTRIES.find((x) => x.id === id);
      uiCurrentHasPersonalPh = !!(entryObj && String(entryObj.body || '').indexOf('{{LOCAL_PERSONAL_INFO}}') >= 0);
      html = viewEntry(id);
    }
    else if (path === '/weak') html = viewWeak(params);
    else if (path === '/map') html = viewMap(params);
    else if (path === '/radar') html = viewRadar(params);
    else if (path === '/books') html = viewBooks(params);
    else if (path === '/files') html = viewFiles(params);
    else if (path === '/resources') html = viewResources(params);
    else if (path === '/gallery') html = viewGallery(params);
    else if (path === '/review') html = viewReview();
    else if (path === '/quest') html = viewQuest(params);
    else if (path === '/growth') html = viewGrowth();
    else if (path === '/ai') html = viewAi();
    else html = notFound(path);

    let softDone = false;
    if (o.softFilter && prevLastPath === path && path === '/entries' && viewEl.querySelector('.entry-list') && viewEl.querySelector('form.toolbar')) {
      try {
        const tmp = document.createElement('div');
        tmp.innerHTML = html;
        const newForm = tmp.querySelector('form.toolbar');
        const newList = tmp.querySelector('.entry-list');
        const oldForm = viewEl.querySelector('form.toolbar');
        if (newForm && newList && oldForm) {
          const activeEl = document.activeElement;
          const fk = (activeEl && viewEl.contains(activeEl) && activeEl.getAttribute) ? activeEl.getAttribute('data-filter') : null;
          if (fk) {
            const oldSel = $('select[data-filter="' + fk + '"]', oldForm);
            const newSel = $('select[data-filter="' + fk + '"]', newForm);
            if (oldSel && newSel) newSel.replaceWith(oldSel);
          }
          const oldQ = $('input[name="q"]', oldForm);
          const newQ = $('input[name="q"]', newForm);
          if (oldQ && newQ) { oldQ.value = newQ.value; newQ.replaceWith(oldQ); }
          const targetList = viewEl.querySelector('.entry-list');
          let cursor = targetList.previousSibling;
          while (cursor && cursor !== oldForm) { const prev = cursor.previousSibling; cursor.remove(); cursor = prev; }
          const newBetween = [];
          let nCursor = newForm.nextSibling;
          const tmpList = tmp.querySelector('.entry-list');
          while (nCursor && nCursor !== tmpList) { newBetween.push(nCursor); nCursor = nCursor.nextSibling; }
          oldForm.replaceWith(newForm);
          newBetween.forEach((n) => viewEl.insertBefore(n, targetList));
          viewEl.replaceChild(newList, targetList);
          const subOld = $('.page-sub', viewEl), subNew = $('.page-sub', tmp);
          if (subOld && subNew) subOld.textContent = subNew.textContent;
          softDone = true;
        }
      } catch (e) { softDone = false; }
    }
    if (!softDone) viewEl.innerHTML = html;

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

    // 学习卡片返回「从哪来回哪去」
    if (path.startsWith('/entry/')) {
      const bl = $('.back-link[data-entry-back]', viewEl);
      if (bl) applyEntryBackLink(bl, params);
    }

    const activeKey = path.startsWith('/entry/') ? '/entries' : path;
    $$('.nav a[data-nav]').forEach((a) => {
      a.classList.toggle('active', a.getAttribute('data-nav') === activeKey);
    });

    const gs = $('#global-search-input');
    if (gs) gs.value = (path === '/entries') ? (params.get('q') || '') : '';
    document.title = pageTitle(path) + ' · 我的知识库';

    lastPath = path;
    lastRenderedHash = location.hash;
    if (path === '/') ui.lastListHash = location.hash || '#/';
    else if (path === '/entries' || path === '/weak' || path === '/review') ui.lastListHash = location.hash;
    if (path === '/map') ui.lastListHash = location.hash;

    const p = typeset(viewEl);
    if (path === '/map') {
      initMapInteractions(viewEl);
    } else {
      ui.map.pending = null;
    }
    if (path === '/growth') renderPomClockInPlace();
    return { prevLastPath: prevLastPath, path: path, typesetPromise: p };
  }

  function listPageLabelForHash(h) {
    const hp = h.split('?')[0].replace(/^#/, '');
    if (hp === '/' || hp === '') return '← 返回首页';
    if (hp === '/entries') return '← 返回学习卡片';
    if (hp === '/weak') return '← 返回薄弱知识点';
    if (hp === '/review') return '← 返回复习计划';
    if (hp === '/map') return '← 返回知识导图';
    return '← 返回学习卡片';
  }

  function applyEntryBackLink(el, entryParams) {
    let target = ui.lastListHash || '#/entries';
    const targetPath = target.replace(/^#/, '').split('?')[0];
    const allowed = ['/', '/entries', '/weak', '/review', '/map'];
    if (!allowed.includes(targetPath)) {
      const subj = entryParams ? (entryParams.get('fromSubject') || '') : '';
      target = hashWith('/entries', subj ? { subject: subj } : {});
    }
    el.setAttribute('href', target);
    el.textContent = listPageLabelForHash(target);
  }

  let scrollRestoreToken = 0;
  let lastAppliedScrollY = null;
  function applyScrollRestore(savedY, shouldRestore, afterTypesetP, focusSel, softFilter, deferredPass) {
    const isDeferred = !!deferredPass;
    // 转场动画结束后的补调：跳新页面时不再重复滚回顶部；仅返回恢复场景在位置未被用户改动时补一次
    if (isDeferred && !shouldRestore && !softFilter) return;
    const token = isDeferred ? scrollRestoreToken : ++scrollRestoreToken;
    const doScroll = (isInitial) => {
      if (token !== scrollRestoreToken) return;
      if (!isInitial && lastAppliedScrollY !== null && Math.abs(window.scrollY - lastAppliedScrollY) > 4) return;
      const targetY = shouldRestore ? Math.max(0, Number(savedY) || 0) : 0;
      try { window.scrollTo({ top: targetY, left: 0, behavior: 'instant' }); } catch (e) { window.scrollTo(0, targetY); }
      lastAppliedScrollY = window.scrollY;
    };
    if (!isDeferred) {
      doScroll(true);
      if (afterTypesetP && typeof afterTypesetP.then === 'function') {
        afterTypesetP.then(() => { doScroll(false); }).catch(() => {});
      }
      requestAnimationFrame(() => requestAnimationFrame(() => doScroll(false)));
      if (softFilter) {
        setTimeout(() => doScroll(false), 260);
      }
    } else {
      doScroll(false);
    }
  }

  function animateListCardsIn(viewEl) {
    if (reduceMotion() || !viewEl) return;
    $$('.entry-card', viewEl).slice(0, 10).forEach((card, i) => {
      card.animate(
        [{ opacity: 0.35, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }],
        { duration: 260, delay: i * 18, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'backwards' }
      );
    });
  }

  function handleRouteChange(opts) {
    const o = opts || {};
    const dir = o.dir || 'none';
    const newR = parseHash();

    // 已在导图页且只是 subject 参数变了（点章节 chips 或浏览器后退/前进）：走局部局部切换，不整页 render
    if (lastPath === '/map' && newR.path === '/map') {
      const allSubs = mapAllChipSubjects();
      let targetSub = newR.params.get('subject') || '高等数学';
      if (!allSubs.includes(targetSub)) targetSub = '高等数学';
      if (targetSub !== ui.map.currentChapSubject) {
        switchMapSubject(targetSub, { fromPop: true });
        lastRenderedHash = location.hash;
        return;
      }
      lastRenderedHash = location.hash;
      return;
    }

    saveCurrentScroll();
    saveFoldSession();

    // 「从哪来回哪去」：离开列表页时记录完整来源 hash（含筛选参数与滚动位置）
    if (['/', '/entries', '/weak', '/review', '/map'].includes(lastPath) && !o.noListMemory) {
      ui.lastListHash = lastRenderedHash || ('#' + (location.hash || '#/').slice(1));
    }

    const homeFocusSel = ui.homeLastItemSelector || '';
    const softFocusFilter = o.softFilter && document.activeElement && document.activeElement.getAttribute
      ? (document.activeElement.getAttribute('data-filter') || '') : '';

    // 返回首页（点返回链接或后退）恢复首页原滚动位置
    let shouldRestore = false;
    let savedY = 0;
    if (o.softFilter || o.keepScroll) {
      shouldRestore = true;
      savedY = window.scrollY || 0;
    } else if (dir === 'back' || o.backHome) {
      shouldRestore = true;
      savedY = scrollMemory.has(location.hash) ? scrollMemory.get(location.hash) : ((history.state && Number(history.state.kbScroll)) || 0);
    }

    const oldSharedEl = o.sharedSelector ? $(o.sharedSelector) : null;
    if (oldSharedEl) oldSharedEl.style.viewTransitionName = 'active-entry-title';

    let info = null;
    let newSharedEl = null;
    const mutate = () => {
      info = renderDom(o);
      if (oldSharedEl && newR.path.startsWith('/entry/')) {
        newSharedEl = $('#view .entry-detail h1, #view h1');
        if (newSharedEl) newSharedEl.style.viewTransitionName = 'active-entry-title';
      }
      if (o.softFilter) animateListCardsIn($('#view'));
      applyScrollRestore(savedY, shouldRestore, info && info.typesetPromise, '', o.softFilter, false);
      if (softFocusFilter) {
        const nfs = $('select[data-filter="' + softFocusFilter + '"]');
        if (nfs && document.activeElement !== nfs) { try { nfs.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    };

    const restoreAfter = () => {
      applyScrollRestore(savedY, shouldRestore, info && info.typesetPromise, '', o.softFilter, true);
      if (softFocusFilter) {
        const nfs2 = $('select[data-filter="' + softFocusFilter + '"]');
        if (nfs2 && document.activeElement !== nfs2) { try { nfs2.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      }
    };

    const canVT = typeof document.startViewTransition === 'function' && !reduceMotion() && !o.noTransition && dir !== 'none';
    window.__kbLastTransition = { dir: dir, mode: canVT ? 'view-transition' : (reduceMotion() ? 'reduced' : (o.noTransition ? 'none' : 'fallback')), timestamp: Date.now() };
    (window.__kbTransitions = window.__kbTransitions || []).push(window.__kbLastTransition);
    if (window.__kbTransitions.length > 30) window.__kbTransitions.shift();

    if (canVT) {
      try {
        if (activeVt) { try { activeVt.skipTransition(); } catch (e) { /* ignore */ } }
        document.documentElement.classList.remove('vt-forward', 'vt-back', 'vt-none');
        document.documentElement.classList.add(dir === 'back' ? 'vt-back' : 'vt-forward');
        activeVt = document.startViewTransition(() => { mutate(); });
        try { if (activeVt.ready) activeVt.ready.catch(() => {}); if (activeVt.updateCallbackDone) activeVt.updateCallbackDone.catch(() => {}); } catch (e) { /* ignore */ }
        const cleanup = () => {
          document.documentElement.classList.remove('vt-forward', 'vt-back', 'vt-none');
          if (oldSharedEl) oldSharedEl.style.viewTransitionName = '';
          if (newSharedEl) newSharedEl.style.viewTransitionName = '';
          if (activeVt && activeVt.finished === vtRef.finished) activeVt = null;
        };
        const vtRef = activeVt;
        activeVt.finished.then(restoreAfter, restoreAfter).then(cleanup, cleanup);
        return;
      } catch (err) {
        document.documentElement.classList.remove('vt-forward', 'vt-back', 'vt-none');
        if (oldSharedEl) oldSharedEl.style.viewTransitionName = '';
      }
    }

    mutate();
    if (!o.noTransition && dir !== 'none' && !reduceMotion()) {
      const vEl = $('#view');
      vEl.classList.remove('is-trans-forward', 'is-trans-back');
      void vEl.offsetWidth;
      vEl.classList.add(dir === 'back' ? 'is-trans-back' : 'is-trans-forward');
      if (vEl.animate) {
        const frames = dir === 'back'
          ? [{ opacity: 0.25, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'translateX(0)' }]
          : [{ opacity: 0.25, transform: 'translateX(18px)' }, { opacity: 1, transform: 'translateX(0)' }];
        vEl.animate(frames, { duration: 280, easing: 'cubic-bezier(.22,1,.36,1)' });
      }
      setTimeout(() => { vEl.classList.remove('is-trans-forward', 'is-trans-back'); }, 320);
    }
    restoreAfter();
  }

  function render(opts) {
    const o = opts || {};
    handleRouteChange({
      dir: o.transition === null ? 'none' : (o.dir || 'none'),
      keepScroll: o.keepScroll !== undefined ? o.keepScroll : true,
      noTransition: o.transition === null || !!o.noTransition,
      softFilter: false
    });
  }

  function rerenderKeepScroll() {
    handleRouteChange({ dir: 'none', keepScroll: true, noTransition: true, noListMemory: true });
  }

  function go(hash, opts) {
    const o = opts || {};
    const target = String(hash || '#/');
    const normTarget = target.startsWith('#') ? target : ('#' + target);
    if (location.hash === normTarget) {
      if (o.force) render({ keepScroll: true });
      return;
    }
    saveCurrentScroll();
    const curPath = parseHash().path;
    if (['/', '/entries', '/weak', '/review', '/map'].includes(curPath)) ui.lastListHash = location.hash || '#/';
    histIdx += 1;
    history.pushState({ kbIdx: histIdx, kbScroll: 0 }, '', normTarget);
    handleRouteChange({ dir: o.dir || 'forward', sharedSelector: o.sharedSelector || null, backHome: !!o.backHome });
  }

  function updateRoute(patch, opts) {
    const o = opts || {};
    const r = parseHash();
    const q = new URLSearchParams(r.params.toString());
    Object.keys(patch).forEach((k) => {
      const v = patch[k];
      if (v === '' || v == null) q.delete(k);
      else q.set(k, v);
    });
    const qs = q.toString();
    const targetHash = '#' + r.path + (qs ? '?' + qs : '');
    if (location.hash === targetHash) return;
    const activeEl = document.activeElement;
    const focusFilterName = (activeEl && activeEl.getAttribute && activeEl.getAttribute('data-filter')) || null;
    saveCurrentScroll();
    histIdx += 1;
    history.pushState({ kbIdx: histIdx, kbScroll: window.scrollY || 0 }, '', targetHash);
    handleRouteChange({ dir: 'forward', softFilter: o.softFilter !== false });
    if (focusFilterName) {
      const nf = $('select[data-filter="' + focusFilterName + '"]');
      if (nf) { try { nf.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
    }
  }

  /* ---------------- 原位手风琴（不重建 DOM、保留按钮焦点、可波浪错峰） ---------------- */
  function syncSectionFoldDom(container, open, toggleSel, opts) {
    const o = opts || {};
    container.classList.toggle('is-open', open);
    if (o.staggerDelay != null) {
      container.style.transitionDelay = o.staggerDelay + 'ms';
      const wrapEl = $('.fold-wrap', container);
      if (wrapEl) wrapEl.style.transitionDelay = o.staggerDelay + 'ms';
      setTimeout(() => {
        container.style.transitionDelay = '';
        if (wrapEl) wrapEl.style.transitionDelay = '';
      }, 520);
    }
    $$(toggleSel, container).forEach((btn) => {
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      const pill = btn.classList.contains('collapse-pill') ? btn : (btn.classList.contains('collapse-btn') ? null : $('.collapse-pill', btn));
      if (pill) {
        pill.classList.toggle('is-open', open);
        pill.textContent = open ? (pill.getAttribute('data-open-text') || '收起 −') : (pill.getAttribute('data-close-text') || '展开 +');
      } else if (btn.classList.contains('collapse-btn')) {
        btn.classList.toggle('is-open', open);
        const span = $('span', btn) || btn;
        const n = btn.getAttribute('data-count');
        span.textContent = open ? '收起' : (n ? ('展开全部 ' + n + ' 条') : '展开');
      }
    });
    const wrap = $('.fold-wrap', container);
    if (wrap) wrap.classList.toggle('is-open', open);
    const inner = $('.fold-inner', container);
    if (inner) {
      if (open) inner.removeAttribute('inert');
      else inner.setAttribute('inert', '');
    }
  }

  function syncAllFoldButtons() {
    // 薄弱点
    $$('[data-all-weak]').forEach((btn) => {
      const scope = btn.getAttribute('data-all-weak');
      const sel = parseHash().params.get('subject') || '';
      const groups = scope === 'weak' ? weakGroups().filter((g) => !sel || g.subject === sel) : weakGroups();
      const open = weakAllOpen(groups, scope);
      btn.textContent = open ? '全部收起' : '全部展开';
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    });
    // 首页拓展资料
    $$('[data-all-ext]').forEach((btn) => {
      const open = RESOURCES.length > 0 && RESOURCES.every((x) => !!ui.ext[x.id]);
      btn.textContent = open ? '全部收起' : '全部展开';
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    });
    // 电子书库
    $$('[data-books-all]').forEach((btn) => {
      const subj = parseHash().params.get('subject') || '';
      const open = getVisibleBookShelves().length > 0 && getVisibleBookShelves().every((s) => !!ui.books.open[s]);
      btn.textContent = open ? '全部收起' : '全部展开';
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    });
    // 拓展资料分支页
    $$('[data-all-res]').forEach((btn) => {
      const t = findTopic(btn.getAttribute('data-all-res'));
      const bs = (t && t.branches) || [];
      const open = bs.length > 0 && bs.every((b) => !!ui.res[t.id + '|' + b.id]);
      btn.textContent = open ? '全部收起' : '全部展开';
      btn.classList.toggle('is-open', open);
      btn.setAttribute('aria-pressed', open ? 'true' : 'false');
    });
    // 复习页
    $$('[data-all-revfold]').forEach((btn) => {
      const scope = btn.getAttribute('data-all-revfold');
      const keys = $$('[data-toggle-revfold]', document).map((b) => b.getAttribute('data-toggle-revfold')).filter((k) => k.startsWith(scope + '::'));
      const uniq = Array.from(new Set(keys));
      const open = uniq.length > 0 && uniq.every((k) => !!ui.revFold[k]);
      btn.textContent = open ? '全部收起' : '全部展开';
      btn.classList.toggle('is-open', open);
    });
  }

  function getVisibleBookShelves() {
    return $$('.book-shelf [data-toggle-books]').map((b) => b.getAttribute('data-toggle-books'));
  }

  function resCurrentOpen(topic, branch, idx, branchParam) {
    const k = topic.id + '|' + branch.id;
    if (Object.prototype.hasOwnProperty.call(ui.res, k)) return !!ui.res[k];
    return branchParam ? branch.id === branchParam : idx === 0;
  }

  function syncResourceBranchUrl(topicId) {
    const r = parseHash();
    if (r.path !== '/resources' || r.params.get('topic') !== topicId) return;
    const q = new URLSearchParams(r.params.toString());
    // 手动折叠后清理旧的 branch 参数，避免与手动状态冲突（展开某组时记录该分支）
    if (q.has('branch')) {
      q.delete('branch');
      histIdx += 0;
      try { history.replaceState(Object.assign({}, history.state || {}, { kbIdx: histIdx }), '', '#' + r.path + (q.toString() ? '?' + q.toString() : '')); } catch (e) { /* ignore */ }
      lastRenderedHash = location.hash;
    }
  }

  /* 复习列表「已复习 / 撤销」原地更新：划线、按钮、hero 计数、阶段条、闯关指挥台 */
  function syncReviewDomForCard(id, res) {
    const entry = ENTRIES.find((x) => x.id === id);
    const today = todayStr();
    const info = entry ? reviewRoundInfo(entry) : null;
    $$('[data-review-row="' + id + '"]').forEach((row) => {
      row.classList.toggle('done', !!(info && info.doneToday));
      const metaEl = $('.r-meta', row);
      if (metaEl && entry && info) {
        const subject = subjectMeta(subjectOf(entry), entry.domain).title;
        if (info.doneToday) {
          const d = diffDays(today, info.next);
          const nextText = d < 0 ? '已排期 ' + info.next : (d === 0 ? '今天' : (d === 1 ? '明天（' + info.next + '）' : d + ' 天后（' + info.next + '）'));
          metaEl.textContent = subject + ' · 今天已复习 · 下一轮：' + nextText;
        } else {
          const d = diffDays(today, info.next);
          const when = d < 0 ? '已逾期 ' + (-d) + ' 天' : (d === 0 ? '今天到期' : (d === 1 ? '明天' : d + ' 天后（' + info.next + '）'));
          metaEl.textContent = subject + ' · ' + when + ' · 第 ' + info.round + ' 轮（间隔 ' + info.interval + ' 天）' + (info.rev ? ' · 已复习 ' + info.step + ' 轮' : ' · 尚未复习');
        }
      }
      if (!reduceMotion()) {
        row.classList.remove('row-fresh');
        void row.offsetWidth;
        row.classList.add('row-fresh');
        setTimeout(() => row.classList.remove('row-fresh'), 700);
      }
    });
    if (entry) {
      $$('[data-review-done="' + id + '"]').forEach((btn) => {
        const done = info.doneToday;
        btn.className = 'btn ' + (btn.closest('.review-row') ? 'btn-sm ' : '') + 'btn-review' + (done ? ' is-done' : '');
        btn.setAttribute('aria-label', done ? '撤销今日复习，恢复为待复习' : '标记为已复习');
        btn.innerHTML = done
          ? '<span class="btn-ico" aria-hidden="true">↺</span><span>撤销</span>'
          : '<span class="btn-ico" aria-hidden="true">✓</span><span>已复习</span>';
      });
    }
    if (parseHash().path.startsWith('/entry/')) {
      const eObj = ENTRIES.find((x) => x.id === decodeURIComponent(parseHash().path.slice(7)));
      if (eObj) {
        const rev = state.reviews[eObj.id];
        const doneT = !!(rev && rev.doneOn === today);
        const revText = rev
          ? (doneT ? '今天已复习 · 下次回看 ' + rev.next + '（再点「撤销」可恢复）' : '上次复习 ' + rev.last + ' · 下次回看 ' + rev.next)
          : ('录入于 ' + (eObj.date || '') + ' · 尚未复习');
        const ri = $('.review-info');
        if (ri) ri.textContent = revText + ' · 文件：' + (eObj.file || '');
      }
    }

    // hero 计数与阶段条原地同步
    const rowsAll = ENTRIES.map((e) => ({ e: e, info: reviewRoundInfo(e) }));
    const todayRows = rowsAll.filter((r) => r.info.next <= today || (r.info.doneToday && r.info.wasDueToday));
    const pending = todayRows.filter((r) => !r.info.doneToday).length;
    const doneN = todayRows.length - pending;
    const hp = $('[data-hero-pending]');
    if (hp) hp.textContent = String(pending);
    const hsub = $('[data-hero-sub]');
    if (hsub) hsub.textContent = pending ? '按遗忘曲线及时回看' : (todayRows.length ? '今日已完成 ' + doneN + ' 项' : '今天已经清空啦');
    const hcta = $('[data-hero-cta]');
    if (hcta) hcta.textContent = pending ? ('开始今日复习（' + pending + '）') : (todayRows.length ? '查看今日复习' : '开始今日复习');

    const activeRounds = todayRows.map((r) => r.info.round);
    $$('.stage-strip').forEach((strip) => {
      $$('.stage-step', strip).forEach((s, i) => s.classList.toggle('active', activeRounds.includes(i + 1)));
    });
    syncQuestHomeDom();
  }

  /* 复习计划页「今天该回看」与「接下来」按科目分组（手风琴原位伸缩） */
  function reviewSubjectGroupsHtml(rows, today, scopeKey) {
    const bySub = new Map();
    rows.forEach((r) => {
      const s = subjectOf(r.e);
      if (!bySub.has(s)) bySub.set(s, []);
      bySub.get(s).push(r);
    });
    const subs = Array.from(bySub.keys()).sort((a, b) => {
      const ia = SUBJECT_ORDER.indexOf(a), ib = SUBJECT_ORDER.indexOf(b);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b, 'zh');
    });
    const allOpen = subs.length > 0 && subs.every((s) => !!ui.revFold[scopeKey + '::' + s]);
    let html = '<div class="rev-group-toolbar"><button type="button" class="collapse-all-btn" data-all-revfold="' + esc(scopeKey) + '">' + (allOpen ? '全部收起' : '全部展开') + '</button></div>';
    html += '<div class="rev-subj-groups">';
    subs.forEach((s, gi) => {
      const list = bySub.get(s);
      const k = scopeKey + '::' + s;
      const open = !!ui.revFold[k];
      const meta = subjectMeta(s, list[0].e.domain || '');
      html += '<section class="rev-subj-group card pal-' + subjectPalIndex(s) + (open ? ' is-open' : '') + '" data-rev-group="' + esc(k) + '">' +
        '<button type="button" class="book-shelf-head" data-toggle-revfold="' + esc(k) + '" aria-expanded="' + (open ? 'true' : 'false') + '">' +
          '<span class="subject-stamp small">' + esc(meta.stamp) + '</span>' +
          '<span class="book-shelf-title"><b>' + esc(meta.title) + '</b><small>' + list.length + ' 张学习卡片</small></span>' +
          '<span class="collapse-pill' + (open ? ' is-open' : '') + '">' + (open ? '收起 −' : '展开 +') + '</span>' +
        '</button>' +
        '<div class="fold-wrap' + (open ? ' is-open' : '') + '"><div class="fold-inner"' + (open ? '' : ' inert') + '><div class="fold-pad">' +
          '<div class="review-list">' + list.map((r) => reviewRow(r, today)).join('') + '</div>' +
        '</div></div></div></section>';
    });
    html += '</div>';
    return html;
  }

  /* 列表筛选变化保留焦点、只对卡片列表原位更新（不闪筛选栏） */
  function softUpdateEntriesList() {
    const r = parseHash();
    if (r.path !== '/entries') return false;
    const wrap = $('.entry-list');
    if (!wrap) return false;
    const cur = {};
    r.params.forEach((v, k) => { cur[k] = v; });
    const list = filteredEntries(cur);
    wrap.innerHTML = list.length
      ? list.map((e, i) => entryCard(e, i)).join('')
      : '<div class="empty">没有找到符合条件的学习卡片。<br><small>试试清除筛选，或换一个关键词。</small></div>';
    animateListCardsIn(wrap);
    return true;
  }

  /* ---------------- 事件委托 ---------------- */
  document.addEventListener('click', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;

    // 弹窗控制（自定义手帐弹窗，避免原生 confirm 阻塞）
    const modalClose = t.closest('[data-modal-close]');
    if (modalClose) { closeModal(); return; }
    if (t.id === 'kb-modal-mask') { closeModal(); return; }
    if (t.closest('[data-modal-confirm]')) {
      const fn = modalCallbacks && modalCallbacks.confirm;
      closeModal();
      if (typeof fn === 'function') fn();
      return;
    }

    // 战利品兑换、自评、闯关动作
    const qFlip = t.closest('[data-quest-flip]');
    if (qFlip) { flipQuestCard(); return; }
    const qGrade = t.closest('[data-quest-grade]');
    if (qGrade) { gradeQuestCard(qGrade.getAttribute('data-quest-grade')); return; }
    const qStamp = t.closest('[data-quest-stamp-home]');
    if (qStamp) { go('#/', { backHome: true }); return; }
    const qRestart = t.closest('[data-quest-restart]');
    if (qRestart) {
      if (questSession) { questSession.forceNew = true; questSession = null; }
      const r = parseHash();
      const q = new URLSearchParams(r.params.toString());
      q.set('seed', String(Date.now()));
      go('#' + r.path + '?' + q.toString(), { force: true });
      handleRouteChange({ dir: 'none', keepScroll: true, noTransition: true });
      return;
    }

    // 补签提示
    const mu = t.closest('[data-makeup-use]');
    if (mu) {
      const r = resolveMakeup(true);
      rerenderKeepScroll();
      toast('已用 1 张补签卡补上昨天：火苗续到 ' + growth.streak + ' 天，剩余补签卡 ' + growth.makeupCards + ' 张', 3800);
      return;
    }
    const ms = t.closest('[data-makeup-skip]');
    if (ms) {
      resolveMakeup(false);
      rerenderKeepScroll();
      toast('火苗已重新从零累计，扣除 50 星币（余额不为负）', 3600);
      return;
    }

    // 心愿商店
    const buyW = t.closest('[data-buy-wish]');
    if (buyW) {
      const id = buyW.getAttribute('data-buy-wish');
      const w = growth.wishes.find((x) => x.id === id);
      if (!w) return;
      openModal({
        title: '🛒 确认兑换心愿',
        text: '花 ' + w.price + ' 星币兑换「' + w.title + '」？兑换后心愿会生成战利品兑换券放进陈列架。',
        confirmLabel: '确认兑换（-' + w.price + ' 星币）',
        onAction: {
          confirm: () => {
            const ok = buyWish(id);
            toast(ok ? '🎁 心愿兑换成功！战利品券已放进陈列架' : '星币不够，继续加油攒星币', 3200);
            rerenderKeepScroll();
          }
        }
      });
      return;
    }
    const editW = t.closest('[data-edit-wish]');
    if (editW) {
      const id = editW.getAttribute('data-edit-wish');
      const w = growth.wishes.find((x) => x.id === id);
      if (!w) return;
      openModal({
        title: '✏️ 编辑心愿奖励',
        html: '<div class="modal-form"><label>心愿名称<input type="text" id="mw-title" value="' + esc(w.title) + '" maxlength="50" /></label>' +
          '<label>所需星币<input type="number" id="mw-price" min="1" max="99999" value="' + w.price + '" /></label></div>',
        confirmLabel: '保存修改',
        onAction: {
          confirm: () => {
            const ti = $('#mw-title'), pi = $('#mw-price');
            const nt = ti ? ti.value.trim() : '';
            const np = pi ? Math.max(1, Math.round(Number(pi.value) || w.price)) : w.price;
            if (nt) w.title = nt;
            w.price = np;
            saveGrowth();
            rerenderKeepScroll();
          }
        }
      });
      return;
    }
    const delW = t.closest('[data-del-wish]');
    if (delW) {
      const id = delW.getAttribute('data-del-wish');
      const w = growth.wishes.find((x) => x.id === id);
      if (!w) return;
      openModal({
        title: '删除这个心愿？',
        text: '确定从心愿商店移除「' + w.title + '」？已经兑换出的战利品券不会删除。',
        confirmLabel: '确认移除',
        onAction: {
          confirm: () => {
            growth.wishes = growth.wishes.filter((x) => x.id !== id);
            saveGrowth();
            rerenderKeepScroll();
          }
        }
      });
      return;
    }
    const rdLoot = t.closest('[data-redeem-loot]');
    if (rdLoot) {
      const l = growth.loot.find((x) => x.id === rdLoot.getAttribute('data-redeem-loot'));
      if (!l || l.redeemed) return;
      l.redeemed = true;
      l.redeemedDate = todayStr();
      saveGrowth();
      spawnConfetti();
      checkBadges();
      toast('🏆 太棒了！「' + l.title + '」已盖章兑现（记录永久保留在陈列架）', 3600);
      rerenderKeepScroll();
      return;
    }

    // 心愿皮肤
    const su = t.closest('[data-skin-use]');
    if (su) {
      const id = su.getAttribute('data-skin-use');
      const sk = SKINS.find((s) => s.id === id);
      if (!sk) return;
      if (!sk.unlock()) { toast('这套皮肤还没解锁：' + sk.ruleText, 3200); return; }
      skinPreviewId = null;
      growth.skin = id;
      saveGrowth();
      applySkin();
      rerenderKeepScroll();
      toast('🎨 已换上「' + sk.name + '」皮肤，刷新后也会保留');
      return;
    }
    const sp = t.closest('[data-skin-preview]');
    if (sp) {
      skinPreviewId = sp.getAttribute('data-skin-preview');
      applySkin();
      let bar = $('#skin-preview-bar');
      if (!bar) {
        bar = document.createElement('div');
        bar.id = 'skin-preview-bar';
        bar.className = 'skin-preview-bar';
        document.body.appendChild(bar);
      }
      const sk = SKINS.find((s) => s.id === skinPreviewId);
      bar.innerHTML = '<span>正在试穿「' + esc(sk ? sk.name : '') + '」（未解锁或预览中，刷新会自动恢复已保存皮肤）</span><button type="button" class="btn btn-paper btn-sm" id="skin-preview-stop">结束试穿</button>';
      bar.hidden = false;
      const stopBtn = $('#skin-preview-stop', bar);
      if (stopBtn) stopBtn.onclick = () => { skinPreviewId = null; applySkin(); bar.remove(); };
      return;
    }

    // 番茄钟
    const pm = t.closest('[data-pomo-mode]');
    if (pm) { setPomMode(Number(pm.getAttribute('data-pomo-mode'))); return; }
    if (t.closest('[data-pomo-toggle]')) {
      const lblInput = $('[data-pomo-label]');
      if (lblInput && growth.pomodoro) { growth.pomodoro.label = lblInput.value; saveGrowth(); }
      togglePomRun();
      return;
    }
    if (t.closest('[data-pomo-finish]')) { finishPomodoro(false); return; }
    if (t.closest('[data-pomo-reset]')) { setPomMode((growth.pomodoro && growth.pomodoro.minutes) || 25); return; }

    // 押金契约
    if (t.closest('[data-deposit-redeem-now]')) { settleDepositRedeem(growth.deposit.weekStart); return; }
    const drw = t.closest('[data-deposit-redeem-week]');
    if (drw) { settleDepositRedeem(drw.getAttribute('data-deposit-redeem-week')); return; }
    const dfw = t.closest('[data-deposit-forfeit-week]');
    if (dfw) {
      const wk = dfw.getAttribute('data-deposit-forfeit-week');
      openModal({
        title: '按约认罚（记录违约损失）',
        text: '本周押金 ¥' + growth.deposit.amount + ' 未达标，确认把 ¥' + growth.deposit.amount + ' 计入累计违约成本账本吗？（请到现实里按约定去兑现这笔钱）',
        confirmLabel: '确认认罚',
        onAction: { confirm: () => forfeitDeposit(wk) }
      });
      return;
    }
    if (t.closest('[data-deposit-forfeit]')) {
      openModal({
        title: '按约认罚（记录违约损失）',
        text: '确认把 ¥' + growth.deposit.amount + ' 计入累计违约成本账本吗？',
        confirmLabel: '确认认罚',
        onAction: { confirm: () => forfeitDeposit() }
      });
      return;
    }
    if (t.closest('[data-deposit-early]')) {
      const done = weekCheckinDays(growth.deposit.weekStart);
      if (done >= growth.deposit.targetDays) settleDepositRedeem(growth.deposit.weekStart);
      else {
        openModal({
          title: '提前结算本周押金',
          text: '本周目前打卡 ' + done + ' 天，未达到目标 ' + growth.deposit.targetDays + ' 天。确认现在提前结算并认罚吗？（也可以选再冲一冲，不提前结算）',
          confirmLabel: '确认认罚',
          onAction: { confirm: () => forfeitDeposit(growth.deposit.weekStart) }
        });
      }
      return;
    }

    // 热力图点格子
    const hmCell = t.closest('[data-hm-cell]');
    if (hmCell) {
      const dEl = $('[data-hm-detail]');
      if (dEl) dEl.textContent = hmCell.getAttribute('data-hm-info') || '';
      return;
    }

    // 存档导入导出与回滚
    if (t.closest('[data-export-archive]')) { exportArchiveToFile(); return; }
    if (t.closest('[data-trigger-import-archive]')) {
      const fi = $('#archive-file-input');
      if (fi) { fi.value = ''; fi.click(); }
      return;
    }
    if (t.closest('[data-rollback-archive]')) {
      openModal({
        title: '回滚到导入前存档？',
        text: '将把学习数据恢复为上一次执行「导入学习存档」之前的自动备份。',
        confirmLabel: '确认回滚',
        onAction: {
          confirm: () => {
            try {
              const raw = localStorage.getItem(BACKUP_ARCHIVE_KEY);
              if (!raw) { toast('没有找到自动备份'); return; }
              applyArchiveObj(JSON.parse(raw));
              rerenderKeepScroll();
              toast('↩️ 已回滚到导入前的学习存档');
            } catch (e) { toast('回滚失败：备份数据无法解析'); }
          }
        }
      });
      return;
    }

    // 成长页分区折叠
    const tgf = t.closest('[data-toggle-gfold]');
    if (tgf) {
      const k = tgf.getAttribute('data-toggle-gfold');
      ui.growthFold[k] = !ui.growthFold[k];
      applyGrowthFoldDom();
      return;
    }
    if (t.closest('[data-all-gfold]')) {
      const want = !growthAllFoldOpen();
      ['score', 'pomo', 'wish', 'deposit', 'badges'].forEach((k) => { ui.growthFold[k] = want; });
      applyGrowthFoldDom();
      return;
    }

    // 导图「更多科目」
    if (t.closest('[data-map-more-chips]')) {
      ui.map.chipMore = !ui.map.chipMore;
      const btn = $('[data-map-more-chips]');
      const wrap = $('[data-more-chips-fold]');
      if (btn) { btn.classList.toggle('is-open', !!ui.map.chipMore); btn.setAttribute('aria-expanded', ui.map.chipMore ? 'true' : 'false'); btn.textContent = ui.map.chipMore ? '收起其他科目 −' : '更多科目 +'; }
      if (wrap) {
        wrap.classList.toggle('is-open', !!ui.map.chipMore);
        const inner = $('.fold-inner', wrap);
        if (inner) { if (ui.map.chipMore) inner.removeAttribute('inert'); else inner.setAttribute('inert', ''); }
      }
      return;
    }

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
      ev.preventDefault();
      const res = toggleReview(revBtn.getAttribute('data-review-done'));
      syncReviewDomForCard(revBtn.getAttribute('data-review-done'), res);
      try { if (revBtn.isConnected) revBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      toast(res.msg, 3400);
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

    // ---- 薄弱点展开 / 全部展开（原位手风琴，不整页 render，不抢焦点）
    const tw = t.closest('[data-toggle-weak]');
    if (tw) {
      const k = tw.getAttribute('data-toggle-weak');
      ui.weak[k] = !ui.weak[k];
      const groupEl = tw.closest('.weak-group');
      if (groupEl) syncSectionFoldDom(groupEl, !!ui.weak[k], '[data-toggle-weak]');
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }
    const aw = t.closest('[data-all-weak]');
    if (aw) {
      const scope = aw.getAttribute('data-all-weak');
      const sel = scope === 'weak' ? (parseHash().params.get('subject') || '') : '';
      const groups = weakGroups().filter((g) => !sel || g.subject === sel);
      const want = !weakAllOpen(groups, scope);
      let idx = 0;
      groups.forEach((g) => {
        const key = scope + '|' + g.subject;
        ui.weak[key] = want;
        const groupEl = twGroupElementFor(key);
        if (groupEl && (g.stats.length > 3 || want)) {
          const dly = idx < 8 ? idx * 25 : 0;
          syncSectionFoldDom(groupEl, want, '[data-toggle-weak]', { staggerDelay: dly });
          idx++;
        } else if (groupEl) {
          syncSectionFoldDom(groupEl, want, '[data-toggle-weak]', { staggerDelay: 0 });
        }
      });
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }

    // ---- 首页拓展资料手风琴 / 全部展开
    const bc = t.closest('[data-book-chip]');
    if (bc) {
      ui.books.open[bc.getAttribute('data-book-chip')] = true;
      saveFoldSession();
      // 不 return，让下方内部 #/ 链接跳转继续接管
    }
    const tms = t.closest('[data-toggle-more-subjects]');
    if (tms) {
      ui.extMoreOpen = !ui.extMoreOpen;
      const box = tms.closest('[data-more-subjects]');
      if (box) {
        const wrap = $('.fold-wrap', box);
        const inner = $('.fold-inner', box);
        if (wrap) wrap.classList.toggle('is-open', !!ui.extMoreOpen);
        if (inner) { if (ui.extMoreOpen) inner.removeAttribute('inert'); else inner.setAttribute('inert', ''); }
      }
      tms.textContent = ui.extMoreOpen ? '收起' : '展开';
      return;
    }

    const te = t.closest('[data-toggle-ext]');
    if (te) {
      const id = te.getAttribute('data-toggle-ext');
      ui.ext[id] = !ui.ext[id];
      const box = te.closest('.ext-topic');
      if (box) syncSectionFoldDom(box, !!ui.ext[id], '[data-toggle-ext]');
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }
    const ae = t.closest('[data-all-ext]');
    if (ae) {
      const want = !(RESOURCES.length && RESOURCES.every((x) => !!ui.ext[x.id]));
      let idx = 0;
      RESOURCES.forEach((x) => {
        ui.ext[x.id] = want;
        const el = $('.ext-topic [data-toggle-ext="' + x.id + '"]');
        const box = el ? el.closest('.ext-topic') : null;
        if (box) syncSectionFoldDom(box, want, '[data-toggle-ext]', { staggerDelay: idx < 8 ? idx * 25 : 0 });
        idx++;
      });
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }

    // ---- 电子书库手风琴 / 全部展开
    const tb = t.closest('[data-toggle-books]');
    if (tb) {
      const s = tb.getAttribute('data-toggle-books');
      ui.books.open[s] = !ui.books.open[s];
      const box = tb.closest('.book-shelf');
      if (box) syncSectionFoldDom(box, !!ui.books.open[s], '[data-toggle-books]');
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }
    const ab = t.closest('[data-books-all]');
    if (ab) {
      const shelves = getVisibleBookShelves();
      const allOpen = shelves.every((s) => !!ui.books.open[s]);
      let idx = 0;
      shelves.forEach((s) => {
        ui.books.open[s] = !allOpen;
        const el = $('.book-shelf [data-toggle-books="' + s.replace(/"/g, '\\"') + '"]');
        const box = el ? el.closest('.book-shelf') : null;
        if (box) syncSectionFoldDom(box, !allOpen, '[data-toggle-books]', { staggerDelay: idx < 8 ? idx * 25 : 0 });
        idx++;
      });
      syncAllFoldButtons();
      saveFoldSession();
      return;
    }

    // ---- 复习计划按科目折叠
    const trf = t.closest('[data-toggle-revfold]');
    if (trf) {
      const k = trf.getAttribute('data-toggle-revfold');
      ui.revFold[k] = !ui.revFold[k];
      const box = trf.closest('[data-rev-group]');
      if (box) syncSectionFoldDom(box, !!ui.revFold[k], '[data-toggle-revfold]');
      syncAllFoldButtons();
      return;
    }
    if (t.closest('[data-all-revfold]')) {
      const scope = t.closest('[data-all-revfold]').getAttribute('data-all-revfold');
      const boxes = $$('[data-rev-group]');
      const keys = boxes.map((b) => b.getAttribute('data-rev-group')).filter((k) => k.startsWith(scope + '::'));
      const want = !(keys.length && keys.every((k) => !!ui.revFold[k]));
      let idx = 0;
      boxes.forEach((box) => {
        const k = box.getAttribute('data-rev-group');
        if (!k.startsWith(scope + '::')) return;
        ui.revFold[k] = want;
        syncSectionFoldDom(box, want, '[data-toggle-revfold]', { staggerDelay: idx < 8 ? idx * 25 : 0 });
        idx++;
      });
      syncAllFoldButtons();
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
        const current = resCurrentOpen(topic, parts[1] ? (branches.find((b) => b.id === parts[1]) || { id: parts[1] }) : { id: '' }, branches.findIndex((b) => b.id === parts[1]), branchParam);
        branches.forEach((b, bi) => {
          const kk = topic.id + '|' + b.id;
          if (!Object.prototype.hasOwnProperty.call(ui.res, kk)) ui.res[kk] = resCurrentOpen(topic, b, bi, branchParam);
        });
        ui.res[k] = !current;
        const box = tr.closest('.res-branch');
        if (box) syncSectionFoldDom(box, !!ui.res[k], '[data-toggle-res]');
        syncResourceBranchUrl(topic.id);
        syncAllFoldButtons();
        saveFoldSession();
      }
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
          if (!Object.prototype.hasOwnProperty.call(ui.res, kk)) ui.res[kk] = resCurrentOpen(topic, b, bi, branchParam);
        });
        const allOpen = branches.every((b) => !!ui.res[topic.id + '|' + b.id]);
        let idx = 0;
        branches.forEach((b) => {
          const kk = topic.id + '|' + b.id;
          ui.res[kk] = !allOpen;
          const el = $('[data-toggle-res="' + kk.replace(/"/g, '\\"') + '"]');
          const box = el ? el.closest('.res-branch') : null;
          if (box) syncSectionFoldDom(box, !allOpen, '[data-toggle-res]', { staggerDelay: idx < 8 ? idx * 25 : 0 });
          idx++;
        });
        syncResourceBranchUrl(topic.id);
        syncAllFoldButtons();
        saveFoldSession();
      }
      return;
    }

    // ---- 风向雷达：打卡领星币、往期折叠、拉取最新
    const rClaim = t.closest('[data-radar-claim]');
    if (rClaim) { claimRadar(rClaim.getAttribute('data-radar-claim')); return; }
    const rFold = t.closest('[data-radar-fold]');
    if (rFold) {
      const dkey = rFold.getAttribute('data-radar-fold');
      ui.radarFold[dkey] = !ui.radarFold[dkey];
      const rbox = rFold.closest('[data-radar-box]');
      if (rbox) syncSectionFoldDom(rbox, !!ui.radarFold[dkey], '[data-radar-fold]');
      syncRadarAllBtn();
      return;
    }
    if (t.closest('[data-radar-all]')) { toggleAllRadarFold(); return; }
    const rRef = t.closest('[data-radar-refresh]');
    if (rRef) { refreshRadarNow(rRef); return; }

    // ---- 导图交互按钮与科目 chips（局部切科目，不整页 render）
    const mChip = t.closest('a[data-map-chip]');
    if (mChip) {
      ev.preventDefault();
      const sub = mChip.getAttribute('data-map-chip');
      if (lastPath === '/map') switchMapSubject(sub, {});
      else go(hashWith('/map', { subject: sub }));
      return;
    }
    const mz = t.closest('[data-map-zoom]');
    if (mz) { zoomButton(mz); return; }
    const ma = t.closest('[data-map-all]');
    if (ma) { mapToggleAll(ma); return; }

    if (t.closest('[data-copy-prompt]')) { copyText(buildPrompt(), '已复制：去粘贴给 AI 吧'); return; }
    if (t.closest('[data-copy-protocol]')) { copyText(String(AI.text || ''), '已复制协议全文'); return; }

    // ---- 记录首页点击了哪个项目，供返回时定位保证可见
    if (parseHash().path === '/') {
      const rvRow = t.closest('[data-review-row]');
      const resBr = t.closest('.res-branch');
      const extTop = t.closest('.ext-topic');
      const aInHome = t.closest('a[href^="#/"]');
      if (aInHome) {
        const href = aInHome.getAttribute('href') || '';
        ui.homeLastItemSelector = null;
        if (rvRow) ui.homeLastItemSelector = '[data-review-row="' + rvRow.getAttribute('data-review-row') + '"]';
        else if (resBr) {
          const btn = $('[data-toggle-res]', resBr);
          if (btn) ui.homeLastItemSelector = '[data-toggle-res="' + btn.getAttribute('data-toggle-res') + '"]';
        } else if (extTop) {
          const btn = $('[data-toggle-ext]', extTop);
          if (btn) ui.homeLastItemSelector = '[data-toggle-ext="' + btn.getAttribute('data-toggle-ext') + '"]';
        }
        if (href === '#/' || aInHome.hasAttribute('data-back-home')) {
          ev.preventDefault();
          go('#/', { backHome: true });
          return;
        }
        // 学习卡片标题共享元素配对 + 120ms 按压反馈
        const cardLink = aInHome.closest('.entry-card, .recent-card');
        if (cardLink && href.indexOf('#/entry/') === 0) {
          const titleEl = $('h3, .recent-title', cardLink);
          ui.pendingSharedSelector = null;
          if (titleEl) {
            const uid = 'sh-title-' + Date.now();
            titleEl.setAttribute('data-shared-id', uid);
            ui.pendingSharedSelector = '[data-shared-id="' + uid + '"]';
          }
          if (!reduceMotion()) {
            cardLink.animate([{ transform: 'scale(1)' }, { transform: 'scale(.985)' }, { transform: 'scale(1)' }], { duration: 120, easing: 'ease-out' });
          }
          ev.preventDefault();
          const sel = ui.pendingSharedSelector;
          setTimeout(() => { go(href, { sharedSelector: sel }); }, reduceMotion() ? 0 : 60);
          return;
        }
      }
    } else {
      // 非首页：返回首页链接与「返回来源列表」链接走 pushState 转场
      const backHomeLink = t.closest('a[data-back-home]');
      if (backHomeLink) { ev.preventDefault(); go('#/', { backHome: true }); return; }
      const entryBack = t.closest('a[data-entry-back]');
      if (entryBack) {
        ev.preventDefault();
        const href = entryBack.getAttribute('href');
        const lastHash = location.hash;
        go(href);
        // 返回来源列表时恢复来源列表原滚动位置（从 scrollMemory 读取）
        const sy = scrollMemory.get(href) || 0;
        setTimeout(() => window.scrollTo(0, sy), 30);
        setTimeout(() => window.scrollTo(0, sy), 320);
        return;
      }
      const anyBackHome = t.closest('a[data-back-home]');
      if (anyBackHome) { ev.preventDefault(); go('#/', { backHome: true }); return; }
    }

    // 顶部返回首页按钮（无论在哪个路由，统一捕获 data-back-home）
    const bhAnywhere = t.closest('a[data-back-home]');
    if (bhAnywhere) {
      ev.preventDefault();
      go('#/', { backHome: true });
      return;
    }

    // 内部 `#/` 锚点链接统一走 go() 以获得方向感知转场与 history 序号（例外：外链新窗口或 kbwps）
    const internalA = t.closest('a[href^="#/"]');
    if (internalA && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && !ev.altKey && internalA.target !== '_blank') {
      ev.preventDefault();
      const href = internalA.getAttribute('href');
      go(href, { force: href === location.hash });
    }
  });

  function twGroupElementFor(key) {
    const btn = $('[data-toggle-weak="' + key.replace(/"/g, '\\"') + '"]');
    return btn ? btn.closest('.weak-group') : null;
  }

  document.addEventListener('change', (ev) => {
    const target = ev.target;
    if (target && target.id === 'archive-file-input') {
      handleArchiveFileSelected(target.files && target.files[0]);
      return;
    }
    const f = target && target.closest ? target.closest('select[data-filter]') : null;
    if (f) {
      const name = f.getAttribute('data-filter');
      const val = f.value;
      const r = parseHash();
      const chapter = r.params.get('chapter') || '';
      if (name === 'subject') {
        const patch = { subject: val };
        if (chapter) {
          const chs = val ? chaptersForSubject(val) : [];
          if (!val || !chs.some((c) => chapterMatches(c, chapter.replace(/^.*\|\|/, '')))) patch.chapter = '';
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

  document.addEventListener('input', (ev) => {
    const el = ev.target;
    if (el && el.matches && el.matches('[data-pomo-label]') && growth.pomodoro) {
      growth.pomodoro.label = el.value;
      saveGrowth();
    }
  });

  document.addEventListener('submit', (ev) => {
    const form = ev.target;
    if (!form || !form.matches) return;

    if (form.matches('form[data-form-wish-add]')) {
      ev.preventDefault();
      const title = String((form.elements.title && form.elements.title.value) || '').trim();
      const price = Math.max(1, Math.round(Number(form.elements.price && form.elements.price.value) || 100));
      if (!title) return;
      growth.wishes.push({ id: 'w-custom-' + Date.now(), title: title, price: price });
      saveGrowth();
      rerenderKeepScroll();
      return;
    }

    if (form.matches('form[data-form-deposit-start]')) {
      ev.preventDefault();
      const amount = Math.max(1, Math.round(Number(form.elements.amount && form.elements.amount.value) || 50));
      const targetDays = Math.max(1, Math.min(7, Math.round(Number(form.elements.targetDays && form.elements.targetDays.value) || 5)));
      const penaltyText = String((form.elements.penaltyText && form.elements.penaltyText.value) || '').trim();
      const wk = mondayOf(todayStr());
      openModal({
        title: '🤝 确认开启本周自律押金契约',
        html: '<p>本周押金 <b>¥' + amount + '</b>，本周（' + esc(wk) + ' 起）至少打卡 <b>' + targetDays + '</b> 天。</p>' +
          '<p>未做到按约处理：<b>' + esc(penaltyText || '按约定执行') + '</b>。</p>' +
          '<p class="modal-warn-text">这只是本地手帐的承诺账本，不会自动扣钱、不碰任何支付软件。做不到时由你亲手点「按约认罚」记录违约成本。</p>',
        confirmLabel: '我签！开启本周契约',
        onAction: {
          confirm: () => {
            growth.deposit = { active: true, amount: amount, targetDays: targetDays, penaltyText: penaltyText, weekStart: wk, awaitingPenalty: false };
            saveGrowth();
            rerenderKeepScroll();
            toast('🤝 本周押金契约已立下！已同步显示在首页与复习页顶部', 3400);
          }
        }
      });
      return;
    }

    if (form.matches('form[data-form-personal]')) {
      ev.preventDefault();
      const name = String(($('#lp-name') && $('#lp-name').value) || '').trim();
      const studentId = String(($('#lp-student-id') && $('#lp-student-id').value) || '').trim();
      const show = !!($('#lp-show') && $('#lp-show').checked);
      personalOverride = { name: name, studentId: studentId, showPersonal: show };
      try { localStorage.setItem(PERSONAL_KEY, JSON.stringify(personalOverride)); } catch (e) { /* ignore */ }
      const st = $('[data-personal-status]');
      if (st) st.textContent = '✅ 已保存到这台电脑的浏览器本地（立即生效，不上传 GitHub）';
      if (uiCurrentHasPersonalPh) rerenderKeepScroll();
      toast('已保存到本机浏览器：' + (name || '（未填姓名）') + (studentId ? ' · 学号 ' + studentId : ''), 3200);
      return;
    }

    if (form.matches('form[data-route-form]')) {
      ev.preventDefault();
      const key = form.getAttribute('data-route-form');
      const input = form.querySelector('input[name="' + key + '"]');
      const patch = {};
      patch[key] = input ? input.value.trim() : '';
      updateRoute(patch, { softFilter: true });
      const newInput = form.querySelector('input[name="' + key + '"]');
      if (newInput) { try { newInput.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
      return;
    }
    if (form.id === 'global-search') {
      ev.preventDefault();
      const q = ($('#global-search-input').value || '').trim();
      go(hashWith('/entries', { q: q }));
    }
  });

  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if ($('#kb-modal-mask')) { closeModal(); return; }
      closeLightbox();
      return;
    }
    if (ev.key === 'Tab' && $('#kb-modal-mask')) {
      const modal = $('#kb-modal-mask .kb-modal');
      const focusables = modal ? $$('button:not([disabled]), input, select, textarea, [tabindex="0"]', modal).filter((x) => x.offsetParent !== null) : [];
      if (focusables.length) {
        const first = focusables[0], last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
        else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
      }
      return;
    }

    // 闯关页键盘快捷键：Space 翻面，1/2/3 自评（输入框与弹窗打开时不抢键）
    if (parseHash().path !== '/quest' || !questSession || questSession.finished) return;
    if ($('#kb-modal-mask')) return;
    const isTypingEl = (el) => !!(el && ((el.closest && el.closest('input, textarea, select, [contenteditable="true"]')) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable));
    if (isTypingEl(ev.target) || isTypingEl(document.activeElement)) return;
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (ev.code === 'Space' || ev.key === ' ') {
      ev.preventDefault();
      if (!questSession.flipped) flipQuestCard();
      return;
    }
    if (!questSession.flipped) return;
    if (ev.key === '1') { ev.preventDefault(); gradeQuestCard('good'); }
    else if (ev.key === '2') { ev.preventDefault(); gradeQuestCard('mid'); }
    else if (ev.key === '3') { ev.preventDefault(); gradeQuestCard('bad'); }
  });

  document.addEventListener('toggle', (ev) => {
    if (ev.target && ev.target.tagName === 'DETAILS' && ev.target.open) typeset(ev.target);
  }, true);

  /* ---------------- 路由事件、折叠会话持久化与启动 ---------------- */
  function loadFoldSession() {
    try {
      const raw = sessionStorage.getItem(FOLD_SESSION_KEY);
      if (!raw) return;
      const o = JSON.parse(raw);
      if (o.ext) ui.ext = o.ext;
      if (o.res) ui.res = o.res;
      if (o.weak) ui.weak = o.weak;
      if (o.booksOpen) { ui.books.open = o.booksOpen; ui.books.inited = true; }
      if (o.growthFold) ui.growthFold = o.growthFold;
    } catch (e) { /* ignore */ }
  }

  function saveFoldSession() {
    try {
      sessionStorage.setItem(FOLD_SESSION_KEY, JSON.stringify({
        ext: ui.ext, res: ui.res, weak: ui.weak, booksOpen: ui.books.open, growthFold: ui.growthFold
      }));
    } catch (e) { /* ignore */ }
  }

  function dirFromState(ev) {
    const st = ev && ev.state;
    if (st && typeof st.kbIdx === 'number') {
      if (st.kbIdx < histIdx) return 'back';
      if (st.kbIdx > histIdx) return 'forward';
      return 'none';
    }
    return 'back';
  }

  let justPoppedHash = null;
  let justPoppedTimer = 0;
  function onPopOrHash(ev) {
    const curHash = location.hash || '#/';
    if (ev.type === 'popstate') {
      justPoppedHash = curHash;
      clearTimeout(justPoppedTimer);
      justPoppedTimer = setTimeout(() => { justPoppedHash = null; }, 500);
    } else if (ev.type === 'hashchange') {
      if (curHash === lastRenderedHash) return;
      if (justPoppedHash && justPoppedHash === curHash) { justPoppedHash = null; return; }
      justPoppedHash = null;
    }
    let dir = dirFromState({ state: (history && history.state) || (ev && ev.state) });
    if (dir === 'none') dir = ev && ev.type === 'popstate' ? 'none' : 'back';
    if (ev.state && typeof ev.state.kbIdx === 'number') histIdx = ev.state.kbIdx;
    else if (history.state && typeof history.state.kbIdx === 'number') histIdx = history.state.kbIdx;
    handleRouteChange({ dir: dir === 'none' ? 'back' : dir, fromPop: true });
  }

  let pomTimerInt = null;
  let lastDayKey = '';
  function startBackgroundTimers() {
    lastDayKey = todayStr();
    if (pomTimerInt) clearInterval(pomTimerInt);
    pomTimerInt = setInterval(() => {
      const nowDay = todayStr();
      if (nowDay !== lastDayKey) {
        lastDayKey = nowDay;
        ensureDailyRollover();
        if (parseHash().path === '/') rerenderKeepScroll();
      }
      const p = growth.pomodoro;
      if (p && p.running) {
        renderPomClockInPlace();
        if (pomRemainMs() <= 0) {
          finishPomodoro(true);
        }
      }
    }, 500);
  }

  /* 测试与本地调试只读/自检钩子（不参与 UI） */
  window.__kb = {
    get growth() { return growth; },
    get state() { return state; },
    get ui() { return ui; },
    get quest() { return questSession; },
    todayStr: todayStr,
    parseHash: parseHash,
    checkBadges: checkBadges,
    ensureDailyRollover: ensureDailyRollover,
    ensureDailyPlan: ensureDailyPlan,
    todayQuestStats: todayQuestStats,
    checkGoalAwards: checkGoalAwards,
    completeDailyCheckin: completeDailyCheckin,
    applyBreakPenalty: applyBreakPenalty,
    resolveMakeup: resolveMakeup,
    awardCardPoints: awardCardPoints,
    revokeCardPoints: revokeCardPoints,
    buildArchiveObj: buildArchiveObj,
    getEffectivePersonal: getEffectivePersonal,
    applyLocalPersonal: applyLocalPersonal,
    entriesList: () => ENTRIES.map(e => e.id),
    mapVisibleIds: (key) => { const out = []; (function w(n) { out.push(n.id); if (n.expanded) (n.children || []).forEach(w); })(buildMapRootByKey(key)); return out; }
  };

  function init() {
    ui.growthFold = ui.growthFold || {};
    ui.revFold = ui.revFold || {};
    try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) { /* ignore */ }

    // history 序号用于判断前进/后退方向
    if (history.state && typeof history.state.kbIdx === 'number') histIdx = history.state.kbIdx;
    else {
      histIdx = 0;
      try { history.replaceState({ kbIdx: histIdx, kbScroll: window.scrollY || 0 }, '', location.href); } catch (e) { /* ignore */ }
    }

    readPersonalOverride();
    loadFoldSession();
    applySkin();
    ensureDailyRollover();
    loadLocalPersonalScript().then((loaded) => {
      if (loaded && uiCurrentHasPersonalPh) rerenderKeepScroll();
    });

    window.addEventListener('popstate', onPopOrHash);
    window.addEventListener('hashchange', onPopOrHash);
    window.addEventListener('beforeunload', saveCurrentScroll);
    let scrollThrottleTimer = 0;
    window.addEventListener('scroll', () => {
      if (scrollThrottleTimer) return;
      scrollThrottleTimer = setTimeout(() => { scrollThrottleTimer = 0; saveCurrentScroll(); }, 180);
    }, { passive: true });
    window.addEventListener('resize', () => {
      $$('.map-svg').forEach((svg) => {
        const vb = readSvgCamera(svg);
        if (vb) setSvgCamera(svg, vb);
      });
    });
    document.addEventListener('visibilitychange', () => {
      const p = growth.pomodoro;
      if (!p || !p.running) return;
      if (document.hidden) {
        if (!p.leftTab) { p.leftTab = true; saveGrowth(); }
        const el = $('[data-pomo-lefttab]');
        if (el) el.hidden = false;
      } else if (pomRemainMs() <= 0) {
        finishPomodoro(true);
      }
    });

    render({ transition: null, keepScroll: false });
    startBackgroundTimers();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();