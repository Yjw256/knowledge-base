import time
import threading
#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/kb_bridge_lib.py — 本地桥接小助手的配置管理、安全锁、资源白名单读取与 MCP 辅助
所有路径运行时动态推导；配置（含 API Key 与配对码）只存在仓库外的 AI同步中心/bridge-config.json，绝不进 git。
"""

import io
import json
import os
import re
import secrets
import shutil
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SYNC_CENTER = (REPO_ROOT.parent / "AI同步中心").resolve()
CONFIG_PATH_DEFAULT = SYNC_CENTER / "bridge-config.json"
DEFAULT_BASE_URL = "https://ark.cn-beijing.volces.com/api/v3"

ALLOWED_ORIGIN_EXACT = {"https://yjw256.github.io"}
ALLOWED_ORIGIN_RE = re.compile(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?$", re.I)

SAFE_SKILL_NAME_RE = re.compile(r"^[A-Za-z0-9_\-\.\u4e00-\u9fa5]{1,80}$")
SAFE_SOURCE_RE = re.compile(r"^(doubao|teleagent)$")


def atomic_write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp-{os.getpid()}-{secrets.token_hex(3)}")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    os.replace(tmp, path)


def load_or_create_config(config_path: Path = None) -> dict:
    path = Path(config_path) if config_path else Path(os.environ.get("KB_BRIDGE_CONFIG", str(CONFIG_PATH_DEFAULT)))
    path = path.resolve()
    # 绝不允许把密钥配置写到 Git 跟踪的 docs/ 或 content/ 下
    if path.is_relative_to((REPO_ROOT / "docs").resolve()) or path.is_relative_to((REPO_ROOT / "content").resolve()):
        raise RuntimeError("桥接配置不能放在 docs/ 或 content/ 目录下（防止密钥泄露）")
    cfg = {
        "pair_token": "",
        "api_key": "",
        "base_url": DEFAULT_BASE_URL,
        "model": "",
        "mock_upstream_url": "",
    }
    if path.is_file():
        try:
            loaded = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                cfg.update(loaded)
        except Exception:
            pass
    if not cfg.get("pair_token"):
        cfg["pair_token"] = secrets.token_urlsafe(24)
        atomic_write_json(path, cfg)
    else:
        # 确保默认字段齐全且文件存在
        atomic_write_json(path, cfg)
    cfg["_config_path"] = str(path)
    return cfg


def save_config(cfg: dict) -> None:
    p = Path(cfg["_config_path"])
    clean = {k: v for k, v in cfg.items() if not k.startswith("_")}
    atomic_write_json(p, clean)


def is_origin_allowed(origin: str) -> bool:
    if not origin:
        return True  # 非浏览器请求（curl/脚本）由 Bearer token 把关
    if origin == "null":
        # file:// 本地打开时 Origin 为 null，只有后续接口校验正确配对码才放行
        return True
    if origin in ALLOWED_ORIGIN_EXACT:
        return True
    return bool(ALLOWED_ORIGIN_RE.match(origin))


def mask_api_key(key: str) -> str:
    if not key:
        return ""
    if len(key) <= 6:
        return "******"
    return "****" + key[-4:]


def public_api_config(cfg: dict) -> dict:
    key = str(cfg.get("api_key") or "")
    return {
        "has_api_key": bool(key),
        "api_key_masked": mask_api_key(key),
        "base_url": cfg.get("base_url") or DEFAULT_BASE_URL,
        "model": cfg.get("model") or "",
    }


def valid_base_url(u: str, allow_local_http: bool = True) -> bool:
    u = str(u or "").strip()
    if u.startswith("https://"):
        return True
    if allow_local_http and re.match(r"^http://(127\.0\.0\.1|localhost)(:\d+)?(/|$)", u, re.I):
        return True
    return False


def mcp_entry_info() -> dict:
    from sync_ai_lib import find_stable_python
    server_py = (REPO_ROOT / "tools" / "kb_mcp_server.py").resolve()
    py_exe = find_stable_python()
    return {
        "server_name": "kb-knowledge",
        "transport": "stdio",
        "command": py_exe,
        "args": [str(server_py)],
        "json_config": {"mcpServers": {"kb-knowledge": {
            "command": py_exe,
            "args": [str(server_py)],
        }}},
    }


_ASSETS_CACHE = {"at": 0.0, "items": None}
_ASSETS_LOCK = threading.Lock()


def invalidate_ai_assets_cache():
    with _ASSETS_LOCK:
        _ASSETS_CACHE["at"] = 0.0
        _ASSETS_CACHE["items"] = None


def list_ai_assets() -> list:
    """列出规则 .md 与技能卡片，返回安全标识 rel（文件读取时按字典 key 查找，不拼任意路径）。"""
    with _ASSETS_LOCK:
        now = time.time()
        if _ASSETS_CACHE["items"] is not None and (now - _ASSETS_CACHE["at"]) < 30.0:
            return list(_ASSETS_CACHE["items"])
    # 延迟导入避免循环依赖
    from sync_ai_lib import (
        RULES_DIR, collect_doubao_skills, collect_teleagent_skills, get_teleagent_paths,
        detect_external_deps,
    )
    items = []
    rules_root = (SYNC_CENTER / "library" / "rules").resolve()
    if rules_root.is_dir():
        for p in sorted(rules_root.rglob("*.md")):
            try:
                rel_under = p.relative_to(rules_root).as_posix()
                parts = rel_under.split("/")
                if len(parts) != 2 or parts[0] not in ("doubao", "teleagent"):
                    continue
                txt = p.read_text(encoding="utf-8", errors="replace")
            except Exception:
                continue
            clean_txt = re.sub(r"(?s)\A\ufeff?---\s*\r?\n.*?\r?\n---\s*\r?\n", "", txt, count=1)
            first_line = next((ln.strip().lstrip("#").strip() for ln in clean_txt.splitlines() if ln.strip() and not ln.strip().startswith("---")), p.stem)
            body_desc = ""
            for raw_ln in clean_txt.splitlines():
                st = raw_ln.strip()
                if not st or st.startswith(("#", "<!--", "---", "```", ">", "|", "{", "}")) or st == first_line:
                    continue
                if re.match(r"^[A-Za-z_][A-Za-z0-9_\-]*\s*:", st):
                    continue
                if re.match(r"^\d+\.\s", st):
                    st = re.sub(r"^\d+\.\s+", "", st)
                st = re.sub(r"\[([^\]]+)\]\([^\)]+\)", r"\1", st).replace("`", "").strip()
                if len(st) >= 12 and st != first_line and re.search(r"[\u4e00-\u9fa5]", st):
                    body_desc = st[:96]
                    break
            desc_out = body_desc or (first_line if first_line != p.stem else f"{p.stem} 规则说明文档（点开读全文）")
            items.append({
                "id": "rule:" + rel_under,
                "kind": "rule",
                "rel": "rules/" + rel_under,
                "title": p.stem,
                "origin": parts[0],
                "origin_label": "豆包" if parts[0] == "doubao" else "TeleAgent",
                "desc": desc_out,
                "size": len(txt.encode("utf-8")),
            })

    db_sk = collect_doubao_skills()
    ta_paths = get_teleagent_paths()
    ta_sk, _ = collect_teleagent_skills(ta_paths, include_all=False)
    all_names = sorted(set(db_sk) | set(ta_sk))
    for name in all_names:
        in_db, in_ta = name in db_sk, name in ta_sk
        # 纯平台/hub 且豆包也没有的技能不在挂载库里展示，保持选择器干净聚焦
        if not in_db and not ta_sk[name].get("eligible_for_doubao", True):
            continue
        if in_db and in_ta:
            origin, label, rel = "both", "双方共有", f"skill/doubao/{name}"
            info = db_sk[name]
            same = info["files"] == ta_sk[name]["files"]
            label = "双方共有（一致）" if same else "双方共有（版本有差异）"
        elif in_db:
            origin, label, rel = "doubao", "豆包", f"skill/doubao/{name}"
            info = db_sk[name]
        else:
            origin, label, rel = "teleagent", "TeleAgent", f"skill/teleagent/{name}"
            info = ta_sk[name]
        desc = info.get("desc") or ""
        deps = info.get("external_deps") or detect_external_deps((info["dir"] / "SKILL.md").read_text(encoding="utf-8", errors="replace"))
        items.append({
            "id": f"skill:{origin}:{name}",
            "kind": "skill",
            "rel": rel,
            "title": name,
            "origin": origin,
            "origin_label": label,
            "desc": desc,
            "external_deps": deps,
            "size": len(info["files"]),
        })
    with _ASSETS_LOCK:
        _ASSETS_CACHE["at"] = time.time()
        _ASSETS_CACHE["items"] = list(items)
    return items


def read_ai_asset_by_rel(rel: str) -> dict:
    from sync_ai_lib import (
        RULES_DIR, collect_doubao_skills, collect_teleagent_skills, get_teleagent_paths,
    )
    rel = str(rel or "").strip().strip("/")
    if not rel or ".." in rel or "\\" in rel:
        raise ValueError("非法的资源标识")
    parts = rel.split("/")
    if parts[0] == "rules" and len(parts) == 3:
        src, fn = parts[1], parts[2]
        if src not in ("doubao", "teleagent") or not fn.endswith(".md") or not SAFE_SKILL_NAME_RE.match(fn[:-3]):
            raise ValueError("非法的规则文件路径")
        p = (RULES_DIR / src / fn).resolve()
        if not p.is_relative_to(RULES_DIR.resolve()) or not p.is_file():
            raise FileNotFoundError("规则文件不存在")
        txt = p.read_text(encoding="utf-8", errors="replace")
        return {
            "kind": "rule", "title": p.stem, "name": p.stem,
            "origin": src, "origin_label": "豆包" if src == "doubao" else "TeleAgent",
            "rel": rel, "content": txt, "files": [fn],
        }
    if parts[0] == "skill" and len(parts) == 3 and parts[1] in ("doubao", "teleagent"):
        side, name = parts[1], parts[2]
        if not SAFE_SKILL_NAME_RE.match(name) or name in (".", ".."):
            raise ValueError("非法的技能名称")
        from sync_ai_lib import find_doubao_skill_dir, find_teleagent_skill_dir
        if side == "doubao":
            sdir = find_doubao_skill_dir(name)
            if sdir is None:
                raise FileNotFoundError("未找到该豆包技能（可能尚未同步）")
            other = find_teleagent_skill_dir(name)
        else:
            sdir = find_teleagent_skill_dir(name)
            if sdir is None:
                raise FileNotFoundError("未找到该 TeleAgent 技能（可能尚未同步）")
            other = find_doubao_skill_dir(name)
        sdir = Path(sdir).resolve()
        sk_md = (sdir / "SKILL.md").resolve()
        if not sk_md.is_relative_to(sdir) or not sk_md.is_file():
            raise FileNotFoundError("SKILL.md 不存在")
        txt = sk_md.read_text(encoding="utf-8", errors="replace")
        rel_files = []
        for root, dirs, files in os.walk(str(sdir)):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
            for f in files:
                if f.endswith(".pyc") or f == ".DS_Store":
                    continue
                rel_files.append((Path(root) / f).relative_to(sdir).as_posix())
        origin_label = "双方共有" if other is not None else ("豆包" if side == "doubao" else "TeleAgent")
        return {
            "kind": "skill", "title": name, "name": name,
            "origin": side, "origin_label": origin_label,
            "rel": rel, "content": txt, "files": sorted(rel_files),
            "mount_text": f"请遵循以下技能「{name}」的说明执行任务：\n\n{txt}",
        }
    raise ValueError("不支持的资源标识格式")


def build_skill_zip_bytes(rel: str) -> tuple:
    info = read_ai_asset_by_rel(rel)  # 先复用严格校验
    if info["kind"] != "skill":
        raise ValueError("只有技能支持打包下载 .zip")
    name = info["name"]
    parts = rel.split("/")
    side = parts[1]
    from sync_ai_lib import find_doubao_skill_dir, find_teleagent_skill_dir
    sdir = find_doubao_skill_dir(name) if side == "doubao" else find_teleagent_skill_dir(name)
    if sdir is None:
        raise FileNotFoundError("未找到该技能目录")
    sdir = Path(sdir).resolve()

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(str(sdir)):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
            for f in files:
                if f.endswith(".pyc") or f in (".DS_Store", "Thumbs.db"):
                    continue
                full = Path(root) / f
                arc = f"{name}/" + full.relative_to(sdir).as_posix()
                zf.write(full, arc)
    safe_ascii = re.sub(r"[^A-Za-z0-9_.-]", "-", name) or "skill"
    return buf.getvalue(), f"{safe_ascii}.zip"


def find_client_shortcut(client: str):
    if client not in ("doubao", "teleagent", "workbuddy"):
        raise ValueError("不支持启动该客户端")
    names = {
        "doubao": ["豆包.lnk", "Doubao.lnk"],
        "teleagent": ["TeleAgent.lnk"],
        "workbuddy": ["WorkBuddy.lnk"],
    }[client]
    dirs = []
    appdata = os.environ.get("APPDATA", "")
    progdata = os.environ.get("PROGRAMDATA", "")
    if appdata:
        dirs.append(Path(appdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs")
    if progdata:
        dirs.append(Path(progdata) / "Microsoft" / "Windows" / "Start Menu" / "Programs")
    # 桌面快捷方式兜底
    desktop = Path.home() / "Desktop"
    d_desktop = Path("D:/Users/Desktop")
    for d in (desktop, d_desktop):
        if d.is_dir() and d not in dirs:
            dirs.append(d)
    for d in dirs:
        for n in names:
            p = d / n
            if p.is_file():
                return p
    return None


def client_availability() -> dict:
    return {k: bool(find_client_shortcut(k)) for k in ("doubao", "teleagent", "workbuddy")}


def write_workbuddy_project_mcp() -> dict:
    """向仓库项目级 .workbuddy/mcp.json 合并写入知识库 MCP（绝不修改 ~/.workbuddy 全局目录）。"""
    target = (REPO_ROOT / ".workbuddy" / "mcp.json").resolve()
    if not target.is_relative_to(REPO_ROOT):
        raise RuntimeError("目标路径越界")
    existing = {}
    if target.is_file():
        try:
            loaded = json.loads(target.read_text(encoding="utf-8"))
            if isinstance(loaded, dict):
                existing = loaded
        except Exception:
            # 已存在但非合法 JSON 时，先原样备份再新建，不丢用户文件
            pass
        # 备份到仓库外 AI同步中心
        bdir = SYNC_CENTER / "backups" / "workbuddy-mcp"
        bdir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(target, bdir / f"mcp-{os.getpid()}-{secrets.token_hex(3)}.json.bak")
    servers = existing.get("mcpServers")
    if not isinstance(servers, dict):
        servers = {}
    info = mcp_entry_info()
    servers["kb-knowledge"] = {
        "command": info["command"],
        "args": info["args"],
    }
    existing["mcpServers"] = servers
    atomic_write_json(target, existing)
    return {
        "ok": True,
        "path": str(target),
        "merged_keys": list(servers.keys()),
        "config": existing,
    }
