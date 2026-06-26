"""Logging configuration: console always, plus an optional per-run file.

The same console handler is shared across runs; ``add_run_file_handler``
attaches a file handler scoped to one run's output directory and returns it
so the caller can detach it when the run finishes.
"""

from __future__ import annotations

import logging
from pathlib import Path

_LOG_FORMAT = "%(asctime)s %(levelname)-7s %(name)s | %(message)s"
_DATE_FORMAT = "%H:%M:%S"
_configured = False


def configure_root(level: str = "INFO") -> None:
    """Configure the root logger's console handler exactly once."""
    global _configured
    if _configured:
        logging.getLogger().setLevel(level)
        return

    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter(_LOG_FORMAT, _DATE_FORMAT))

    root = logging.getLogger()
    root.setLevel(level)
    root.addHandler(handler)
    _configured = True


def add_run_file_handler(run_dir: Path, level: str = "INFO") -> logging.Handler:
    """Attach a file handler writing to ``<run_dir>/run.log``; return it."""
    run_dir.mkdir(parents=True, exist_ok=True)
    handler = logging.FileHandler(run_dir / "run.log", encoding="utf-8")
    handler.setLevel(level)
    handler.setFormatter(logging.Formatter(_LOG_FORMAT, _DATE_FORMAT))
    logging.getLogger().addHandler(handler)
    return handler


def remove_handler(handler: logging.Handler) -> None:
    """Detach and close a previously added handler."""
    logging.getLogger().removeHandler(handler)
    handler.close()
