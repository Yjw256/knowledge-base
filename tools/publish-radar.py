#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/publish-radar.py
把一期「每日科技风向与电子就业雷达」简报发布到知识库网页（#/radar 与首页横幅）。

特点（安全与幂等约束）：
1. 只更新 docs/data/radar.js 与 docs/index.html 里的 radar.js?v= 版本号，绝不修改仓库其他文件。
2. 默认通过 GitHub REST API 读取远端最新文件再写回（避免多环境互相覆盖，也不依赖 git push / GCM）。
3. 若本机存在仓库目录（默认自动探测 D:\\Users\\Desktop\\高数 或 --repo 指定），同步把最新 radar.js / index.html 写回本地文件，
   并尝试 git fetch + --ff-only 快进本地分支（失败只提示，绝不 reset / 覆盖用户未提交改动）。
4. 隐私硬闸门：自动读取本机 tools/local-personal.json（gitignored，不随仓库上传）中的 name / studentId /
   extraPrivateStrings 作为黑名单；同时拦截本机绝对路径、file://、非 http(s) 链接。任何一项命中直接拒绝发布。
5. 条数铁律：单期 items 数量必须在 1～5 条之间（绝不超过 5 条）。同一天 date 重复发布执行覆盖（幂等）。

用法：
  python tools/publish-radar.py briefing.json                    # 本机更新 + 推送 GitHub API
  python tools/publish-radar.py briefing.json --remote-only      # 只更新 GitHub 远端（适合 Linux 云端定时任务）
  python tools/publish-radar.py briefing.json --dry-run          # 只校验与生成预览，不写文件、不联网推送
  python tools/publish-radar.py --history 14                     # 打印近 14 天已推送标题与链接，供定时任务去重
  python tools/publish-radar.py --check-token                    # 只检查 GitHub token 是否可用（绝不打印 token）
"""

import argparse
import base64
import datetime
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request

REPO_OWNER = "Yjw256"
REPO_NAME = "knowledge-base"
BRANCH = "main"
API_BASE = "https://api.github.com"
RAW_RADAR_URL = "https://raw.githubusercontent.com/%s/%s/%s/docs/data/radar.js" % (REPO_OWNER, REPO_NAME, BRANCH)
RADAR_REL = "docs/data/radar.js"
INDEX_REL = "docs/index.html"
MAX_KEEP_DAYS = 30


def beijing_now():
    return datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))


def default_local_repo():
    candidates = [r"D:\Users\Desktop\高数", os.getcwd()]
    for p in candidates:
        if os.path.isdir(os.path.join(p, "docs", "data")):
            return os.path.abspath(p)
    return ""


def get_token(repo_root=""):
    tok = (os.environ.get("KB_GITHUB_TOKEN") or "").strip()
    if tok:
        return tok
    # Windows 本机：直接内存读取 Windows 凭据管理器里已有的 git:https://github.com（不打印、不落盘）
    if os.name == "nt":
        ps_code = r'''
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CredRd {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public struct CREDENTIAL {
    public uint Flags; public uint Type; public string TargetName; public string Comment;
    public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
    public uint CredentialBlobSize; public IntPtr CredentialBlob;
    public uint Persist; public uint AttributeCount; public IntPtr Attributes;
    public string TargetAlias; public string UserName;
  }
  [DllImport("advapi32.dll", EntryPoint="CredReadW", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern bool CredRead(string target, uint type, uint flags, out IntPtr cred);
  [DllImport("advapi32.dll")] public static extern void CredFree(IntPtr cred);
}
"@
$p = [IntPtr]::Zero
if ([CredRd]::CredRead('git:https://github.com', 1, 0, [ref]$p)) {
  try {
    $c = [Runtime.InteropServices.Marshal]::PtrToStructure($p, [type][CredRd+CREDENTIAL])
    $n = [int]$c.CredentialBlobSize
    if ($n -gt 0) {
      $b = New-Object byte[] $n
      [Runtime.InteropServices.Marshal]::Copy($c.CredentialBlob, $b, 0, $n)
      [Console]::Out.Write([Text.Encoding]::Unicode.GetString($b).TrimEnd([char]0))
    }
  } finally { [CredRd]::CredFree($p) }
}
'''
        for exe in ("powershell.exe", "pwsh.exe", "powershell", "pwsh"):
            try:
                r = subprocess.run([exe, "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps_code],
                                   capture_output=True, text=True, timeout=20)
                t = (r.stdout or "").strip()
                if r.returncode == 0 and len(t) >= 20 and " " not in t:
                    return t
            except Exception:
                continue
    # Linux 云端 vm：读取私有权限(600)的本地凭据文件
    token_file = os.path.expanduser("~/.config/kb-radar/token")
    if os.path.isfile(token_file):
        try:
            with open(token_file, "r", encoding="utf-8") as f:
                t = f.read().strip()
                if t:
                    return t
        except OSError:
            pass
    return ""


def http_request(url, token=None, method="GET", payload=None, timeout=30):
    headers = {"User-Agent": "kb-radar-publisher", "Accept": "application/vnd.github+json"}
    data = None
    if token:
        headers["Authorization"] = "Bearer " + token
    if payload is not None:
        data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        headers["Content-Type"] = "application/json; charset=utf-8"

    def _open(use_clash_proxy):
        if use_clash_proxy:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({
                "http": "http://127.0.0.1:7897", "https": "http://127.0.0.1:7897"
            }))
        else:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        with opener.open(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            return resp.status, raw

    try:
        return _open(False)
    except (urllib.error.URLError, TimeoutError) as e:
        # GitHub 直连超时/断网且本机有 Clash 代理时自动重试一次（仅 Windows 常见端口）
        if os.name == "nt" and not isinstance(e, urllib.error.HTTPError):
            try:
                return _open(True)
            except Exception:
                pass
        if isinstance(e, urllib.error.HTTPError):
            body = ""
            try:
                body = e.read().decode("utf-8", "ignore")[:300]
            except Exception:
                pass
            raise RuntimeError("GitHub HTTP %s (%s): %s" % (e.code, url, body))
        raise


def gh_api_raw(token, endpoint):
    """读取 API 原始响应（用于 Accept: application/vnd.github.raw）。"""
    headers = {"User-Agent": "kb-radar-publisher", "Accept": "application/vnd.github.raw"}
    if token:
        headers["Authorization"] = "Bearer " + token

    def _open(use_clash_proxy):
        if use_clash_proxy:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({
                "http": "http://127.0.0.1:7897", "https": "http://127.0.0.1:7897"
            }))
        else:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        req = urllib.request.Request(API_BASE + endpoint, headers=headers, method="GET")
        with opener.open(req, timeout=30) as resp:
            return resp.read().decode("utf-8")

    try:
        return _open(False)
    except urllib.error.HTTPError:
        raise
    except Exception:
        if os.name == "nt":
            return _open(True)
        raise


def gh_api(token, method, endpoint, payload=None):
    status, raw = http_request(API_BASE + endpoint, token=token, method=method, payload=payload)
    return json.loads(raw) if raw else {}


def parse_radar_text(text):
    m = re.search(r"window\.KB_RADAR\s*=\s*(\{.*\})\s*;?\s*$", text, re.S)
    if not m:
        return {"updatedAt": "", "days": []}
    try:
        obj = json.loads(m.group(1))
        if not isinstance(obj, dict) or not isinstance(obj.get("days"), list):
            return {"updatedAt": "", "days": []}
        return obj
    except Exception:
        return {"updatedAt": "", "days": []}


def render_radar_js(radar_obj):
    body = json.dumps(radar_obj, ensure_ascii=False, indent=2)
    return ("/* 每日科技风向与电子就业雷达（由 tools/publish-radar.py 自动维护，请勿手改） */\n"
            "window.KB_RADAR = " + body + ";\n")


def bump_index_version(index_html_text, stamp):
    if re.search(r'data/radar\.js\?v=[^"\']*', index_html_text):
        return re.sub(r'data/radar\.js\?v=[^"\']*', 'data/radar.js?v=' + stamp, index_html_text, count=1)
    tag = '<script src="data/radar.js?v=%s"></script>' % stamp
    anchor = '<script src="data/resources.js"></script>'
    if anchor in index_html_text:
        return index_html_text.replace(anchor, anchor + "\n  " + tag, 1)
    raise RuntimeError("index.html 中找不到插入 radar.js 的锚点")


def get_private_needles(repo_root):
    needles = set()
    lp = os.path.join(repo_root, "tools", "local-personal.json") if repo_root else ""
    if lp and os.path.isfile(lp):
        try:
            with open(lp, "r", encoding="utf-8") as f:
                obj = json.load(f)
            for k in ("name", "studentId"):
                v = str(obj.get(k) or "").strip()
                if len(v) >= 2:
                    needles.add(v)
            for v in (obj.get("extraPrivateStrings") or []):
                v = str(v or "").strip()
                if len(v) >= 2:
                    needles.add(v)
        except Exception:
            pass
    # 云端无 local-personal.json 时附加最低限度通用保护（脚本本身不含任何明文个人信息）
    return sorted(needles)


def validate_briefing(b, repo_root=""):
    if not isinstance(b, dict):
        raise ValueError("简报 JSON 必须是对象")
    date_str = str(b.get("date") or beijing_now().strftime("%Y-%m-%d")).strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", date_str):
        raise ValueError("date 必须是 YYYY-MM-DD")
    datetime.date(int(date_str[:4]), int(date_str[5:7]), int(date_str[8:10]))

    items = b.get("items")
    if not isinstance(items, list) or len(items) < 1 or len(items) > 5:
        raise ValueError("items 条数必须在 1～5 条之间（当前 %s 条）" % (len(items) if isinstance(items, list) else "非数组"))

    clean_items = []
    for idx, it in enumerate(items):
        if not isinstance(it, dict):
            raise ValueError("items[%d] 不是对象" % idx)
        tag = str(it.get("tag") or "").strip()
        if not tag:
            raise ValueError("items[%d] 缺少 tag（栏目名）" % idx)
        title = str(it.get("title") or "").strip()
        text = str(it.get("text") or "").strip()
        points = []
        for p in (it.get("points") or []):
            if isinstance(p, dict) and str(p.get("k") or "").strip():
                points.append({"k": str(p["k"]).strip(), "v": str(p.get("v") or "").strip()})
        if not text and not points:
            raise ValueError("items[%d]（%s）text 和 points 不能同时为空" % (idx, tag))
        urls = []
        for u in (it.get("urls") or []):
            if isinstance(u, dict):
                url = str(u.get("url") or "").strip()
                label = str(u.get("label") or "").strip()
            else:
                url = str(u or "").strip()
                label = ""
            if not re.match(r"^https?://", url, re.I):
                raise ValueError("非法来源 URL（必须 http/https）：%r" % url)
            if re.search(r"(localhost|127\.0\.0\.1|file://)", url, re.I):
                raise ValueError("来源 URL 含本机地址，禁止发布：%s" % url)
            urls.append({"label": label or url.replace("https://", "").replace("http://", "")[:36], "url": url})
        if not urls:
            raise ValueError("items[%d]（%s）必须附至少一个真实来源链接 urls" % (idx, tag))
        clean_items.append({"tag": tag, "title": title, "text": text, "points": points, "urls": urls})

    trend_title = str(b.get("trendTitle") or clean_items[0]["title"] or clean_items[0]["tag"]).strip()
    trend_tip = str(b.get("trendTip") or "").strip()
    verified = str(b.get("verified") or "").strip()
    pending = str(b.get("pending") or "").strip()
    if not verified or not pending:
        raise ValueError("必须填写 verified（已核实说明）与 pending（趋势判断/待观察说明）")
    issue = b.get("issue")
    try:
        issue = int(issue) if issue is not None and str(issue).strip() != "" else None
    except Exception:
        issue = None

    day_obj = {
        "date": date_str,
        "issue": issue,
        "trendTitle": trend_title,
        "trendTip": trend_tip,
        "items": clean_items,
        "verified": verified,
        "pending": pending
    }

    # 隐私硬闸门
    raw_json = json.dumps(day_obj, ensure_ascii=False)
    bad_patterns = [
        (r"[A-Za-z]:[\\/]+Users[\\/]+", "本机用户目录绝对路径"),
        (r"/home/[^\s/]+/", "Linux 本机用户目录路径"),
        (r"file://", "本地 file:// 路径"),
        (r"学号[:：]?\s*\d{6,}", "正文学号字段"),
    ]
    for pat, desc in bad_patterns:
        if re.search(pat, raw_json, re.I):
            raise ValueError("隐私闸门拦截：包含疑似「%s」的内容" % desc)
    for needle in get_private_needles(repo_root):
        if needle in raw_json:
            raise ValueError("隐私闸门拦截：包含本机隐私黑名单字段（len=%d），请改用公开表述后重试" % len(needle))
    return day_obj


def merge_day(existing_radar, day_obj, now_dt):
    days = [d for d in (existing_radar.get("days") or []) if isinstance(d, dict) and d.get("date")]
    # 同一天若原 issue 非空且本次未显式指定，保留原期号
    old_same = next((d for d in days if d.get("date") == day_obj["date"]), None)
    replaced = False
    if old_same:
        if not day_obj.get("issue"):
            day_obj["issue"] = old_same.get("issue") or 1
        days = [d for d in days if d.get("date") != day_obj["date"]]
        replaced = True
    if not day_obj.get("issue"):
        # 取当前最大期号 + 1
        max_issue = 0
        for d in days:
            try:
                max_issue = max(max_issue, int(d.get("issue") or 0))
            except Exception:
                pass
        day_obj["issue"] = max_issue + 1
    days.append(day_obj)
    days.sort(key=lambda d: d.get("date", ""), reverse=True)
    days = days[:MAX_KEEP_DAYS]
    return {"updatedAt": now_dt.isoformat(timespec="seconds"), "days": days}, replaced


def put_remote_files(token, files_dict, message):
    """用 Git Data API 把多个文件合成一个原子 commit 推上 main（force=False，绝不覆盖并发提交）。"""
    repo_api = "/repos/%s/%s" % (REPO_OWNER, REPO_NAME)
    ref = gh_api(token, "GET", repo_api + "/git/ref/heads/" + BRANCH)
    head_sha = (ref.get("object") or {}).get("sha", "")
    if not head_sha:
        raise RuntimeError("无法获取远端 main 分支当前提交 sha")
    head_commit = gh_api(token, "GET", "%s/git/commits/%s" % (repo_api, head_sha))
    base_tree_sha = (head_commit.get("tree") or {}).get("sha", "")
    tree_items = [
        {"path": p, "mode": "100644", "type": "blob", "content": content}
        for p, content in files_dict.items()
    ]
    tree_res = gh_api(token, "POST", repo_api + "/git/trees",
                      payload={"base_tree": base_tree_sha, "tree": tree_items})
    new_tree_sha = tree_res.get("sha", "")
    commit_res = gh_api(token, "POST", repo_api + "/git/commits",
                        payload={"message": message, "tree": new_tree_sha, "parents": [head_sha]})
    new_commit_sha = commit_res.get("sha", "")
    gh_api(token, "PATCH", repo_api + "/git/refs/heads/" + BRANCH,
           payload={"sha": new_commit_sha, "force": False})
    return new_commit_sha


def get_remote_file_text(path_in_repo, token=""):
    """优先用 GitHub Contents API raw 读取（带 token、无 raw CDN 5 分钟缓存延迟），失败再回退 raw 域名。"""
    quoted = urllib.parse.quote(path_in_repo)
    ep = "/repos/%s/%s/contents/%s?ref=%s" % (REPO_OWNER, REPO_NAME, quoted, BRANCH)
    try:
        return gh_api_raw(token, ep)
    except Exception:
        url = "https://raw.githubusercontent.com/%s/%s/%s/%s?t=%d" % (
            REPO_OWNER, REPO_NAME, BRANCH, quoted, int(beijing_now().timestamp() * 1000))
        _, raw = http_request(url)
        return raw


def fast_sync_local_repo(repo_root, repo_rel_paths):
    """尽力把本地 git main 快进到 origin/main（不弹 GCM、不 reset、不碰其他脏文件）。"""
    env = os.environ.copy()
    env["GIT_TERMINAL_PROMPT"] = "0"
    env["GCM_INTERACTIVE"] = "Never"
    base = ["git", "-C", repo_root, "-c", "credential.helper=", "-c", "core.askPass="]
    if os.name == "nt":
        base += ["-c", "http.proxy=http://127.0.0.1:7897"]
    remote = "https://github.com/%s/%s.git" % (REPO_OWNER, REPO_NAME)
    r1 = subprocess.run(base + ["fetch", remote, "main:refs/remotes/origin/main"],
                        capture_output=True, text=True, timeout=50, env=env)
    if r1.returncode != 0:
        raise RuntimeError("git fetch 失败：" + (r1.stderr or "")[:160])
    r2 = subprocess.run(base + ["merge", "--ff-only", "origin/main"],
                        capture_output=True, text=True, timeout=30, env=env)
    if r2.returncode != 0:
        raise RuntimeError("本地 main 无法干净快进（可能有分叉或冲突）：" + (r2.stderr or r2.stdout or "")[:160])


def publish(args):
    repo_root = args.repo or default_local_repo()
    now_dt = beijing_now()
    stamp = now_dt.strftime("%Y%m%d%H%M%S")

    if args.check_token:
        token = get_token(repo_root)
        if not token:
            print("TOKEN_MISSING: 未找到 GitHub token")
            return 2
        info = gh_api(token, "GET", "/repos/%s/%s" % (REPO_OWNER, REPO_NAME))
        print("TOKEN_OK repo=%s permissions=%s" % (info.get("full_name"), json.dumps(info.get("permissions") or {})))
        return 0

    if args.history is not None:
        try:
            raw = get_remote_file_text(RADAR_REL, token=get_token(repo_root))
        except Exception:
            local_p = os.path.join(repo_root, RADAR_REL) if repo_root else ""
            raw = open(local_p, "r", encoding="utf-8").read() if local_p and os.path.isfile(local_p) else "window.KB_RADAR={days:[]};"
        robj = parse_radar_text(raw)
        cutoff = (now_dt.date() - datetime.timedelta(days=max(1, int(args.history)))).strftime("%Y-%m-%d")
        summary = []
        for d in robj.get("days", []):
            if str(d.get("date", "")) < cutoff:
                continue
            urls_all = []
            titles = []
            for it in (d.get("items") or []):
                titles.append(str(it.get("tag", "")) + ":" + str(it.get("title", "")))
                for u in (it.get("urls") or []):
                    urls_all.append(u.get("url", ""))
            summary.append({"date": d.get("date"), "trendTitle": d.get("trendTitle", ""),
                            "titles": titles, "urls": urls_all})
        print(json.dumps(summary, ensure_ascii=False, indent=2))
        return 0

    if not args.json_file:
        raise SystemExit("缺少 briefing.json 路径")
    with open(args.json_file, "r", encoding="utf-8") as f:
        b = json.load(f)

    # 1) 先用本地或远端的隐私配置校验
    day_obj = validate_briefing(b, repo_root)

    # 2) 获取基准 radar.js 与 index.html（remote-only 用远端最新；本地模式也先拉远端最新合并，防止覆盖别的端写的内容）
    token = get_token(repo_root)
    base_radar_text = ""
    base_index_text = ""
    try:
        base_radar_text = get_remote_file_text(RADAR_REL, token=token)
        base_index_text = get_remote_file_text(INDEX_REL, token=token)
    except Exception as e:
        if args.remote_only or args.dry_run:
            if args.dry_run:
                pass
            else:
                raise RuntimeError("无法读取 GitHub 远端最新 radar.js/index.html：%s" % e)
        # 本地离线兜底
        lp_r = os.path.join(repo_root, RADAR_REL)
        lp_i = os.path.join(repo_root, INDEX_REL)
        base_radar_text = open(lp_r, "r", encoding="utf-8").read() if os.path.isfile(lp_r) else ""
        base_index_text = open(lp_i, "r", encoding="utf-8").read() if os.path.isfile(lp_i) else ""

    merged_radar, replaced = merge_day(parse_radar_text(base_radar_text), day_obj, now_dt)
    new_radar_js = render_radar_js(merged_radar)
    new_index_html = bump_index_version(base_index_text, stamp)
    # index.html 只改了 radar.js?v= 一行，安全检查其他内容字节级一致
    if re.sub(r'data/radar\.js\?v=[^"\']*', 'data/radar.js?v=X', base_index_text) != \
       re.sub(r'data/radar\.js\?v=[^"\']*', 'data/radar.js?v=X', new_index_html):
        raise RuntimeError("安全检查失败：index.html 除 radar.js 版本号外发生了其他变化，已中止")

    msg = "chore(radar): 更新 %s 风向简报（%d 则，%s）" % (
        day_obj["date"], len(day_obj["items"]), "覆盖同日" if replaced else "新增")

    if args.dry_run:
        print("DRY_RUN_OK date=%s items=%d replaced=%s radar_bytes=%d" % (
            day_obj["date"], len(day_obj["items"]), replaced, len(new_radar_js.encode("utf-8"))))
        return 0

    # 3) 先发布到 GitHub（REST API 单文件更新，只改这两个文件）
    if not token:
        raise RuntimeError("未找到 GitHub token：请配置 KB_GITHUB_TOKEN 或 ~/.config/kb-radar/token（Windows 本机默认读凭据管理器）")
    commit_sha = put_remote_files(token, {RADAR_REL: new_radar_js, INDEX_REL: new_index_html}, msg)
    print("REMOTE_PUSH_OK commit=%s（单提交原子更新 radar.js 与 index.html 版本号）" % commit_sha[:10])

    # 4) 若本机有仓库目录，优先 git fetch + 干净快进（远端已含最新内容，本地同步后无残留脏文件、不分叉）
    if not args.remote_only and repo_root:
        fast_ok = False
        try:
            fast_sync_local_repo(repo_root, [RADAR_REL, INDEX_REL])
            fast_ok = True
            print("LOCAL_GIT_FF_OK 本地 git main 已快进到远端最新提交")
        except Exception as e:
            print("LOCAL_GIT_FF_NOTE %s" % e)
        if not fast_ok:
            # 兜底把远端最新两个文件写回本地工作区（不 git add/commit，绝不动其他文件）
            local_r = os.path.join(repo_root, RADAR_REL)
            local_i = os.path.join(repo_root, INDEX_REL)
            with open(local_r, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_radar_js)
            with open(local_i, "w", encoding="utf-8", newline="\n") as f:
                f.write(new_index_html)
            print("LOCAL_FILE_SYNC_OK 本地工作区 radar.js 与 index.html 已写入最新内容（git 分支未强改）")

    print("PUBLISH_OK date=%s issue=%s count=%d" % (day_obj["date"], merged_radar["days"][0].get("issue"), len(day_obj["items"])))
    return 0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("json_file", nargs="?", default="")
    ap.add_argument("--repo", default="", help="本地仓库根目录（默认自动探测 D:\\Users\\Desktop\\高数）")
    ap.add_argument("--remote-only", action="store_true", help="只更新 GitHub 远端，不写本地仓库")
    ap.add_argument("--dry-run", action="store_true", help="只校验与合并，不写文件、不推送")
    ap.add_argument("--history", type=int, default=None, help="输出近 N 天已推送内容供去重")
    ap.add_argument("--check-token", action="store_true", help="检查 GitHub token 权限")
    args = ap.parse_args()
    try:
        rc = publish(args)
        sys.exit(rc)
    except Exception as e:
        print("PUBLISH_ERROR: %s" % e, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()
