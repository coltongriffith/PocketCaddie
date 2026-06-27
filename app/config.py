"""Application settings, loaded from environment / .env with sane defaults.

Everything the rest of the app needs to be configured lives here, in one
frozen ``Settings`` object, so there is a single source of truth.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

# Project root = the directory that contains this "app" package.
ROOT_DIR = Path(__file__).resolve().parent.parent

# Load .env (if present) once, at import time. Values already in the real
# environment win over .env, which is the usual expectation.
load_dotenv(ROOT_DIR / ".env")


def _get(name: str, default: str) -> str:
    value = os.getenv(name)
    return value if value not in (None, "") else default


def _get_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw in (None, ""):
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _get_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw in (None, ""):
        return default
    try:
        return int(raw)
    except ValueError:
        return default


def _resolve(path_str: str) -> Path:
    """Resolve a possibly-relative path against the project root."""
    p = Path(path_str)
    return p if p.is_absolute() else (ROOT_DIR / p)


@dataclass(frozen=True)
class Settings:
    base_url: str
    headless: bool
    keep_open: bool
    slowmo_ms: int
    chromium_path: str
    companies_file: Path
    outputs_dir: Path
    default_timeout_ms: int
    nav_timeout_ms: int
    web_host: str
    web_port: int
    log_level: str


def load_settings() -> Settings:
    """Build a Settings object from the current environment."""
    return Settings(
        base_url=_get("EXPLORATION_BASE_URL", "https://explorationmaps.com"),
        headless=_get_bool("HEADLESS", False),
        keep_open=_get_bool("KEEP_OPEN", True),
        slowmo_ms=_get_int("SLOWMO_MS", 0),
        # Empty by default: let Playwright auto-discover the browser installed
        # by `playwright install chromium`. Set CHROMIUM_PATH only to pin a
        # specific binary.
        chromium_path=_get("CHROMIUM_PATH", ""),
        companies_file=_resolve(_get("COMPANIES_FILE", "data/companies.json")),
        outputs_dir=_resolve(_get("OUTPUTS_DIR", "outputs")),
        default_timeout_ms=_get_int("DEFAULT_TIMEOUT_MS", 30000),
        nav_timeout_ms=_get_int("NAV_TIMEOUT_MS", 45000),
        web_host=_get("WEB_HOST", "127.0.0.1"),
        web_port=_get_int("WEB_PORT", 8000),
        log_level=_get("LOG_LEVEL", "INFO").upper(),
    )
