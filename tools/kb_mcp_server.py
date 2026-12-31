#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/kb_mcp_server.py — 个人知识库本地 MCP 服务器（纯标准库，零第三方依赖）

通过 STDIO（标准输入输出）与豆包、TeleAgent、WorkBuddy 等支持 MCP 的客户端通信。
通信规范：JSON-RPC 2.0，每行一条完整 JSON 消息，stdout 只输出协议报文，日志只写 stderr。

7 个工具：
  1. kb_search        搜索学习卡片
  2. kb_read          读取学习卡片完整原文
  3. kb_weak_points   汇总薄弱知识点
  4. kb_due_reviews   按艾宾浩斯 1/2/4/7/15/30 天间隔推算到期复习
  5. kb_get_protocol  获取知识库入库协议 AI_PROTOCOL.md 与 AGENTS.md
  6. kb_get_study_rules 获取本地同步的学习规则镜像（如 doubao-study-rules.md）
  7. kb_create_entry  在 content/ 下新增学习卡片（绝不覆盖，严格隐私与格式校验）
"""

import datetime as _dt
import json
import os
import re
import sys
from pathlib import Path

SERVER_NAME = "kb-knowledge"
SERVER_VERSION = "1.0.0"
SUPPORTED_PROTOCOLS = ("2024-11-05", "2025-03-26", "2025-06-18")
DEFAULT_PROTOCOL = "2024-11-05"

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = (REPO_ROOT / "content").resolve()
SYNC_CENTER = (REPO_ROOT.parent / "AI同步中心").resolve()

VALID_TYPES = ("题目", "知识卡", "笔记", "实验记录", "项目")
VALID_STATUS = ("未掌握", "复习中", "已掌握")
REQUIRED_FM = ("id", "title", "type", "domain", "subject", "chapter",
               "tags", "source", "date", "images", "status")
TYPE_PREFIX = {"题目": "m", "知识卡": "k", "笔记": "n", "实验记录": "e", "项目": "p"}
EBBINGHAUS_INTERVALS = (1, 2, 4, 7, 15, 30)

SUBJECT_SLUG_MAP = {
    "高等数学": "gaoshu", "数学分析": "shufen", "线性代数": "xiandai",
    "概率论与数理统计": "gailv", "概率论": "gailv", "考研数学": "gaoshu",
    "高频电子线路": "gaopin", "高频电子": "gaopin", "自动控制原理": "zidong",
    "自动控制": "zidong", "模拟电子技术": "moding", "模拟电路": "moding",
    "数字电子技术": "shuzi", "数字电路": "shuzi", "微机原理与接口技术": "weiji",
    "微机原理": "weiji", "嵌入式系统": "qianru", "数字信号处理": "dsp",
    "信号与系统": "xinhao", "通信原理": "tongxin", "电路": "dianlu",
    "大学物理": "wuli", "高中物理": "wuli", "初中数学": "chusan", "物理": "wuli",
    "英语": "english", "考研英语": "english", "政治": "zhengzhi", "考研政治": "zhengzhi",
    "FPGA": "fpga", "单片机": "mcu", "STM32": "stm32", "C语言": "clang",
}

SUBJECT_ALIAS = {
    "考研数学": ["高等数学", "线性代数", "概率论", "概率论与数理统计", "考研数学"],
    "高数": ["高等数学"], "线代": ["线性代数"], "概率": ["概率论", "概率论与数理统计"],
    "高频": ["高频电子线路"], "自控": ["自动控制原理"], "模电": ["模拟电子技术"],
    "数电": ["数字电子技术"], "微机": ["微机原理与接口技术", "微机原理"],
}

TEMPLATE_WEAK_PLACEHOLDER = "自测时卡壳的地方可补充记录在这里"

SECRET_PATTERNS = [
    re.compile(r"sk-[A-Za-z0-9_-]{16,}"),
    re.compile(r"AKLT[A-Za-z0-9_-]{12,}"),
    re.compile(r"(?i)api[_-]?key\s*[:=]\s*['\"]?[A-Za-z0-9_-]{16,}"),
    re.compile(r"(?i)password\s*[:=]\s*['\"]?[^\s'\"]{6,}"),
]

FM_LINE_RE = re.compile(r"^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.*)$")
WEAK_SEC_RE = re.compile(r"(?ms)^##\s*薄弱点\s*\n(.*?)(?=^##\s|\Z)")
STEM_SEC_RE = re.compile(r"(?ms)^##\s*题干\s*\n(.*?)(?=^##\s|\Z)")


def log_err(msg: str) -> None:
    try:
        sys.stderr.write(f"[{SERVER_NAME}] {msg}\n")
        sys.stderr.flush()
    except Exception:
        pass


def parse_fm(raw: str):
    raw = raw.replace("\r\n", "\n").replace("\r", "\n")
    m = re.match(r"(?s)^---\n(.*?)\n---\n?(.*)$", raw)
    if not m:
        return {}, raw.strip()
    meta = {}
    for line in m.group(1).split("\n"):
        t = line.strip()
        if not t or t.startswith("#"):
            continue
        mm = FM_LINE_RE.match(t)
        if not mm:
            continue
        key, val = mm.group(1), mm.group(2).strip()
        if len(val) >= 2 and val.startswith("[") and val.endswith("]"):
            inner = val[1:-1].strip()
            items = []
            if inner:
                for it in inner.split(","):
                    s = it.strip().strip('"').strip("'").strip()
                    if s:
                        items.append(s)
            meta[key] = items
        else:
            meta[key] = val.strip('"').strip("'").strip()
    return meta, m.group(2).strip()


def extract_weaknesses(body: str):
    out = []
    wm = WEAK_SEC_RE.search(body)
    if wm:
        for ln in wm.group(1).split("\n"):
            m = re.match(r"^\s*[-*]\s+(.+)$", ln)
            if m:
                w = re.sub(r"\*\*|`", "", m.group(1))
                w = re.sub(r"\s+", " ", w).strip()
                if w and w != TEMPLATE_WEAK_PLACEHOLDER and w not in out:
                    out.append(w)
    return out


def make_summary(body: str, limit: int = 96) -> str:
    sm = STEM_SEC_RE.search(body)
    src = sm.group(1) if sm else body
    plain = re.sub(r"(?s)<details>.*?</details>", " ", src)
    plain = re.sub(r"(?s)\$\$.*?\$\$", " ", plain)
    plain = re.sub(r"\$[^$\n]*\$", " ", plain)
    plain = re.sub(r"(?s)<[^>]+>", " ", plain)
    plain = re.sub(r"[#>*`_~\[\]\(\)!]", " ", plain)
    plain = re.sub(r"\s+", " ", plain).strip()
    return plain[:limit] + ("…" if len(plain) > limit else "")


def iter_entries():
    if not CONTENT_DIR.is_dir():
        return
    for f in sorted(CONTENT_DIR.rglob("*.md")):
        try:
            raw = f.read_text(encoding="utf-8-sig")
        except Exception:
            continue
        meta, body = parse_fm(raw)
        rel = f.relative_to(REPO_ROOT).as_posix()
        yield {
            "file": f, "path": rel, "meta": meta, "body": body,
            "id": str(meta.get("id", "")), "title": str(meta.get("title", f.stem)),
            "type": str(meta.get("type", "")), "domain": str(meta.get("domain", "")),
            "subject": str(meta.get("subject", meta.get("domain", ""))),
            "chapter": str(meta.get("chapter", "")), "date": str(meta.get("date", "")),
            "status": str(meta.get("status", "")),
            "tags": meta.get("tags", []) if isinstance(meta.get("tags", []), list) else [str(meta.get("tags"))],
        }


def brief_item(e):
    return {
        "id": e["id"], "title": e["title"], "type": e["type"],
        "domain": e["domain"], "subject": e["subject"], "chapter": e["chapter"],
        "tags": e["tags"], "status": e["status"], "date": e["date"],
        "path": e["path"], "summary": make_summary(e["body"]),
        "weaknesses": extract_weaknesses(e["body"])[:3],
    }


def subject_match(e, subject: str) -> bool:
    if not subject:
        return True
    q = subject.strip()
    hay = f"{e['subject']} {e['domain']}"
    if q in hay:
        return True
    for alias, targets in SUBJECT_ALIAS.items():
        if q == alias or q == alias.lower():
            return any(t in hay for t in targets)
    return False


def load_private_needles():
    cfg = REPO_ROOT / "tools" / "local-personal.json"
    needles = []
    if cfg.is_file():
        try:
            data = json.loads(cfg.read_text(encoding="utf-8"))
            vals = [data.get("name"), data.get("studentId")] + list(data.get("extraPrivateStrings") or [])
            for v in vals:
                s = str(v or "").strip()
                if len(s) >= 2 and s not in needles:
                    needles.append(s)
        except Exception as ex:
            log_err(f"读取本地私密词配置失败（仅警告）：{ex}")
    return needles


def find_privacy_hits(text: str):
    hits = []
    for n in load_private_needles():
        if n in text:
            hits.append("个人私密信息（已自动隐藏具体词）")
            break
    for pat in SECRET_PATTERNS:
        if pat.search(text):
            hits.append("疑似密钥或密码字段（sk-/API Key/Password 等）")
            break
    return hits


def clean_scalar(val: str) -> str:
    s = re.sub(r"[\r\n]+", " ", str(val or "")).strip()
    s = s.replace('"', "“").replace("\x00", "")
    return s


def quote_scalar(val: str) -> str:
    s = clean_scalar(val)
    if not s:
        return '""'
    return f'"{s}"'


def format_list(vals) -> str:
    if isinstance(vals, str):
        vals = [v.strip() for v in vals.split(",") if v.strip()]
    cleaned = []
    for v in vals or []:
        s = clean_scalar(v).replace(",", "，").replace("[", "（").replace("]", "）")
        if s and s not in cleaned:
            cleaned.append(s)
    return "[" + ", ".join(cleaned) + "]"


# --------------------------- 7 个工具实现 ---------------------------

def tool_kb_search(args):
    query = str(args.get("query") or "").strip().lower()
    subject = str(args.get("subject") or "").strip()
    chapter = str(args.get("chapter") or "").strip()
    typ = str(args.get("type") or "").strip()
    try:
        limit = max(1, min(int(args.get("limit") or 10), 50))
    except Exception:
        limit = 10
    terms = [t for t in re.split(r"\s+", query) if t]
    results = []
    for e in iter_entries():
        if typ and e["type"] != typ:
            continue
        if not subject_match(e, subject):
            continue
        if chapter and chapter not in e["chapter"]:
            continue
        hay = f"{e['title']} {e['subject']} {e['chapter']} {' '.join(e['tags'])} {e['body']}".lower()
        if terms and not all(t in hay for t in terms):
            continue
        score = 0
        if query:
            if query in e["title"].lower():
                score += 20
            if any(query in str(t).lower() for t in e["tags"]):
                score += 10
            score += min(hay.count(query), 8)
        results.append((score, e))
    # 同分按日期新的在前（Python sort 稳定，先排次级键再排主键）
    results.sort(key=lambda x: x[1]["date"] or "", reverse=True)
    results.sort(key=lambda x: -x[0])
    items = [brief_item(e) for _, e in results[:limit]]
    return {"total_matched": len(results), "returned": len(items), "items": items}


def tool_kb_read(args):
    key = str(args.get("entry_id") or args.get("id") or "").strip()
    if not key:
        return {"error": "请提供 entry_id（学习卡片 id、标题或文件名）"}
    all_e = list(iter_entries())
    exact = [e for e in all_e if e["id"].lower() == key.lower()]
    if not exact:
        exact = [e for e in all_e if e["title"] == key or e["path"].lower().endswith(key.lower())]
    if not exact:
        exact = [e for e in all_e if key.lower() in e["title"].lower()]
    if not exact:
        return {"error": f"没有找到与「{key}」匹配的学习卡片", "hint": "可先用 kb_search 搜索关键词"}
    if len(exact) > 1 and not any(e["id"].lower() == key.lower() for e in exact):
        return {"message": f"找到 {len(exact)} 张相关卡片，请用 id 指定其中一张", "candidates": [brief_item(e) for e in exact[:10]]}
    e = exact[0]
    return {
        "id": e["id"], "path": e["path"],
        "frontmatter": e["meta"],
        "markdown": e["body"],
        "note": "以上为卡片完整 Markdown 正文（含题干、解析、薄弱点、举一反三）",
    }


def tool_kb_weak_points(args):
    subject = str(args.get("subject") or "").strip()
    try:
        limit = max(1, min(int(args.get("limit") or 60), 200))
    except Exception:
        limit = 60
    groups = {}
    for e in iter_entries():
        if not subject_match(e, subject):
            continue
        ws = extract_weaknesses(e["body"])
        if not ws:
            continue
        subj = e["subject"] or e["domain"] or "未分类"
        g = groups.setdefault(subj, {})
        for w in ws:
            item = g.setdefault(w, {"point": w, "count": 0, "entries": []})
            item["count"] += 1
            if len(item["entries"]) < 5:
                item["entries"].append({"id": e["id"], "title": e["title"], "chapter": e["chapter"]})
    out_groups = []
    for subj in sorted(groups.keys()):
        pts = sorted(groups[subj].values(), key=lambda x: -x["count"])[:limit]
        out_groups.append({"subject": subj, "weak_count": len(groups[subj]), "top_points": pts})
    return {"scope": subject or "全部科目", "groups": out_groups,
            "note": "来源为各学习卡片正文「## 薄弱点」小节，与网站薄弱点统计口径一致"}


def tool_kb_due_reviews(args):
    today = _dt.date.today()
    due = []
    for e in iter_entries():
        try:
            d = _dt.date.fromisoformat(e["date"])
        except Exception:
            continue
        days = (today - d).days
        if days < 1:
            continue
        # 找到当前所处复习阶段：小于等于 days 的最大间隔
        stage = 0
        interval = None
        for iv in EBBINGHAUS_INTERVALS:
            if days >= iv:
                interval = iv
        if interval is None:
            continue
        overdue = days - interval
        # 超过 30 天仍作为阶段 6 巩固复习提醒，标记为长期未复习
        stage_idx = EBBINGHAUS_INTERVALS.index(interval) + 1
        due.append({
            "id": e["id"], "title": e["title"], "subject": e["subject"],
            "chapter": e["chapter"], "status": e["status"], "date": e["date"],
            "days_since": days, "stage": f"第 {stage_idx}/6 次复习",
            "interval_days": interval, "overdue_days": overdue,
            "path": e["path"],
        })
    due.sort(key=lambda x: (-x["overdue_days"], x["status"] == "已掌握"))
    return {
        "today": today.isoformat(),
        "rule": "艾宾浩斯间隔 1 / 2 / 4 / 7 / 15 / 30 天",
        "note": "说明：本工具按录入日期与艾宾浩斯间隔推算（不读取网页浏览器内 localStorage 的打卡勾选状态），精确打卡状态以网站首页「今日待复习」为准。",
        "count": len(due),
        "items": due[:40],
    }


def tool_kb_get_protocol(_args):
    out = []
    for name in ("AI_PROTOCOL.md", "AGENTS.md"):
        p = REPO_ROOT / name
        if p.is_file():
            out.append(f"===== {name} =====\n\n" + p.read_text(encoding="utf-8-sig"))
    if not out:
        return {"error": "未找到 AI_PROTOCOL.md / AGENTS.md"}
    return {"text": "\n\n".join(out)}


def tool_kb_get_study_rules(_args):
    rules_dir = SYNC_CENTER / "library" / "rules"
    parts = []
    files = []
    if rules_dir.is_dir():
        for p in sorted(rules_dir.rglob("*.md")):
            try:
                txt = p.read_text(encoding="utf-8-sig")
            except Exception:
                continue
            files.append(str(p.relative_to(rules_dir)))
            parts.append(f"===== 规则文件：{p.relative_to(rules_dir).as_posix()} =====\n\n{txt}")
    if not parts:
        proto = (REPO_ROOT / "AI_PROTOCOL.md")
        ptxt = proto.read_text(encoding="utf-8-sig") if proto.is_file() else ""
        m = re.search(r"(?ms)^## 3\. 回答风格.*?(?=^## 4\.)", ptxt)
        style = m.group(0).strip() if m else "先给结论，再给解析；不确定就明说；公式逐步推导。"
        return {
            "source": "fallback-protocol-style",
            "note": "本地同步规则库尚未生成（可双击 启动本地AI助手.bat 或运行 tools/sync_ai_assets.py 生成），当前返回知识库内置回答风格规则。",
            "text": style,
        }
    return {
        "source": str(rules_dir),
        "files": files,
        "note": "以下为本地同步库中的学习与沟通规则，涉及知识库问答、嵌入式教学、答疑讲解时请遵循与用户当前要求不冲突的部分。",
        "text": "\n\n---\n\n".join(parts),
    }


def tool_kb_create_entry(args):
    title = clean_scalar(args.get("title") or "")
    typ = str(args.get("type") or "").strip()
    domain = str(args.get("domain") or "").strip()
    subject = str(args.get("subject") or "").strip()
    chapter = str(args.get("chapter") or "")
    tags = args.get("tags") or []
    source = args.get("source")
    source = "AI 对话整理" if source in (None, "") else str(source)
    body = str(args.get("body") or args.get("content") or "").strip()
    status = str(args.get("status") or "未掌握").strip()
    date_s = str(args.get("date") or _dt.date.today().isoformat()).strip()

    if not title or len(title) > 80:
        return {"isError": True, "error": "title（标题）必填且不超过 80 字"}
    if typ not in VALID_TYPES:
        return {"isError": True, "error": f"type 非法，只能是：{' / '.join(VALID_TYPES)}"}
    if status not in VALID_STATUS:
        return {"isError": True, "error": f"status 非法，只能是：{' / '.join(VALID_STATUS)}"}
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_s):
        return {"isError": True, "error": "date 必须是 YYYY-MM-DD 格式"}
    if not domain or not subject:
        return {"isError": True, "error": "domain（领域，如 考研数学 / 大学课程）与 subject（学科/课程，如 高等数学 / 高频电子线路）必填"}

    # 目录名安全校验：禁止路径穿越与特殊字符
    bad_name_re = re.compile(r'[/\\:*?"<>|\x00-\x1f]')
    for label, val in (("domain", domain), ("subject", subject)):
        if ".." in val or bad_name_re.search(val) or val in (".",):
            return {"isError": True, "error": f"{label} 含非法路径字符，不能包含 / \\ .. 等：{val}"}
        if domain == "大学课程" and label == "domain":
            pass
    # 大学课程规范：domain 为 大学课程 时自动把文件落到 content/大学课程/<subject>/（已满足）
    for ch in "\r\n":
        chapter = chapter.replace(ch, " ")
    chapter = chapter.strip()
    source_clean = clean_scalar(source)

    # 若 body 本身带 frontmatter，剥离后取正文（字段以结构化参数为准，避免拼接出非法双头）
    if body.startswith("---"):
        _m, stripped = parse_fm(body)
        body = stripped
    if not body:
        return {"isError": True, "error": "body（正文 Markdown）不能为空"}

    if typ == "题目":
        missing = [sec for sec in ("题干", "解析", "薄弱点", "举一反三")
                   if not re.search(rf"(?m)^##\s*{re.escape(sec)}\s*$", body)]
        if missing:
            return {
                "isError": True,
                "error": f"type 为「题目」时，正文必须包含二级标题：" + "、".join(f"## {s}" for s in ("题干", "解析", "薄弱点", "举一反三")) + f"；当前缺少：{', '.join('## ' + s for s in missing)}",
                "template": "## 题干\n题目内容……\n\n## 解析\n先给结论，再一步步推。\n\n## 薄弱点\n- 一句话说清卡在哪里\n\n## 举一反三\n### 变式 1：<考点>\n题干……\n\n<details><summary>提示与答案</summary>\n\n答案：……\n\n</details>",
            }

    full_check_text = "\n".join([title, domain, subject, chapter, source_clean, body])
    hits = find_privacy_hits(full_check_text)
    if hits:
        return {"isError": True, "error": "为保护隐私与账号安全，已拦截写入。原因：" + "；".join(hits) + "。请脱敏后再提交。"}

    # 生成全库唯一 id
    existing_ids = set()
    for e in iter_entries():
        if e["id"]:
            existing_ids.add(e["id"])
    prefix = TYPE_PREFIX[typ]
    slug = str(args.get("slug") or "").strip().lower()
    if not re.match(r"^[a-z0-9]{1,20}$", slug):
        slug = SUBJECT_SLUG_MAP.get(subject, SUBJECT_SLUG_MAP.get(domain, "biji"))
    ymd = date_s.replace("-", "")
    seq = 1
    # 扫描已存在的同前缀日期序号
    seq_re = re.compile(rf"^{re.escape(prefix)}-{re.escape(slug)}-{re.escape(ymd)}-(\d+)$", re.I)
    for eid in existing_ids:
        m = seq_re.match(eid)
        if m:
            seq = max(seq, int(m.group(1)) + 1)
    while True:
        new_id = f"{prefix}-{slug}-{ymd}-{seq:03d}"
        if new_id not in existing_ids:
            break
        seq += 1

    target_dir = (CONTENT_DIR / domain / subject).resolve()
    if not target_dir.is_relative_to(CONTENT_DIR):
        return {"isError": True, "error": "目标目录超出 content/ 范围，已拒绝写入"}

    short_title = clean_scalar(title)
    short_title = re.sub(r'[/\\:*?"<>|\s]+', "-", short_title).strip("-")[:36] or new_id
    base_name = f"{date_s}-{short_title}"
    fm_lines = [
        "---",
        f"id: {new_id}",
        f"title: {quote_scalar(title)}",
        f"type: {typ}",
        f"domain: {quote_scalar(domain)}",
        f"subject: {quote_scalar(subject)}",
        f"chapter: {quote_scalar(chapter)}",
        f"tags: {format_list(tags)}",
        f"source: {quote_scalar(source_clean)}",
        f"date: {date_s}",
        "images: []",
        f"status: {status}",
        "---",
        "",
    ]
    text_out = "\n".join(fm_lines) + body.rstrip() + "\n"

    # 二次校验最终落盘文本不含私密信息
    hits2 = find_privacy_hits(text_out)
    if hits2:
        return {"isError": True, "error": "隐私/密钥二次校验未通过，已取消写入：" + "；".join(hits2)}

    target_dir.mkdir(parents=True, exist_ok=True)
    candidate = target_dir / f"{base_name}.md"
    idx = 2
    while True:
        try:
            # 独占模式 'x'：操作系统层面保证绝不覆盖已有文件
            with open(candidate, "x", encoding="utf-8", newline="\n") as fh:
                fh.write(text_out)
            break
        except FileExistsError:
            candidate = target_dir / f"{base_name}-{idx}.md"
            idx += 1
            if idx > 9999:
                return {"isError": True, "error": "同名文件过多，已放弃创建"}

    rel = candidate.relative_to(REPO_ROOT).as_posix()
    return {
        "ok": True,
        "id": new_id,
        "path": rel,
        "message": f"已成功新建学习卡片「{title}」（id: {new_id}），已写入本地文件 {rel}，未覆盖任何已有文件。",
        "next_step": "注意：要让网页列表立即显示新卡片，需在仓库根目录运行 tools/build.ps1 构建；本工具按约定不自动构建、不自动 git push。每累计 10 个问题按协议 §4.1 集中上传。",
    }


TOOLS_SPEC = [
    {
        "name": "kb_search",
        "description": "搜索知识库中的学习卡片（支持关键词、科目、章节、类型筛选），返回卡片 id、标题、摘要与路径。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "query": {"type": "string", "description": "关键词，多个词用空格分隔（如：反函数 单调性）"},
                "subject": {"type": "string", "description": "科目名（如：高等数学、考研数学、高频电子线路）"},
                "chapter": {"type": "string", "description": "章节关键词（可选）"},
                "type": {"type": "string", "enum": list(VALID_TYPES), "description": "学习卡片类型（可选）"},
                "limit": {"type": "integer", "description": "最多返回条数，默认 10，最大 50", "default": 10},
            },
        },
    },
    {
        "name": "kb_read",
        "description": "按卡片 id、标题或文件名读取学习卡片完整 Markdown 原文（含题干、解析、薄弱点、举一反三）。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "entry_id": {"type": "string", "description": "卡片 id（如 k-gaoshu-20261229-001）或标题"},
            },
            "required": ["entry_id"],
        },
    },
    {
        "name": "kb_weak_points",
        "description": "汇总某科目或全部科目的薄弱知识点（来自学习卡片「## 薄弱点」小节）及对应卡片 id。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "subject": {"type": "string", "description": "科目名（留空表示全部科目）"},
                "limit": {"type": "integer", "description": "每科最多返回薄弱点条数，默认 60", "default": 60},
            },
        },
    },
    {
        "name": "kb_due_reviews",
        "description": "按艾宾浩斯 1/2/4/7/15/30 天间隔推算当前需要复习的学习卡片清单（按逾期天数排序）。",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "kb_get_protocol",
        "description": "获取知识库入库协议 AI_PROTOCOL.md 与项目 AGENTS.md 全文。在新建或修改学习卡片前应先阅读本协议。",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "kb_get_study_rules",
        "description": "读取用户已同步的学习与答疑规则镜像（沟通风格、嵌入式教学规则、学习规范等）。回答知识库学习问题时可调用。",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "kb_create_entry",
        "description": "在知识库 content/ 下新增一张学习卡片（绝不覆盖已有文件；自动查重 id 与生成文件名；拦截隐私与密钥）。题目类型正文必须包含 ## 题干、## 解析、## 薄弱点、## 举一反三 四段。",
        "inputSchema": {
            "type": "object",
            "properties": {
                "title": {"type": "string", "description": "学习卡片标题"},
                "type": {"type": "string", "enum": list(VALID_TYPES), "description": "学习卡片类型"},
                "domain": {"type": "string", "description": "领域，如 考研数学、考研英语、大学课程、实验与项目、通用笔记"},
                "subject": {"type": "string", "description": "学科或课程名，如 高等数学、线性代数、高频电子线路、FPGA"},
                "chapter": {"type": "string", "description": "章节或模块名（可留空）", "default": ""},
                "tags": {"type": "array", "items": {"type": "string"}, "description": "标签数组，如 [\"反函数\", \"单调性\"]", "default": []},
                "source": {"type": "string", "description": "来源（默认 AI 对话整理）"},
                "body": {"type": "string", "description": "正文 Markdown（题目类型须含 ## 题干 / ## 解析 / ## 薄弱点 / ## 举一反三）"},
                "status": {"type": "string", "enum": list(VALID_STATUS), "default": "未掌握"},
                "date": {"type": "string", "description": "日期 YYYY-MM-DD，默认今天"},
                "slug": {"type": "string", "description": "可选：id 用的学科拼音小写缩写（如 gaoshu、gaopin），不传按科目自动映射"},
            },
            "required": ["title", "type", "domain", "subject", "body"],
        },
    },
]

TOOL_HANDLERS = {
    "kb_search": tool_kb_search,
    "kb_read": tool_kb_read,
    "kb_weak_points": tool_kb_weak_points,
    "kb_due_reviews": tool_kb_due_reviews,
    "kb_get_protocol": tool_kb_get_protocol,
    "kb_get_study_rules": tool_kb_get_study_rules,
    "kb_create_entry": tool_kb_create_entry,
}


def make_result(req_id, result):
    return {"jsonrpc": "2.0", "id": req_id, "result": result}


def make_error(req_id, code, message):
    return {"jsonrpc": "2.0", "id": req_id, "error": {"code": code, "message": message}}


def handle_message(msg):
    if not isinstance(msg, dict) or msg.get("jsonrpc") != "2.0":
        return None
    method = msg.get("method", "")
    is_notification = ("id" not in msg) or msg.get("id") is None
    req_id = msg.get("id")

    if method.startswith("notifications/"):
        return None

    if method == "initialize":
        params = msg.get("params") or {}
        client_pv = str(params.get("protocolVersion") or "")
        pv = client_pv if client_pv in SUPPORTED_PROTOCOLS else DEFAULT_PROTOCOL
        return make_result(req_id, {
            "protocolVersion": pv,
            "capabilities": {"tools": {"listChanged": False}},
            "serverInfo": {"name": SERVER_NAME, "version": SERVER_VERSION},
            "instructions": (
                "这是用户的个人学习知识库（考研数学、高频电子线路、自动控制原理、模电、数电、微机原理等）。"
                "当用户要求查找错题、知识点、薄弱点、复习计划或整理新知识入库时，优先调用本服务的工具。"
                "新建卡片前建议先调 kb_get_protocol 阅读入库规范；写入遵守知识库批量上传节奏（每 10 个问题集中构建上传）。"
            ),
        })
    if method == "ping":
        return make_result(req_id, {})

    if method == "tools/list":
        return make_result(req_id, {"tools": TOOLS_SPEC})

    if method == "tools/call":
        params = msg.get("params") or {}
        name = params.get("name", "")
        args = params.get("arguments") or {}
        if name not in TOOL_HANDLERS:
            return make_error(req_id, -32602, f"未知工具: {name}")
        try:
            data = TOOL_HANDLERS[name](args)
            is_err = isinstance(data, dict) and bool(data.get("isError"))
            text_payload = json.dumps(data, ensure_ascii=False, indent=2)
            # 协议文档类返回纯文本更易读
            if name in ("kb_get_protocol",) and isinstance(data, dict) and "text" in data and not is_err:
                text_payload = data["text"]
            elif name == "kb_get_study_rules" and isinstance(data, dict) and "text" in data and not is_err:
                text_payload = data["text"]
            return make_result(req_id, {
                "content": [{"type": "text", "text": text_payload}],
                "isError": is_err,
            })
        except Exception as ex:
            log_err(f"工具 {name} 执行异常：{ex!r}")
            return make_result(req_id, {
                "content": [{"type": "text", "text": f"工具执行出错：{ex}"}],
                "isError": True,
            })

    if is_notification:
        return None
    return make_error(req_id, -32601, f"Method not found: {method}")


def main():
    # Windows 下确保 stdio 使用 UTF-8 编解码 JSON，不受系统 GBK 代码页影响
    try:
        sys.stdout.reconfigure(encoding="utf-8", newline="\n")
        sys.stdin.reconfigure(encoding="utf-8", errors="replace")
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

    # 支持两种客户端写法：换行分隔 JSON（主流）以及 Content-Length 头（LSP 风格兼容）
    buf = b""
    stdin_bin = sys.stdin.buffer
    while True:
        try:
            chunk = stdin_bin.readline()
        except Exception as ex:
            log_err(f"读取标准输入异常：{ex}")
            break
        if not chunk:
            break  # EOF，客户端关闭管道，干净退出
        line = chunk.strip()
        if not line:
            continue
        # Content-Length 头模式兼容
        if line.lower().startswith(b"content-length:"):
            try:
                clen = int(line.split(b":", 1)[1].strip())
            except Exception:
                continue
            # 跳过空行
            while True:
                hdr = stdin_bin.readline()
                if not hdr or hdr.strip() == b"":
                    break
            payload = stdin_bin.read(clen)
            if not payload:
                break
        else:
            payload = line

        try:
            msg = json.loads(payload.decode("utf-8"))
        except Exception as ex:
            log_err(f"忽略无法解析的输入：{ex}")
            continue

        # 支持批量数组（少见，但 JSON-RPC 允许）
        msgs = msg if isinstance(msg, list) else [msg]
        out_msgs = []
        for m in msgs:
            try:
                r = handle_message(m)
                if r is not None:
                    out_msgs.append(r)
            except Exception as ex:
                log_err(f"处理消息异常：{ex!r}")
                if isinstance(m, dict) and "id" in m and m["id"] is not None:
                    out_msgs.append(make_error(m["id"], -32603, "Internal error"))
        for r in out_msgs:
            try:
                line_out = json.dumps(r, ensure_ascii=False, separators=(",", ":")) + "\n"
                sys.stdout.write(line_out)
                sys.stdout.flush()
            except BrokenPipeError:
                return


if __name__ == "__main__":
    main()
