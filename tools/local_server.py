#!/usr/bin/env python3
"""Local-only static server for the personal knowledge base website.

Binds strictly to 127.0.0.1:8080. Serves docs/ at the site root, supports
byte ranges (for PDF viewing in the browser), and exposes a tiny health
endpoint for the Windows start/stop scripts.
"""
from __future__ import annotations

import atexit
import json
import mimetypes
import os
import re
import sys
import threading
import time
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

BASE_DIR = Path(__file__).resolve().parent.parent
DOCS_DIR = BASE_DIR / "docs"
RUNTIME_DIR = BASE_DIR / ".local-site"
PID_FILE = RUNTIME_DIR / "server.pid"
LOG_FILE = RUNTIME_DIR / "server.log"
HOST = "127.0.0.1"
PORT = 8080
HEALTH_PATH = "/__kb_local/health"
APP_ID = "knowledge-base-local"
MAX_LOG_BYTES = 2 * 1024 * 1024
CHUNK_SIZE = 256 * 1024

MIME_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".htm": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".webmanifest": "application/manifest+json; charset=utf-8",
    ".md": "text/markdown; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".wasm": "application/wasm",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".mp3": "audio/mpeg",
    ".mp4": "video/mp4",
}

_log_lock = threading.Lock()


def log_line(message: str) -> None:
    try:
        RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
        with _log_lock:
            with LOG_FILE.open("a", encoding="utf-8") as f:
                f.write(time.strftime("%Y-%m-%d %H:%M:%S ") + message.rstrip() + "\n")
    except Exception:
        pass


def trim_log() -> None:
    try:
        if LOG_FILE.exists() and LOG_FILE.stat().st_size > MAX_LOG_BYTES:
            tail = LOG_FILE.read_bytes()[-MAX_LOG_BYTES // 2:]
            LOG_FILE.write_bytes(tail)
    except Exception:
        pass


def load_book_allowlist() -> dict[str, Path]:
    """Allow the local PDF/ebook files referenced as ../... by docs/data/books.js.

    Those links resolve to the site root when the page is served from docs/.
    Only exact paths listed in books.js are exposed; nothing else outside docs/ is served.
    """
    books_js = DOCS_DIR / "data" / "books.js"
    allowed: dict[str, Path] = {}
    try:
        text = books_js.read_text(encoding="utf-8")
        match = re.search(r"window\.DB_BOOKS\s*=\s*(\[.*\]);", text, re.S)
        if not match:
            return allowed
        books = json.loads(match.group(1))
    except Exception as exc:
        log_line(f"WARN could not read books.js allowlist: {exc}")
        return allowed

    for book in books:
        rel = str(book.get("file") or "")
        if not rel.startswith("../"):
            continue
        try:
            target = (DOCS_DIR / rel).resolve()
            target.relative_to(BASE_DIR)
            if target.is_file():
                allowed[target.relative_to(BASE_DIR).as_posix()] = target
        except Exception:
            continue
    return allowed


BOOK_ALLOWLIST = load_book_allowlist()


def guess_mime(path: Path) -> str:
    ext = path.suffix.lower()
    if ext in MIME_TYPES:
        return MIME_TYPES[ext]
    guessed, _ = mimetypes.guess_type(str(path))
    return guessed or "application/octet-stream"


def parse_range(header: str, size: int):
    """Return (start, end), None to ignore, or 'invalid' for 416."""
    if not header:
        return None
    header = header.strip()
    if not header.lower().startswith("bytes="):
        return None
    spec = header[6:].split(",", 1)[0].strip()
    if "-" not in spec:
        return None
    start_s, end_s = spec.split("-", 1)
    try:
        if start_s == "":
            length = int(end_s)
            if length <= 0:
                return "invalid"
            start = max(size - length, 0)
            end = size - 1
        else:
            start = int(start_s)
            if start < 0 or start >= size:
                return "invalid"
            end = int(end_s) if end_s else size - 1
            if end < start:
                return "invalid"
            end = min(end, size - 1)
        return start, end
    except Exception:
        return None


class LocalServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

    def handle_error(self, request, client_address):
        exc_type, exc, _tb = sys.exc_info()
        log_line(f"ERROR {client_address}: {exc_type.__name__ if exc_type else 'Error'}: {exc}")


class Handler(BaseHTTPRequestHandler):
    server_version = "KnowledgeBaseLocal/1.0"
    protocol_version = "HTTP/1.1"
    timeout = 60

    def do_GET(self):
        self._handle(head_only=False)

    def do_HEAD(self):
        self._handle(head_only=True)

    def log_message(self, fmt, *args):
        # Keep a small local log instead of writing to a hidden console.
        try:
            log_line("REQ " + (fmt % args))
        except Exception:
            pass

    def _send_headers(self, code, content_type, length, extra=None, head_only=False):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        if extra:
            for key, value in extra.items():
                self.send_header(key, value)
        self.end_headers()

    def _send_bytes(self, code, body: bytes, content_type: str, head_only=False, extra=None):
        self._send_headers(code, content_type, len(body), extra=extra, head_only=head_only)
        if not head_only:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _send_error(self, code, message, head_only=False, extra=None):
        body = (
            "<!doctype html><meta charset='utf-8'><title>本地知识库</title>"
            "<style>body{font-family:'Microsoft YaHei',sans-serif;padding:40px;line-height:1.8;color:#333}"
            "code{background:#f3ead9;padding:2px 6px;border-radius:4px}</style>"
            f"<h1>{int(code)}</h1><p>{message}</p>"
        ).encode("utf-8")
        self._send_bytes(code, body, "text/html; charset=utf-8", head_only=head_only, extra=extra)

    def _resolve_request(self, raw_path: str):
        try:
            decoded = unquote(raw_path, errors="strict")
        except UnicodeDecodeError:
            return None, "网址编码无法解析。"
        if "\x00" in decoded:
            return None, "网址中包含非法字符。"
        decoded = decoded.replace("\\", "/")
        parts = [p for p in decoded.split("/") if p not in ("", ".")]
        if any(p == ".." for p in parts):
            return None, "不允许访问站点目录以外的路径。"

        if not parts:
            candidate = DOCS_DIR / "index.html"
        else:
            candidate = DOCS_DIR.joinpath(*parts)
            try:
                candidate = candidate.resolve()
                candidate.relative_to(DOCS_DIR)
            except Exception:
                candidate = None

        if candidate is not None and candidate.is_dir():
            index = candidate / "index.html"
            if index.is_file():
                candidate = index
            else:
                candidate = None

        if candidate is not None and candidate.is_file():
            return candidate, None

        # E-books are linked as ../xxx.pdf relative to docs/index.html. Browsers
        # normalize that to /xxx.pdf at the site root, so map only whitelisted books.
        if parts:
            url_rel = "/".join(parts)
            fallback = BOOK_ALLOWLIST.get(url_rel)
            if fallback is not None and fallback.is_file():
                return fallback, None

        return None, "文件不存在。"

    def _enforce_canonical_host(self, head_only=False) -> bool:
        """Only serve the canonical origin http://127.0.0.1:8080.

        localhost / [::1] are redirected to 127.0.0.1 so browsers never split
        localStorage across two origins; unknown Host headers are rejected.
        """
        raw_host = (self.headers.get("Host") or "").strip().lower()
        if raw_host.startswith("["):
            hostname, _, rest = raw_host[1:].partition("]")
            port = rest[1:] if rest.startswith(":") else ""
        else:
            hostname, _, port = raw_host.partition(":")

        if hostname == HOST and port in ("", str(PORT)):
            return True

        if hostname in ("localhost", "::1"):
            location = f"http://{HOST}:{PORT}{self.path}"
            self._send_bytes(
                HTTPStatus.TEMPORARY_REDIRECT,
                b"",
                "text/plain; charset=utf-8",
                head_only=head_only,
                extra={"Location": location},
            )
            return False

        self._send_error(
            HTTPStatus.FORBIDDEN,
            f"仅允许本机访问：请使用 http://{HOST}:{PORT}/。",
            head_only=head_only,
        )
        return False

    def _handle(self, head_only=False):
        if not self._enforce_canonical_host(head_only=head_only):
            return
        parsed = urlsplit(self.path)
        raw_path = parsed.path or "/"

        if raw_path == HEALTH_PATH:
            payload = json.dumps(
                {
                    "ok": True,
                    "app": APP_ID,
                    "root": str(BASE_DIR),
                    "pid": os.getpid(),
                    "port": PORT,
                },
                ensure_ascii=False,
            ).encode("utf-8")
            self._send_bytes(HTTPStatus.OK, payload, "application/json; charset=utf-8", head_only=head_only)
            return

        if raw_path == "/favicon.ico":
            ico = DOCS_DIR / "icons" / "icon.ico"
            if ico.is_file():
                self._serve_file(ico, head_only=head_only)
                return

        path, error = self._resolve_request(raw_path)
        if path is None:
            self._send_error(HTTPStatus.NOT_FOUND, error or "文件不存在。", head_only=head_only)
            return

        self._serve_file(path, head_only=head_only)

    def _serve_file(self, path: Path, head_only=False):
        try:
            stat = path.stat()
        except OSError:
            self._send_error(HTTPStatus.NOT_FOUND, "文件不存在。", head_only=head_only)
            return
        if not path.is_file():
            self._send_error(HTTPStatus.NOT_FOUND, "文件不存在。", head_only=head_only)
            return

        size = stat.st_size
        content_type = guess_mime(path)
        range_result = parse_range(self.headers.get("Range", ""), size)
        if range_result == "invalid":
            self._send_error(
                HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE,
                "请求的文件范围无效。",
                head_only=head_only,
                extra={"Content-Range": f"bytes */{size}"},
            )
            return

        extra = {"Accept-Ranges": "bytes"}
        if range_result is not None:
            start, end = range_result
            length = end - start + 1
            extra["Content-Range"] = f"bytes {start}-{end}/{size}"
            self._send_headers(HTTPStatus.PARTIAL_CONTENT, content_type, length, extra=extra, head_only=head_only)
            if head_only:
                return
            try:
                with path.open("rb") as f:
                    f.seek(start)
                    remaining = length
                    while remaining > 0:
                        chunk = f.read(min(CHUNK_SIZE, remaining))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        remaining -= len(chunk)
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass
            return

        self._send_headers(HTTPStatus.OK, content_type, size, extra=extra, head_only=head_only)
        if head_only:
            return
        try:
            with path.open("rb") as f:
                while True:
                    chunk = f.read(CHUNK_SIZE)
                    if not chunk:
                        break
                    self.wfile.write(chunk)
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def write_pid() -> None:
    RUNTIME_DIR.mkdir(parents=True, exist_ok=True)
    PID_FILE.write_text(str(os.getpid()), encoding="ascii")


def remove_pid() -> None:
    try:
        if PID_FILE.exists() and PID_FILE.read_text(encoding="ascii").strip() == str(os.getpid()):
            PID_FILE.unlink()
    except Exception:
        pass


def main() -> int:
    if not DOCS_DIR.is_dir() or not (DOCS_DIR / "index.html").is_file():
        log_line(f"ERROR docs directory missing: {DOCS_DIR}")
        return 2

    trim_log()
    atexit.register(remove_pid)
    try:
        httpd = LocalServer((HOST, PORT), Handler)
    except OSError as exc:
        log_line(f"ERROR cannot listen on {HOST}:{PORT}: {exc}")
        return 3

    write_pid()
    log_line(f"START pid={os.getpid()} listening=http://{HOST}:{PORT}/ docs={DOCS_DIR} books={len(BOOK_ALLOWLIST)}")
    try:
        httpd.serve_forever(poll_interval=0.25)
    except KeyboardInterrupt:
        pass
    except Exception as exc:
        log_line(f"ERROR server loop: {exc}")
        return 4
    finally:
        httpd.server_close()
        remove_pid()
        log_line("STOP")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
