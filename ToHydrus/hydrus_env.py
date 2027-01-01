"""Hydrus 接続設定の読み込み（APIキーはコードに直書きせず .env / 環境変数で渡す）。"""
from __future__ import annotations

import os
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
            value = value[1:-1]
        if key and key not in os.environ:
            os.environ[key] = value


def get_hydrus_config() -> tuple[str, str]:
    """(api_key, api_url) を返す。未設定なら分かりやすいエラーを出す。"""
    here = Path(__file__).resolve().parent
    # ToHydrus/.env → プロジェクトルートの .env の順に読む（既存の環境変数を優先）
    _load_dotenv(here / ".env")
    _load_dotenv(here.parent / ".env")

    url = os.environ.get("HYDRUS_API_URL", "http://localhost:45869").rstrip("/")
    key = os.environ.get("HYDRUS_API_KEY", "").strip()
    if not key:
        raise RuntimeError(
            "HYDRUS_API_KEY が未設定です。.env に HYDRUS_API_KEY=*** を設定するか、"
            "環境変数で指定してください（Hydrus の設定画面で発行できます）。"
        )
    return key, url
