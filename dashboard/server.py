#!/usr/bin/env python3
"""
Servidor HTTP leve (Python stdlib, sem dependências externas) para o
Dashboard Disciplinar — Brasileirão Série A 2026.

Serve os arquivos estáticos em ./public e os dados consolidados em ./data.
Compatível com execução local e deploy em VPS (direto ou atrás de Nginx/Caddy).
"""

from __future__ import annotations

import argparse
import hmac
import json
import mimetypes
import os
import subprocess
import sys
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
EXTRACT_SCRIPT = BASE_DIR / "scripts" / "extract_cards.py"

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("application/json", ".json")
mimetypes.add_type("text/csv; charset=utf-8", ".csv")


class DashboardHandler(BaseHTTPRequestHandler):
    server_version = "BrasileiraoDashboard/1.0"

    def log_message(self, format: str, *args) -> None:
        # Log compacto para stdout
        sys.stdout.write(f"[{self.log_date_time_string()}] {self.address_string()} - {format % args}\n")
        sys.stdout.flush()

    def _send_json(self, payload: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def _serve_file(self, target: Path, cache_control: str = "no-cache, must-revalidate") -> None:
        if not target.exists() or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "Arquivo não encontrado")
            return
        ctype, _ = mimetypes.guess_type(str(target))
        if ctype is None:
            ctype = "application/octet-stream"
        if ctype.startswith("text/") or ctype == "application/javascript":
            if "charset=" not in ctype:
                ctype += "; charset=utf-8"
        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        req_path = unquote(parsed.path)

        if req_path == "/api/health":
            self._send_json({"status": "ok", "data_ready": (DATA_DIR / "cartoes.json").exists()})
            return

        if req_path == "/api/validacao":
            vfile = DATA_DIR / "validacao.json"
            if not vfile.exists():
                self._send_json({"error": "validacao.json não encontrado"}, HTTPStatus.NOT_FOUND)
                return
            self._serve_file(vfile, cache_control="no-cache")
            return

        if req_path.startswith("/data/"):
            rel = req_path[len("/data/"):].lstrip("/")
            candidate = (DATA_DIR / rel).resolve()
            if DATA_DIR.resolve() not in candidate.parents:
                self.send_error(HTTPStatus.FORBIDDEN)
                return
            self._serve_file(candidate, cache_control="no-cache")
            return

        # Arquivos estáticos em public/
        if req_path == "/" or req_path == "":
            self._serve_file(PUBLIC_DIR / "index.html", cache_control="no-cache")
            return

        rel = req_path.lstrip("/")
        candidate = (PUBLIC_DIR / rel).resolve()
        if PUBLIC_DIR.resolve() not in candidate.parents and candidate != PUBLIC_DIR.resolve():
            self.send_error(HTTPStatus.FORBIDDEN)
            return
        if candidate.is_file():
            self._serve_file(candidate)
            return

        # SPA fallback
        self._serve_file(PUBLIC_DIR / "index.html", cache_control="no-cache")

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        if parsed.path == "/api/refresh":
            refresh_token = os.environ.get("DASHBOARD_REFRESH_TOKEN", "")
            authorization = self.headers.get("Authorization", "")
            expected = f"Bearer {refresh_token}" if refresh_token else ""
            if not expected or not hmac.compare_digest(
                authorization.encode("utf-8"), expected.encode("utf-8")
            ):
                self._send_json(
                    {"ok": False, "error": "Atualização desativada ou não autorizada"},
                    HTTPStatus.UNAUTHORIZED,
                )
                return
            if not EXTRACT_SCRIPT.exists():
                self._send_json({"ok": False, "error": "Script de extração não encontrado"}, HTTPStatus.NOT_FOUND)
                return
            proc = subprocess.run([sys.executable, str(EXTRACT_SCRIPT)], capture_output=True)
            if proc.returncode != 0:
                err = proc.stderr.decode("utf-8", errors="replace")
                self._send_json({"ok": False, "error": err}, HTTPStatus.INTERNAL_SERVER_ERROR)
                return
            vfile = DATA_DIR / "validacao.json"
            meta = json.loads(vfile.read_text(encoding="utf-8")).get("meta", {}) if vfile.exists() else {}
            self._send_json({"ok": True, "meta": meta})
            return
        self.send_error(HTTPStatus.METHOD_NOT_ALLOWED)


def main() -> None:
    parser = argparse.ArgumentParser(description="Servidor do Dashboard Brasileirão Série A 2026")
    parser.add_argument("--host", default=os.environ.get("HOST", "0.0.0.0"), help="Endereço de escuta (padrão: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8080")), help="Porta HTTP (padrão: 8080)")
    args = parser.parse_args()

    if not (DATA_DIR / "cartoes.json").exists():
        print("Dados consolidados não encontrados. Executando extração inicial...")
        subprocess.run([sys.executable, str(EXTRACT_SCRIPT)], check=True)

    server = ThreadingHTTPServer((args.host, args.port), DashboardHandler)
    print(f"Dashboard disponível em http://localhost:{args.port} (bind {args.host}:{args.port})")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nEncerrando servidor...")
        server.server_close()


if __name__ == "__main__":
    main()
