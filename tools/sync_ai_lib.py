#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/sync_ai_lib.py — 豆包 ↔ TeleAgent 规则与技能同步底层函数库（纯标准库）
被 tools/sync_ai_assets.py 调用；所有路径动态推导，不写死个人账号或本机路径。
WorkBuddy 目录完全不读作同步源、也绝不修改。
"""

import datetime as _dt
import hashlib
import json
import os
import re
import shutil
import sys
import time
import uuid
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SYNC_CENTER = (REPO_ROOT.parent / "AI同步中心").resolve()
LIBRARY_DIR = SYNC_CENTER / "library"
RULES_DIR = LIBRARY_DIR / "rules"
CONFLICTS_DIR = LIBRARY_DIR / "skills-conflicts"
BACKUPS_DIR = SYNC_CENTER / "backups"
CONFIGS_DIR = SYNC_CENTER / "configs"

EXCLUDE_PLATFORM_SKILLS = {
    "teleagent-assistant", "teleagent-migration", "teleagent-points-claimer",
    "teleagent-self-repair", "skill-evolution-confirm", "skill-merger",
    "expert-incubator", "find-skills-teleagent", "session-action", "scheduler",
}

KB_SYNC_START = "<!-- KB-SYNC-START -->"
KB_SYNC_END = "<!-- KB-SYNC-END -->"

EXTERNAL_CLI_PATTERNS = [
    (r"amap-cli", "高德地图命令行 amap-cli"),
    (r"youdaonote-cli", "有道云笔记命令行 youdaonote-cli"),
    (r"wps-knowledgebase-cli|wps-cli", "WPS 知识库命令行工具"),
]

DOUBAO_STUDY_RULES_MD = """# 学习沟通与知识库协作规则镜像（doubao-study-rules.md）

> 说明：豆包电脑版的「个人长期偏好」保存在客户端内部设置中，磁盘上没有单一的原生全局规则 `.md` 文件。
> 本文件是根据用户已确认并明确写入记忆/协议的学习与答疑规则整理出的可读镜像，供 TeleAgent 等本地 AI 工具按需读取遵循，
> 也可被豆包通过知识库 MCP 的 `kb_get_study_rules` 工具读取。原仓库 `AGENTS.md` 与 `AI_PROTOCOL.md` 保持只读不动。

## 一、答疑表达与诚实原则（最高优先级）
1. **诚实三原则**：不确定的内容直接说「不确定」，不要编造；基于个人经验或推测的判断要明确标注「这是经验判断」；每次回答结尾清楚区分「哪些是确定的」「哪些有待进一步证实或验证」。
2. **英文技术术语大白话解释**：遇到英文术语、缩写或工具名（如 MCP、API、SDK、IDE、SPI、I2C、PWM、RTOS 等），第一次出现时用中文括号通俗解释它是什么、干什么的，不堆砌英文名词。
3. **风格与排版**：先给结论/核心答案，再给解析与推导；多用清晰编号步骤与短列表；自然直白口语化，少套话。
4. **理工科讲解**：公式推导逐步展开不跳步，按真实思考顺序讲而不是照标准答案倒推；适当给短小具体的数值例子帮助理解；讲题带薄弱点与举一反三。
5. **图示规则**：需要图示说明时优先用 SVG 矢量图，不用纯字符拼画；只有用户明确要求或内容确实难懂时才画图，容易理解的不强行配图。

## 二、嵌入式 / FPGA 学习偏好
- 用户数电基础较好（寄存器、状态机、组合逻辑清楚），能看懂 Verilog，但 FPGA 工具链零基础。
- 学 FPGA / 嵌入式新技术时，喜欢「一次只讲一站、把一站彻底讲透」：深入内部硬件原理、寄存器与时序细节，而不是只教怎么调用接口。
- 用户环境约定：Keil 工程源文件编码使用 GBK（Keil MDK 中文版默认），注意不要在脚本里把源文件误存成 UTF-8 导致中文注释乱码。

## 三、文件与知识库规则
- **文件保存位置**：以后下载或生成的文件不要放在 C 盘，默认放在 D 盘工作目录下（知识库仓库在 D 盘的「高数」目录，Obsidian 库在 D 盘 Documents 下的「Obsidian Vault」）。
- **个人知识库（根目录 AGENTS.md 指针）**：动手操作知识库前先读 `AI_PROTOCOL.md`，比对 `protocol_version`（比记忆里的新才重读并更新记忆，没变直接按已知规则干活）。
- **每累计 10 个问题再集中上传**：知识问答/知识点/错题等入库内容，每累计 10 个再按对应学科写入 `content/**/*.md`，运行 `tools/build.ps1` 与 `tools/check.ps1`，再 `git commit` 与 `git push`；用户明确要求立即上传时除外。
- **隐私红线**：用户本人姓名、学号只允许在本机本地使用，严禁写入提交到 GitHub 的文件。
- **Obsidian 自动归档**：对话中有长期价值的知识类、信息类内容，主动总结并更新到 Obsidian 库（笔记放根目录，配图放 `10-课程` 对应课程的 `img` 目录）。

## 四、知识库网站 UI 与称呼规范（涉及改网站时遵守）
- 术语统一称「学习卡片」，不叫「条目」。
- 视觉延续「暖白学习手帐风」：奶油纸张底、墨绿主色点缀、焦糖辅色按钮，标题华文楷体/正文楷体（代码与公式除外）。
- 按钮圆润饱满，**不要用绿色填充按钮**；首页与学习卡片页喜欢彩色便签墙、彩色纸片网格、胶带色签等手帐质感。
- 首页科目与资料采用「一行一条可展开」手风琴，展开显示二级分支，不做大块学习科目卡片，不显示学习卡片总数大字。
"""


def find_stable_python() -> str:
    """查找稳定独立的 Python 解释器路径（优先 py 启动器指向的系统 Python，避开 Agent 沙盒临时运行时目录）。"""
    import subprocess
    candidates = []
    try:
        p = subprocess.run(["py", "-3", "-c", "import sys; print(sys.executable)"], capture_output=True, text=True, timeout=10)
        if p.returncode == 0 and p.stdout.strip():
            candidates.append(p.stdout.strip().splitlines()[-1].strip())
    except Exception:
        pass
    local_app = os.environ.get("LOCALAPPDATA", "")
    if local_app:
        py_root = Path(local_app) / "Programs" / "Python"
        if py_root.is_dir():
            for d in sorted(py_root.glob("Python*"), reverse=True):
                candidates.append(str(d / "python.exe"))
    for env_name in ("python", "python3"):
        w = shutil.which(env_name)
        if w:
            candidates.append(w)
    candidates.append(sys.executable)
    for c in candidates:
        try:
            pc = Path(c)
            s = str(pc)
            if pc.is_file() and "sandbox_runtime" not in s and "WindowsApps" not in s and pc.name.lower() in ("python.exe", "python3.exe", "python"):
                return str(pc.resolve())
        except Exception:
            continue
    return sys.executable


def now_stamp() -> str:
    return _dt.datetime.now().strftime("%Y%m%d-%H%M%S")


def now_ms() -> int:
    return int(time.time() * 1000)


def atomic_write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.tmp-{os.getpid()}-{uuid.uuid4().hex[:6]}")
    tmp.write_text(text, encoding="utf-8", newline="\n")
    os.replace(tmp, path)


def write_json(path: Path, obj) -> None:
    atomic_write_text(path, json.dumps(obj, ensure_ascii=False, indent=2) + "\n")


def sha256_bytes(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


def md5_hex(b: bytes) -> str:
    return hashlib.md5(b).hexdigest()


def skill_files_map(skill_dir: Path):
    out = {}
    if not skill_dir.is_dir():
        return out
    skip_names = {"__pycache__", ".DS_Store", "Thumbs.db"}
    for root, dirs, files in os.walk(str(skill_dir)):
        dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
        for fn in files:
            if fn in skip_names or fn.endswith(".pyc") or fn.startswith(".kb-sync-tmp"):
                continue
            p = Path(root) / fn
            try:
                out[p.relative_to(skill_dir).as_posix()] = sha256_bytes(p.read_bytes())
            except Exception:
                pass
    return out


def dir_digest(files_map) -> str:
    return sha256_bytes(json.dumps(files_map, sort_keys=True, ensure_ascii=False).encode("utf-8"))


def copy_skill_tree(src_dir: Path, dst_dir: Path) -> None:
    if dst_dir.exists():
        raise FileExistsError(f"目标技能目录已存在，拒绝直接覆盖：{dst_dir}")
    dst_dir.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst_dir.parent / f".kb-sync-tmp-{dst_dir.name}-{uuid.uuid4().hex[:8]}"
    try:
        for root, dirs, files in os.walk(str(src_dir)):
            dirs[:] = [d for d in dirs if d not in ("__pycache__", ".git", "node_modules")]
            target_root = tmp / Path(root).relative_to(src_dir)
            target_root.mkdir(parents=True, exist_ok=True)
            for fn in files:
                if fn.endswith(".pyc") or fn in (".DS_Store", "Thumbs.db"):
                    continue
                shutil.copy2(Path(root) / fn, target_root / fn)
        if not (tmp / "SKILL.md").is_file():
            raise RuntimeError(f"复制结果缺少 SKILL.md：{src_dir}")
        shutil.move(str(tmp), str(dst_dir))
    finally:
        if tmp.exists():
            shutil.rmtree(tmp, ignore_errors=True)


def move_to_backup(src_dir: Path, backup_root: Path, label: str) -> Path:
    target = backup_root / label
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.exists():
        target = target.with_name(target.name + "-" + uuid.uuid4().hex[:4])
    shutil.move(str(src_dir), str(target))
    return target


def cleanup_old_backups(keep: int = 10) -> list:
    removed = []
    if not BACKUPS_DIR.is_dir():
        return removed
    pat = re.compile(r"^\d{8}-\d{6}(-\d+)?$")
    dirs = [d for d in BACKUPS_DIR.iterdir() if d.is_dir() and pat.match(d.name)]
    dirs.sort(key=lambda d: d.name, reverse=True)
    for old in dirs[keep:]:
        shutil.rmtree(old, ignore_errors=True)
        removed.append(old.name)
    return removed


def new_backup_dir() -> Path:
    base = now_stamp()
    d = BACKUPS_DIR / base
    i = 1
    while d.exists():
        d = BACKUPS_DIR / f"{base}-{i}"
        i += 1
    d.mkdir(parents=True, exist_ok=False)
    return d


# ------------------------- 环境路径探测 -------------------------

def get_doubao_skill_dirs():
    dirs = []
    local_app = os.environ.get("LOCALAPPDATA", "")
    if local_app:
        user_data = Path(local_app) / "Doubao" / "User Data"
        if user_data.is_dir():
            for prof in sorted(user_data.glob("Profile*")):
                us = prof / ".doubao" / "agent_mode" / "workspace" / ".user_skills"
                if us.is_dir():
                    dirs.append(us)
            ud_direct = user_data / ".doubao" / "agent_mode" / "workspace" / ".user_skills"
            if ud_direct.is_dir() and ud_direct not in dirs:
                dirs.append(ud_direct)
    extra = Path.home() / "Doubao" / "skills"
    if extra.is_dir() and any((p / "SKILL.md").is_file() for p in extra.iterdir() if p.is_dir()):
        dirs.append(extra)
    return dirs


def get_doubao_primary_skills() -> Path:
    dirs = get_doubao_skill_dirs()
    for d in dirs:
        if d.name == ".user_skills":
            return d
    if dirs:
        return dirs[0]
    raise RuntimeError("未找到豆包自建技能目录（.user_skills）")


def get_teleagent_paths():
    home = Path.home()
    cfg_root = home / ".config" / "TeleAgent"
    data_root = home / ".local" / "share" / "TeleAgent"
    owner = ""
    owner_file = data_root / "current-owner.json"
    if owner_file.is_file():
        try:
            owner = str(json.loads(owner_file.read_text(encoding="utf-8")).get("ownerDir") or "").strip()
        except Exception:
            owner = ""
    if not owner and cfg_root.is_dir() and (cfg_root / "users").is_dir():
        for d in sorted((cfg_root / "users").iterdir()):
            if d.is_dir() and ((d / "AGENTS.md").is_file() or (d / "skills").is_dir()):
                owner = d.name
                break
    u_cfg = (cfg_root / "users" / owner) if owner else None
    u_data = (data_root / "users" / owner) if owner else None

    skill_dirs = []
    if u_cfg and (u_cfg / "skills").is_dir():
        skill_dirs.append(u_cfg / "skills")
    global_sk = cfg_root / "skills"
    if global_sk.is_dir() and any((p / "SKILL.md").is_file() for p in global_sk.iterdir() if p.is_dir()):
        skill_dirs.append(global_sk)
    if u_data and (u_data / "skills").is_dir():
        skill_dirs.append(u_data / "skills")

    meta_candidates = []
    for r in ((u_data / "skills-metadata.json") if u_data else None,
              (u_cfg / "skills-metadata.json") if u_cfg else None,
              data_root / "skills-metadata.json", cfg_root / "skills-metadata.json"):
        if r and r.is_file() and r not in meta_candidates:
            meta_candidates.append(r)

    agent_md = None
    for p in ((u_cfg / "AGENTS.md") if u_cfg else None, (u_data / "AGENTS.md") if u_data else None):
        if p and p.is_file():
            agent_md = p
            break
    primary_skills = (u_cfg / "skills") if u_cfg else (cfg_root / "skills")
    search_md_dirs = [d for d in (cfg_root, u_cfg, u_data) if d and d.is_dir()]
    return {
        "cfg_root": cfg_root, "data_root": data_root, "owner": owner,
        "skill_dirs": skill_dirs, "primary_skills": primary_skills,
        "meta_paths": meta_candidates, "agent_md": agent_md,
        "search_md_dirs": search_md_dirs,
    }


# ------------------------- 技能采集 -------------------------

def parse_skill_desc(skill_md: Path) -> str:
    try:
        txt = skill_md.read_text(encoding="utf-8-sig", errors="replace")
    except Exception:
        return ""
    m = re.match(r"(?s)^---\s*\n(.*?)\n---", txt)
    fm = m.group(1) if m else ""
    desc = ""
    if fm:
        fmlines = fm.splitlines()
        for i, ln in enumerate(fmlines):
            dm = re.match(r"^description\s*:\s*(.*)$", ln)
            if not dm:
                continue
            val = dm.group(1).strip()
            parts = []
            if val and val not in (">-", ">", "|", "|-", ">+", "|+"):
                parts.append(val)
            # 收集后续缩进续行（兼容 YAML >- / > / | 块标量与普通折行）
            for sub in fmlines[i + 1:]:
                if not sub.strip():
                    if val in (">", ">-", ">+", "|", "|-", "|+"):
                        continue
                    break
                if not sub.startswith((" ", "\t")):
                    break
                parts.append(sub.strip())
            desc = " ".join(parts)
            break
    desc = re.sub(r"\s+", " ", desc).strip().strip('"').strip("'").strip()
    if desc in (">-", ">", "|", "—", "-"):
        desc = ""
    if not desc:
        for ln in txt[m.end():].splitlines() if m else txt.splitlines():
            s = ln.strip()
            if not s or s.startswith(("---", "<!--", "#!", "```")):
                continue
            s = s.lstrip("#").strip()
            if s and "name:" not in s and len(s) >= 4:
                desc = s
                break
    return desc[:140]


def detect_external_deps(text: str):
    return [label for pat, label in EXTERNAL_CLI_PATTERNS if re.search(pat, text)]


def collect_doubao_skills():
    result = {}
    for sdir in get_doubao_skill_dirs():
        for child in sorted(sdir.iterdir()):
            if not child.is_dir() or not (child / "SKILL.md").is_file():
                continue
            name = child.name
            if name in EXCLUDE_PLATFORM_SKILLS or name.startswith(".kb-sync-tmp"):
                continue
            if name not in result:
                result[name] = {
                    "name": name, "dir": child, "files": skill_files_map(child),
                    "origin": "doubao", "personal": True,
                    "desc": parse_skill_desc(child / "SKILL.md"),
                }
    return result


def load_teleagent_metadata(meta_paths):
    merged = {}
    for mp in meta_paths:
        try:
            data = json.loads(mp.read_text(encoding="utf-8"))
            if isinstance(data, dict):
                for k, v in data.items():
                    if isinstance(v, dict):
                        merged[k] = v
        except Exception:
            pass
    by_loc = {}
    by_sdirname = {}
    for k, v in merged.items():
        loc = str(v.get("location") or "")
        if loc:
            p = Path(loc)
            try:
                key = os.path.normcase(str(p.resolve()))
            except Exception:
                key = os.path.normcase(str(p))
            by_loc[key] = v
            by_sdirname.setdefault(p.parent.name.lower(), []).append(v)
    return merged, by_loc, by_sdirname


def collect_teleagent_skills(ta_paths, include_all: bool = False):
    chosen = {}
    ordered_dirs = sorted(ta_paths.get("skill_dirs", []), key=lambda p: (0 if "users" in p.parts else 1, str(p)))
    for sdir in ordered_dirs:
        for child in sorted(sdir.iterdir()):
            if not child.is_dir() or not (child / "SKILL.md").is_file():
                continue
            if child.name.startswith(".kb-sync-tmp"):
                continue
            if child.name not in chosen:
                chosen[child.name] = child

    _, by_loc, by_sdirname = load_teleagent_metadata(ta_paths["meta_paths"])
    selected, skipped = {}, []
    for name, sk_dir in sorted(chosen.items()):
        sk_md = sk_dir / "SKILL.md"
        try:
            norm_sk = os.path.normcase(str(sk_md.resolve()))
        except Exception:
            norm_sk = os.path.normcase(str(sk_md))
        meta = by_loc.get(norm_sk)
        if not meta:
            cands = by_sdirname.get(name.lower(), [])
            for c in cands:
                if str(sk_dir).lower() in str(c.get("location") or "").lower():
                    meta = c
                    break
            if not meta and cands:
                meta = cands[0]
        source = str((meta or {}).get("source") or "").lower()
        author_type = str((meta or {}).get("skillAuthorType") or "").lower()
        # source 为 import（导入）、local（本地自建/本地放入）或 authorType 为 personal 的都算个人本地技能
        is_personal = (author_type == "personal" or source in ("import", "local"))
        try:
            text = sk_md.read_text(encoding="utf-8", errors="replace")
        except Exception:
            text = ""

        # 注意：即使是不纳入「TeleAgent → 豆包新增」的广场/平台技能，也要放进 all_discovered（all_map），
        # 让主合并知道「TeleAgent 磁盘上已经有这个同名技能」，绝不能误判为缺失去覆盖！
        reason = None
        eligible_for_doubao = True
        if name.lower() in EXCLUDE_PLATFORM_SKILLS:
            reason = "平台专属内置/运行时技能（且若豆包有同名需避免误拷，均按已有技能比对）"
            eligible_for_doubao = False
        elif not is_personal and not include_all:
            reason = f"官方/广场非个人技能（source={source or 'unknown'}），不自动新增进豆包学习工作区（若豆包已有同名仍做哈希比对与冲突保护；可加 --include-all-teleagent-skills 全量并入豆包）"
            eligible_for_doubao = False

        info = {
            "name": name, "dir": sk_dir, "files": skill_files_map(sk_dir),
            "origin": "teleagent", "personal": is_personal,
            "source": source or ("personal-dir" if not meta else "unknown"),
            "desc": parse_skill_desc(sk_md),
            "external_deps": detect_external_deps(text),
            "eligible_for_doubao": eligible_for_doubao,
        }
        selected[name] = info
        if reason:
            info2 = dict(info)
            info2["skip_reason"] = reason
            skipped.append(info2)
    return selected, skipped


def find_doubao_skill_dir(name: str):
    """轻量纯路径定位豆包技能目录（不做全库文件哈希扫描），找不到返回 None。"""
    name = str(name or "")
    if not name or name in (".", "..") or "/" in name or "\\" in name:
        return None
    if name in EXCLUDE_PLATFORM_SKILLS or name.startswith(".kb-sync-tmp"):
        return None
    for sdir in get_doubao_skill_dirs():
        child = (sdir / name).resolve()
        try:
            if not child.is_relative_to(Path(sdir).resolve()):
                continue
        except Exception:
            pass
        if child.is_dir() and (child / "SKILL.md").is_file():
            return child
    return None


def find_teleagent_skill_dir(name: str, ta_paths=None):
    """轻量纯路径定位 TeleAgent 技能目录（与 collect_teleagent_skills 相同优先级顺序），找不到返回 None。"""
    name = str(name or "")
    if not name or name in (".", "..") or "/" in name or "\\" in name:
        return None
    if name.startswith(".kb-sync-tmp"):
        return None
    if ta_paths is None:
        ta_paths = get_teleagent_paths()
    ordered_dirs = sorted(ta_paths.get("skill_dirs", []), key=lambda p: (0 if "users" in p.parts else 1, str(p)))
    for sdir in ordered_dirs:
        child = (Path(sdir) / name).resolve()
        try:
            if not child.is_relative_to(Path(sdir).resolve()):
                continue
        except Exception:
            pass
        if child.is_dir() and (child / "SKILL.md").is_file():
            return child
    return None
