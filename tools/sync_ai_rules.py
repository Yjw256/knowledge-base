#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/sync_ai_rules.py — 规则 .md 归档、KB-SYNC 标记块维护、TeleAgent 指纹登记与冲突裁决辅助
所有函数只做本地文件操作，路径动态推导；被 tools/sync_ai_assets.py 调用。
"""

import datetime as _dt
import difflib
import json
import os
import re
import shutil
import sys
import uuid
from pathlib import Path

from sync_ai_lib import (
    KB_SYNC_START, KB_SYNC_END, RULES_DIR, CONFLICTS_DIR, CONFIGS_DIR,
    DOUBAO_STUDY_RULES_MD, REPO_ROOT, SYNC_CENTER, find_stable_python,
    atomic_write_text, write_json, now_ms, skill_files_map, dir_digest,
    move_to_backup, copy_skill_tree, md5_hex,
)


def collect_rules(ta_paths):
    rules_items = []
    for fname in ("AGENTS.md", "AI_PROTOCOL.md"):
        p = REPO_ROOT / fname
        if p.is_file():
            rules_items.append({"source": "doubao", "filename": fname, "text": p.read_text(encoding="utf-8-sig")})
    rules_items.append({"source": "doubao", "filename": "doubao-study-rules.md", "text": DOUBAO_STUDY_RULES_MD})

    agent_md = ta_paths.get("agent_md")
    ref_names = set()
    if agent_md and agent_md.is_file():
        ta_main_text = agent_md.read_text(encoding="utf-8-sig", errors="replace")
        rules_items.append({"source": "teleagent", "filename": "AGENTS.md", "text": ta_main_text})
        cleaned = strip_kb_sync_block(ta_main_text)
        for m in re.finditer(r"([A-Za-z0-9_.\-\u4e00-\u9fa5]+\.md)", cleaned):
            fn = m.group(1)
            if fn.lower() in ("user.md", "memory.md"):
                continue
            ref_names.add(fn)

    found_ref_files = {}
    search_dirs = list(ta_paths.get("search_md_dirs", []))
    for d in search_dirs:
        for fn in list(ref_names):
            cand = d / fn
            if cand.is_file() and cand.name not in found_ref_files and cand.name != "AGENTS.md":
                try:
                    found_ref_files[cand.name] = cand.read_text(encoding="utf-8-sig", errors="replace")
                except Exception:
                    pass
    for extra_name in ("embedded-teaching-rules.md",):
        for d in search_dirs:
            cand = d / extra_name
            if cand.is_file() and cand.name not in found_ref_files:
                try:
                    found_ref_files[cand.name] = cand.read_text(encoding="utf-8-sig", errors="replace")
                except Exception:
                    pass
    for fn, txt in sorted(found_ref_files.items()):
        rules_items.append({"source": "teleagent", "filename": fn, "text": txt})

    dedup = {}
    for r in rules_items:
        dedup[(r["source"], r["filename"])] = r
    return list(dedup.values())


def strip_kb_sync_block(text: str) -> str:
    pat = re.compile(re.escape(KB_SYNC_START) + r".*?" + re.escape(KB_SYNC_END) + r"\n?", re.S)
    return pat.sub("", text)


def build_kb_sync_block() -> str:
    lib_doubao = RULES_DIR / "doubao"
    emb_path = RULES_DIR / "teleagent" / "embedded-teaching-rules.md"
    lines = [
        KB_SYNC_START,
        "## 个人知识库与学习规则同步（由 AI 自动维护，勿手改标记块内文字）",
        "- 涉及知识库读写、学习卡片入库或答疑讲解风格时，按需阅读以下规则原文，或调用本地 MCP `kb-knowledge` 的 `kb_get_protocol` / `kb_get_study_rules` 工具：",
        f"  - 豆包学习规则镜像：`{(lib_doubao / 'doubao-study-rules.md').as_posix()}`",
        f"  - 知识库项目规则指针副本：`{(lib_doubao / 'AGENTS.md').as_posix()}`（操作仓库时请直接读知识库仓库根目录的同名原文件）",
        f"  - 知识库协议副本：`{(lib_doubao / 'AI_PROTOCOL.md').as_posix()}`（操作知识库时以仓库内最新 AI_PROTOCOL.md 原文为准）",
        f"  - 嵌入式与课程教学规则：`{emb_path.as_posix()}`",
        KB_SYNC_END,
    ]
    return "\n".join(lines)


def upsert_kb_sync_block(agent_md_text: str) -> str:
    block = build_kb_sync_block()
    pat = re.compile(re.escape(KB_SYNC_START) + r".*?" + re.escape(KB_SYNC_END), re.S)
    if pat.search(agent_md_text):
        return pat.sub(lambda _: block, agent_md_text, count=1)
    return agent_md_text.rstrip() + "\n\n" + block + "\n"


def compute_fingerprint(skill_dir: Path) -> str:
    """已实测验证格式：<文件数>|<文件总字节数>|<SKILL.md的MD5>。"""
    files = []
    for root, dirs, fns in os.walk(str(skill_dir)):
        dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
        for fn in fns:
            if fn.endswith(".pyc") or fn in ("__pycache__", ".DS_Store", "Thumbs.db"):
                continue
            files.append(Path(root) / fn)
    total_b = sum(p.stat().st_size for p in files)
    skill_md5 = md5_hex((skill_dir / "SKILL.md").read_bytes())
    return f"{len(files)}|{total_b}|{skill_md5}"


def load_user_meta_file(ta_paths):
    primary = None
    for p in ta_paths.get("meta_paths", []):
        if p.is_file() and "users" in p.parts:
            primary = p
            break
    if primary is None:
        return None, {}
    try:
        data = json.loads(primary.read_text(encoding="utf-8"))
        return primary, (data if isinstance(data, dict) else {})
    except Exception:
        return primary, {}


def update_teleagent_metadata(ta_paths, backup_dir: Path, touched_skill_dirs: dict, report: dict):
    meta_file, data = load_user_meta_file(ta_paths)
    if meta_file is None or not touched_skill_dirs:
        return
    changed = False
    for name, sk_dir in sorted(touched_skill_dirs.items()):
        sk_md = sk_dir / "SKILL.md"
        if not sk_md.is_file():
            continue
        try:
            norm_target = os.path.normcase(str(sk_md.resolve()))
        except Exception:
            norm_target = os.path.normcase(str(sk_md))
        exist_key = None
        for k, v in data.items():
            if not isinstance(v, dict):
                continue
            loc = str(v.get("location") or "")
            try:
                if loc and os.path.normcase(str(Path(loc).resolve())) == norm_target:
                    exist_key = k
                    break
            except Exception:
                pass
        new_fp = compute_fingerprint(sk_dir)
        if exist_key:
            entry = dict(data[exist_key])
            if entry.get("fingerprint") != new_fp or entry.get("reviewStatus") != "clean":
                entry["fingerprint"] = new_fp
                entry["reviewStatus"] = "clean"
                entry["updatedAt"] = now_ms()
                data[exist_key] = entry
                changed = True
                report["metadata_updated"].append(name)
        else:
            ts = now_ms()
            data[name] = {
                "addedAt": ts,
                "location": str(sk_md),
                "fingerprint": new_fp,
                "reviewStatus": "clean",
                "skillAuthorType": "personal",
                "skill_id": f"local:{uuid.uuid4()}",
                "source": "import",
                "updatedAt": ts,
            }
            changed = True
            report["metadata_registered"].append(name)

    if changed:
        bpath = backup_dir / "metadata-backup" / meta_file.name
        bpath.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(meta_file, bpath)
        write_json(meta_file, data)


def load_resolutions() -> dict:
    p = SYNC_CENTER / "conflict-resolutions.json"
    if p.is_file():
        try:
            d = json.loads(p.read_text(encoding="utf-8"))
            return d if isinstance(d, dict) else {}
        except Exception:
            return {}
    return {}


def save_resolutions(res: dict) -> None:
    write_json(SYNC_CENTER / "conflict-resolutions.json", res)


def preview_lines(skill_md: Path, n: int = 16):
    try:
        return skill_md.read_text(encoding="utf-8", errors="replace").splitlines()[:n]
    except Exception:
        return []


def diff_summary(dir_a: Path, dir_b: Path):
    try:
        a = (dir_a / "SKILL.md").read_text(encoding="utf-8", errors="replace").splitlines()
        b = (dir_b / "SKILL.md").read_text(encoding="utf-8", errors="replace").splitlines()
        diff = list(difflib.unified_diff(a, b, lineterm="", n=0))
        added = sum(1 for x in diff if x.startswith("+") and not x.startswith("+++"))
        removed = sum(1 for x in diff if x.startswith("-") and not x.startswith("---"))
        return added, removed
    except Exception:
        return 0, 0


def dir_total_bytes(files_map, skill_dir: Path):
    total = 0
    for rel in files_map:
        try:
            total += (skill_dir / rel).stat().st_size
        except Exception:
            pass
    return total


def dir_mtime_str(skill_dir: Path) -> str:
    try:
        ts = max(p.stat().st_mtime for p in skill_dir.rglob("*") if p.is_file())
        return _dt.datetime.fromtimestamp(ts).strftime("%Y-%m-%d %H:%M")
    except Exception:
        return ""


def stage_conflict_to_library(name: str, db_dir: Path, ta_dir: Path):
    cdir = CONFLICTS_DIR / name
    for sub, src in (("from-doubao", db_dir), ("from-teleagent", ta_dir)):
        dst = cdir / sub
        if dst.exists():
            shutil.rmtree(dst, ignore_errors=True)
        for root, dirs, files in os.walk(str(src)):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
            target_root = dst / Path(root).relative_to(src)
            target_root.mkdir(parents=True, exist_ok=True)
            for fn in files:
                if fn.endswith(".pyc") or fn in (".DS_Store", "Thumbs.db"):
                    continue
                shutil.copy2(Path(root) / fn, target_root / fn)


def resolve_one_conflict(name: str, decision: str, db_skills_root: Path, ta_skills_root: Path, ta_paths, backup_dir: Path, report: dict, resolutions: dict):
    # 防目录穿越
    if "/" in name or "\\" in name or ".." in name or not name.strip():
        report.setdefault("errors", []).append(f"非法技能名，拒绝裁决：{name}")
        return
    cdir = CONFLICTS_DIR / name
    if decision == "keep":
        db_d, ta_d = db_skills_root / name, ta_skills_root / name
        resolutions[name] = {
            "decision": "keep",
            "doubao_digest": dir_digest(skill_files_map(db_d)) if db_d.is_dir() else None,
            "teleagent_digest": dir_digest(skill_files_map(ta_d)) if ta_d.is_dir() else None,
            "resolved_at": _dt.datetime.now().isoformat(timespec="seconds"),
        }
        save_resolutions(resolutions)
        report["resolved_keep"].append(name)
        return

    if decision == "doubao":
        src_cached = cdir / "from-doubao"
        if not src_cached.is_dir():
            src_cached = db_skills_root / name
        dst_root = ta_skills_root
    elif decision == "teleagent":
        src_cached = cdir / "from-teleagent"
        if not src_cached.is_dir():
            src_cached = ta_skills_root / name
        dst_root = db_skills_root
    else:
        raise ValueError(f"不支持的裁决选项：{decision}")

    if not (src_cached / "SKILL.md").is_file():
        report.setdefault("errors", []).append(f"冲突裁决失败：找不到 {name} 的源文件（{decision}）")
        return

    dst_dir = dst_root / name
    if dst_dir.exists():
        side_label = "teleagent" if dst_root == ta_skills_root else "doubao"
        move_to_backup(dst_dir, backup_dir, f"overwritten/{side_label}/skills/{name}")
    copy_skill_tree(src_cached, dst_dir)

    if decision == "doubao":
        update_teleagent_metadata(ta_paths, backup_dir, {name: dst_dir}, report)
    if cdir.exists():
        shutil.rmtree(cdir, ignore_errors=True)
    resolutions.pop(name, None)
    save_resolutions(resolutions)
    report["conflicts_resolved"].append({"skill": name, "adopted": decision})


def write_mcp_configs() -> dict:
    CONFIGS_DIR.mkdir(parents=True, exist_ok=True)
    server_path = (REPO_ROOT / "tools" / "kb_mcp_server.py").resolve()
    entry = {
        "command": find_stable_python(),
        "args": [str(server_path)],
    }
    mcp_servers = {"kb-knowledge": entry}
    write_json(CONFIGS_DIR / "mcpServers-all.json", {"mcpServers": mcp_servers})
    write_json(CONFIGS_DIR / "teleagent-mcp.json", {"mcpServers": mcp_servers})
    write_json(CONFIGS_DIR / "workbuddy-mcp.json", {"mcpServers": mcp_servers})
    write_json(CONFIGS_DIR / "mcp-servers-info.json", {
        "server_name": "kb-knowledge",
        "transport": "stdio",
        "command": entry["command"],
        "args": entry["args"],
        "teleagent_import_json": str(CONFIGS_DIR / "teleagent-mcp.json"),
        "note": "配置本身不含任何密钥；路径由本机脚本运行时生成。",
    })
    return mcp_servers
