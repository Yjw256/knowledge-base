#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
tools/kb_local_bridge.py — 本地 AI 桥接小助手（纯 Python 标准库，仅监听 127.0.0.1）

作用：
  1. 让网页里的「AI 学习搭子」安全调用火山方舟豆包等 OpenAI 兼容模型接口（转发 API Key 与 SSE 流式回复，避开浏览器跨域与密钥暴露问题）；
  2. 给网页「AI 工具与规则」页的连接面板与同步中心提供本地数据（读取规则/技能库、执行同步预览/正式同步/冲突裁决、写入 WorkBuddy 项目级 MCP 配置、启动客户端）。

四道安全锁：
  - 只绑定 127.0.0.1（局域网其他电脑连不上）；
  - 除 GET /api/ping 外所有接口都要求 Authorization: Bearer <配对码>（配对码首次启动随机生成，存仓库外 bridge-config.json）；
  - 严格校验 Origin 白名单，处理 OPTIONS 预检并返回 Access-Control-Allow-Private-Network: true；
  - 所有写文件、跑同步、启动客户端接口参数走严格白名单（不拼 shell 命令），不接受网页传任意路径或任意命令。
"""

import argparse
import json
import os
import re
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

# 允许直接以脚本方式运行时导入同目录模块
sys.path.insert(0, str(Path(__file__).resolve().parent))

from kb_bridge_lib import (
    REPO_ROOT, SYNC_CENTER, DEFAULT_BASE_URL,
    load_or_create_config, save_config, is_origin_allowed,
    public_api_config, valid_base_url, mcp_entry_info,
    list_ai_assets, invalidate_ai_assets_cache, read_ai_asset_by_rel, build_skill_zip_bytes,
    client_availability, find_client_shortcut, write_workbuddy_project_mcp,
)

CFG = {}


def is_loopback_url(url: str) -> bool:
    return bool(re.match(r"^https?://(127\.0\.0\.1|localhost)(:\d+)?(/|$)", str(url or ""), re.I))


def make_opener(for_url: str):
    # 本机回环与国内模型接口默认直连，不走 Clash 等系统代理，防止代理拦截 127.0.0.1 或绕路失败
    if is_loopback_url(for_url) or "volces.com" in for_url or "deepseek.com" in for_url or "dashscope.aliyuncs.com" in for_url:
        return urllib.request.build_opener(urllib.request.ProxyHandler({}))
    return urllib.request.build_opener()


class BridgeHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "KBLocalBridge/1.0"

    def log_message(self, fmt, *args):
        # 控制台简洁日志，不打印请求体或 Authorization 头（防泄露密钥）
        sys.stderr.write("[kb-bridge] %s - %s\n" % (self.client_address[0], fmt % args))
        sys.stderr.flush()

    # ---------------- CORS 与通用响应辅助 ----------------

    def _cors_headers(self):
        origin = self.headers.get("Origin", "")
        if origin and is_origin_allowed(origin):
            self.send_header("Access-Control-Allow-Origin", origin)
            self.send_header("Vary", "Origin")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Authorization, Content-Type")
        self.send_header("Access-Control-Max-Age", "600")

    def _send_json(self, status: int, obj: dict, extra_headers: dict = None):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in (extra_headers or {}).items():
            self.send_header(k, v)
        self.end_headers()
        try:
            self.wfile.write(body)
        except Exception:
            pass

    def _read_json_body(self) -> dict:
        cl = int(self.headers.get("Content-Length") or 0)
        if cl <= 0:
            return {}
        if cl > 5 * 1024 * 1024:
            raise ValueError("请求体过大（最大 5MB）")
        raw = self.rfile.read(cl)
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("请求体必须是 JSON 对象")
        return data

    def _check_auth(self, path: str) -> bool:
        # ping 允许未带配对码探测（不返回任何敏感数据，方便前端区分「未启动」与「未配对」）
        if path == "/api/ping" and self.command == "GET":
            return True
        # Origin 非白名单直接拒绝（防恶意网站跨站请求本机桥接）
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self._send_json(403, {"ok": False, "error": "来源网站不在允许名单内（Origin 校验未通过）"})
            return False
        token = str(CFG.get("pair_token") or "")
        auth = self.headers.get("Authorization", "")
        expected = f"Bearer {token}"
        if not token or auth != expected:
            self._send_json(401, {"ok": False, "error": "配对码不正确或未填写，请在面板里输入本地小助手的配对码", "code": "UNAUTHORIZED"})
            return False
        return True

    # ---------------- 路由入口 ----------------

    def do_OPTIONS(self):
        origin = self.headers.get("Origin", "")
        if origin and not is_origin_allowed(origin):
            self.send_response(403)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self.send_response(204)
        self._cors_headers()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        try:
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path.rstrip("/") or "/"
            qs = urllib.parse.parse_qs(parsed.query)
            if not self._check_auth(path):
                return

            if path == "/api/ping":
                self._send_json(200, {"ok": True, "service": "kb-local-bridge", "version": "1.0", "auth_required": True})
                return

            if path == "/api/info":
                last_report = None
                rep_p = SYNC_CENTER / "last-sync-report.json"
                if rep_p.is_file():
                    try:
                        last_report = json.loads(rep_p.read_text(encoding="utf-8"))
                    except Exception:
                        pass
                info = mcp_entry_info()
                cfg_files = {}
                for fn in ("teleagent-mcp.json", "mcpServers-all.json", "workbuddy-mcp.json"):
                    p = SYNC_CENTER / "configs" / fn
                    if p.is_file():
                        cfg_files[fn] = {"path": str(p), "text": p.read_text(encoding="utf-8")}
                self._send_json(200, {
                    "ok": True,
                    "sync_center": str(SYNC_CENTER),
                    "repo_root": str(REPO_ROOT),
                    "mcp": info,
                    "mcp_config_files": cfg_files,
                    "api_config": public_api_config(CFG),
                    "clients_available": client_availability(),
                    "last_sync_report": last_report,
                    "workbuddy_sync_policy": "WorkBuddy 仅连接知识库 MCP，暂不参与规则与技能同步",
                })
                return

            if path == "/api/config":
                self._send_json(200, {"ok": True, "api_config": public_api_config(CFG)})
                return

            if path == "/api/ai-assets":
                assets = list_ai_assets()
                self._send_json(200, {"ok": True, "count": len(assets), "items": assets})
                return

            if path == "/api/ai-asset-file":
                rel = (qs.get("rel") or [""])[0]
                data = read_ai_asset_by_rel(rel)
                self._send_json(200, {"ok": True, "item": data})
                return

            if path == "/api/ai-asset-zip":
                rel = (qs.get("rel") or [""])[0]
                zb, filename = build_skill_zip_bytes(rel)
                self.send_response(200)
                self._cors_headers()
                self.send_header("Content-Type", "application/zip")
                self.send_header("Content-Length", str(len(zb)))
                ascii_fallback = re.sub(r"[^A-Za-z0-9_.-]", "-", filename)
                disp = f"attachment; filename=\"{ascii_fallback}\"; filename*=UTF-8''{urllib.parse.quote(filename)}"
                self.send_header("Content-Disposition", disp)
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(zb)
                return

            self._send_json(404, {"ok": False, "error": f"接口不存在: {path}"})
        except ValueError as ex:
            self._send_json(400, {"ok": False, "error": str(ex)})
        except FileNotFoundError as ex:
            self._send_json(404, {"ok": False, "error": str(ex)})
        except Exception as ex:
            self._send_json(500, {"ok": False, "error": f"本地服务处理出错：{ex}"})

    def do_POST(self):
        try:
            parsed = urllib.parse.urlsplit(self.path)
            path = parsed.path.rstrip("/") or "/"
            if not self._check_auth(path):
                return
            body = self._read_json_body()

            if path == "/api/config":
                if "api_key" in body:
                    ak = str(body.get("api_key") or "").strip()
                    # 忽略前端回显的脱敏占位符，防误覆盖真实 Key
                    if ak and not ak.startswith("****"):
                        CFG["api_key"] = ak
                    elif body.get("clear_api_key") is True:
                        CFG["api_key"] = ""
                if "base_url" in body:
                    bu = str(body.get("base_url") or "").strip() or DEFAULT_BASE_URL
                    if not valid_base_url(bu):
                        self._send_json(400, {"ok": False, "error": "模型接口地址必须以 https:// 开头（本机测试地址可用 http://127.0.0.1）"})
                        return
                    CFG["base_url"] = bu
                if "model" in body:
                    CFG["model"] = str(body.get("model") or "").strip()
                save_config(CFG)
                self._send_json(200, {"ok": True, "api_config": public_api_config(CFG), "message": "已保存到本机配置（不会上传 GitHub）"})
                return

            if path == "/api/chat":
                self._handle_chat(body)
                return

            if path == "/api/sync":
                mode = str(body.get("mode") or "dry-run").strip()
                if mode not in ("dry-run", "apply"):
                    self._send_json(400, {"ok": False, "error": "mode 只能是 dry-run 或 apply"})
                    return
                cmd = [sys.executable, str(REPO_ROOT / "tools" / "sync_ai_assets.py"), "--dry-run" if mode == "dry-run" else "--apply"]
                if body.get("include_all") is True:
                    cmd.append("--include-all-teleagent-skills")
                self._run_sync_cmd(cmd)
                return

            if path == "/api/sync-resolve":
                skill = str(body.get("skill") or "").strip()
                decision = str(body.get("decision") or "").strip().lower()
                if not skill or len(skill) > 80 or any(c in skill for c in ("/", "\\", "..", "\n", "\r", " ")):
                    self._send_json(400, {"ok": False, "error": "技能名称不合法"})
                    return
                if decision not in ("doubao", "teleagent", "keep"):
                    self._send_json(400, {"ok": False, "error": "decision 只能是 doubao / teleagent / keep"})
                    return
                cmd = [sys.executable, str(REPO_ROOT / "tools" / "sync_ai_assets.py"), "--resolve", f"{skill}={decision}"]
                if body.get("also_apply_merge") is True:
                    cmd.append("--apply")
                self._run_sync_cmd(cmd)
                return

            if path == "/api/workbuddy-mcp":
                res = write_workbuddy_project_mcp()
                self._send_json(200, res)
                return

            if path == "/api/launch-client":
                client = str(body.get("client") or "").strip().lower()
                lnk = find_client_shortcut(client)
                if not lnk:
                    self._send_json(404, {"ok": False, "error": "未在开始菜单找到该客户端快捷方式，请手动双击桌面图标打开"})
                    return
                os.startfile(str(lnk))  # 仅执行系统已存在的受信快捷方式，无命令行拼接
                self._send_json(200, {"ok": True, "message": "已为你唤起客户端"})
                return

            if path == "/api/open-sync-folder":
                SYNC_CENTER.mkdir(parents=True, exist_ok=True)
                os.startfile(str(SYNC_CENTER))
                self._send_json(200, {"ok": True})
                return

            self._send_json(404, {"ok": False, "error": f"接口不存在: {path}"})
        except ValueError as ex:
            self._send_json(400, {"ok": False, "error": str(ex)})
        except Exception as ex:
            self._send_json(500, {"ok": False, "error": f"操作失败：{ex}"})

    # ---------------- 具体业务实现 ----------------

    def _run_sync_cmd(self, cmd: list):
        env = dict(os.environ)
        env["PYTHONIOENCODING"] = "utf-8"
        try:
            proc = subprocess.run(
                cmd, cwd=str(REPO_ROOT), env=env,
                capture_output=True, timeout=180,
            )
            out = proc.stdout.decode("utf-8", errors="replace").strip()
            try:
                data = json.loads(out)
            except Exception:
                err_txt = proc.stderr.decode("utf-8", errors="replace")[-600:]
                self._send_json(500, {"ok": False, "error": "同步脚本未返回合法 JSON", "raw": out[-800:], "stderr": err_txt})
                return
            if proc.returncode == 0 and ('--apply' in cmd or '--resolve' in cmd):
                try:
                    invalidate_ai_assets_cache()
                except Exception:
                    pass
            self._send_json(200 if proc.returncode == 0 else 500, data)
        except subprocess.TimeoutExpired:
            self._send_json(504, {"ok": False, "error": "同步执行超过 180 秒未完成，已停止等待；可查看备份目录确认状态"})

    def _handle_chat(self, body: dict):
        messages = body.get("messages")
        if not isinstance(messages, list) or not messages:
            self._send_json(400, {"ok": False, "error": "缺少对话消息列表 messages"})
            return
        # 校验 messages 基本结构，避免注入非预期字段
        clean_msgs = []
        for m in messages[-60:]:
            if not isinstance(m, dict):
                continue
            role = str(m.get("role") or "user")
            if role not in ("system", "user", "assistant"):
                continue
            content = m.get("content")
            if not isinstance(content, str) or len(content) > 200000:
                continue
            clean_msgs.append({"role": role, "content": content})
        if not clean_msgs:
            self._send_json(400, {"ok": False, "error": "对话消息为空或格式不正确"})
            return

        req_key = str(body.get("api_key") or "").strip()
        api_key = req_key or str(CFG.get("api_key") or "").strip()
        base_url = str(body.get("base_url") or CFG.get("base_url") or DEFAULT_BASE_URL).strip()
        model = str(body.get("model") or CFG.get("model") or "").strip()

        # 测试/本机 mock 专用：若本机配置里指定了 mock_upstream_url，强制把上游导到该地址（只能通过本机改配置文件注入）
        mock_url = str(CFG.get("mock_upstream_url") or "").strip()
        if mock_url:
            chat_url = mock_url
            api_key = api_key or "mock-test-key"
            model = model or "mock-doubao"
        else:
            if not api_key:
                self._send_json(400, {
                    "ok": False,
                    "error": "还没有配置模型接口密钥（API Key）。请在右上角齿轮「接口设置」里填入火山方舟 API Key 与模型接入点 ID；不想配置 Key 也可以点下方「复制本次提问」贴到其他免费 AI 里问。",
                    "code": "NO_API_KEY",
                })
                return
            if not valid_base_url(base_url):
                self._send_json(400, {"ok": False, "error": "模型接口地址（Base URL）格式不正确，须为 https:// 开头的安全地址"})
                return
            if not model:
                self._send_json(400, {
                    "ok": False,
                    "error": "还没有填写模型名称或接入点 ID（Model / Endpoint ID）。请到火山方舟控制台「在线推理 → 推理接入点」复制形如 ep-xxxxxxxx 的接入点 ID，粘贴到「接口设置」的模型栏。",
                    "code": "NO_MODEL",
                })
                return
            if base_url.rstrip("/").endswith("/chat/completions"):
                chat_url = base_url.rstrip("/")
            else:
                chat_url = base_url.rstrip("/") + "/chat/completions"

        payload = {
            "model": model,
            "messages": clean_msgs,
            "stream": True,
        }
        if isinstance(body.get("temperature"), (int, float)):
            payload["temperature"] = max(0.0, min(2.0, float(body["temperature"])))

        req = urllib.request.Request(
            chat_url,
            data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "Accept": "text/event-stream",
            },
            method="POST",
        )
        opener = make_opener(chat_url)
        try:
            resp = opener.open(req, timeout=150)
        except urllib.error.HTTPError as he:
            err_body = b""
            try:
                err_body = he.read(4096)
            except Exception:
                pass
            raw_txt = err_body.decode("utf-8", errors="replace")
            detail = raw_txt
            try:
                ej = json.loads(raw_txt)
                detail = (ej.get("error", {}).get("message") if isinstance(ej.get("error"), dict) else None) or ej.get("message") or raw_txt
            except Exception:
                pass
            code = he.code
            hint = "请稍后再试。"
            if code in (401, 403):
                hint = "接口密钥无效或无权限：请检查 API Key 是否复制完整、是否已在火山方舟开通该模型服务。"
            elif code == 404:
                hint = "找不到模型或接入点：请检查「模型 / 接入点 ID」是否填的是控制台里形如 ep- 开头的接入点 ID（不是模型展示名）。"
            elif code == 429:
                hint = "触发限流或免费额度已用完：请稍等片刻，或在火山方舟控制台查看额度与「安心体验模式」状态。"
            self._send_json(code if 400 <= code < 600 else 502, {
                "ok": False,
                "error": f"模型接口返回错误（HTTP {code}）：{str(detail)[:400]}",
                "hint": hint,
            })
            return
        except Exception as ex:
            self._send_json(502, {
                "ok": False,
                "error": f"连接模型接口失败：{ex}",
                "hint": "请检查电脑网络是否正常、Base URL 是否填写正确（火山方舟默认 https://ark.cn-beijing.volces.com/api/v3）。",
            })
            return

        # SSE 流式透传：使用 HTTP/1.0 + 连接关闭标识，保证逐块实时 flush，流结束时干净 EOF
        self.protocol_version = "HTTP/1.0"
        self.close_connection = True
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "close")
        self.send_header("X-Accel-Buffering", "no")
        self._cors_headers()
        self.end_headers()
        try:
            while True:
                chunk = resp.read1(4096) if hasattr(resp, "read1") else resp.read(4096)
                if not chunk:
                    break
                self.wfile.write(chunk)
                self.wfile.flush()
            # 标准结束标记（部分上游不带 [DONE] 时兜底补上，重复发送 [DONE] 前端也会忽略）
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError):
            # 用户点了「停止生成」中断 fetch，属正常现象
            pass
        except Exception as ex:
            self.log_message("SSE stream interrupted: %s", ex)
        finally:
            try:
                resp.close()
            except Exception:
                pass


def main():
    parser = argparse.ArgumentParser(description="知识库本地 AI 桥接小助手（仅监听 127.0.0.1）")
    parser.add_argument("--port", type=int, default=int(os.environ.get("KB_BRIDGE_PORT", "18765")))
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--open-browser", action="store_true", help="启动后自动打开网页并自动带上配对码参数")
    parser.add_argument("--no-open-browser", action="store_true", help="禁止自动打开浏览器（测试脚本用）")
    args = parser.parse_args()

    if args.host != "127.0.0.1":
        print("出于安全考虑，本地桥接只允许绑定 127.0.0.1")
        sys.exit(2)

    global CFG
    CFG = load_or_create_config()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), BridgeHandler)
    server.daemon_threads = True

    pair = CFG["pair_token"]
    url_online = f"https://yjw256.github.io/knowledge-base/#/ai?pair={urllib.parse.quote(pair)}"

    print("=" * 64)
    print("  知识库本地 AI 小助手已启动（只监听本机 127.0.0.1，外网无法访问）")
    print(f"  监听地址：http://127.0.0.1:{args.port}")
    print(f"  本机配对码：{pair}")
    print(f"  本地同步中心：{SYNC_CENTER}")
    print("  使用方法：在网页「AI 助手」或「AI 工具与规则」页填入配对码即可连接。")
    print(f"  一键直达链接：{url_online}")
    print("  按 Ctrl+C 停止本地小助手。")
    print("=" * 64, flush=True)

    if args.open_browser and not args.no_open_browser:
        def _open_later():
            time.sleep(1.2)
            try:
                webbrowser.open(url_online)
            except Exception as ex:
                print(f"自动打开浏览器失败（可手动复制上方链接）：{ex}")
        threading.Thread(target=_open_later, daemon=True).start()

    try:
        server.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        print("\n正在关闭本地小助手……")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
