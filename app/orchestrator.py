"""Tie everything together for a single map job.

company name -> look up in data file -> launch browser -> drive the site ->
capture a PNG. Emits ProgressEvents along the way and always writes a
result.json + run.log under outputs/<run_id>/.

The same function powers both the CLI and the web UI; only the callbacks
differ.
"""

from __future__ import annotations

import json
import logging
import re
import time
from datetime import datetime
from pathlib import Path
from typing import Callable, Optional

from .adapters.base import AdapterStepError
from .adapters.exploration_maps import ExplorationMapsAdapter
from .browser import BrowserSession
from .config import Settings
from .data_loader import CompanyNotFoundError, CompanyStore
from .logging_setup import add_run_file_handler, remove_handler
from .models import Artifact, ProgressEvent, RunResult

log = logging.getLogger(__name__)

ProgressCb = Callable[[ProgressEvent], None]
SessionSink = Callable[[BrowserSession], None]

# The ordered stages a run moves through (handy for the UI checklist).
STAGES = ["lookup", "launch", "open", "search", "build", "capture", "done"]


def _slug(text: str) -> str:
    text = re.sub(r"[^a-zA-Z0-9]+", "-", text.strip().lower()).strip("-")
    return text or "company"


def _new_run_id(company_name: str) -> str:
    return f"{datetime.now():%Y%m%d-%H%M%S}-{_slug(company_name)}"


def run_map_job(
    company_name: str,
    settings: Settings,
    progress_cb: Optional[ProgressCb] = None,
    dry_run: bool = False,
    run_id: Optional[str] = None,
    session_sink: Optional[SessionSink] = None,
) -> RunResult:
    """Run one map job end to end and return its RunResult.

    If ``settings.keep_open`` is set (and not a dry run) and a ``session_sink``
    is provided, the still-open browser session is handed to the sink instead
    of being closed, so the caller can let the user keep using it.
    """
    run_id = run_id or _new_run_id(company_name)
    run_dir = settings.outputs_dir / run_id
    run_dir.mkdir(parents=True, exist_ok=True)
    log_handler = add_run_file_handler(run_dir, settings.log_level)

    result = RunResult(run_id=run_id, company_name=company_name)
    session: Optional[BrowserSession] = None
    adapter: Optional[ExplorationMapsAdapter] = None
    hand_off_session = False

    def emit(stage: str, status: str, message: str = "") -> None:
        event = ProgressEvent(run_id=run_id, stage=stage, status=status, message=message)
        log.info("[%s] %s %s", stage, status, message)
        if progress_cb is not None:
            try:
                progress_cb(event)
            except Exception as exc:  # pragma: no cover - never let UI break the run
                log.debug("progress_cb error: %s", exc)

    try:
        # 1. Look up the company in the data file.
        emit("lookup", "started", f"Looking up '{company_name}'")
        store = CompanyStore.from_file(settings.companies_file)
        try:
            company = store.find(company_name)
        except CompanyNotFoundError as exc:
            result.status = "failed"
            result.error = str(exc)
            emit("lookup", "failed", str(exc))
            return result
        emit("lookup", "ok", f"Matched '{company.name}'")

        # 2. Launch the browser.
        emit("launch", "started", "Launching browser")
        session = BrowserSession(settings)
        session.start()
        adapter = ExplorationMapsAdapter(session.page, settings)
        emit("launch", "ok", "Browser ready")

        # 3. Open the site.
        emit("open", "started", f"Opening {settings.base_url}")
        adapter.open()
        emit("open", "ok", "Site loaded")

        # 4 & 5. Search + build (skipped in dry runs).
        if dry_run:
            emit("search", "info", "dry run: skipping search")
            emit("build", "info", "dry run: skipping map build")
        else:
            emit("search", "started", f"Searching '{company.primary_search_term}'")
            adapter.search_company(company)
            emit("search", "ok", "Search submitted")

            emit("build", "started", "Building map")
            adapter.build_map(company)
            emit("build", "ok", "Map rendered")

        # 6. Capture the deliverable.
        emit("capture", "started", "Capturing map")
        if dry_run:
            landing = run_dir / "landing.png"
            adapter.screenshot(landing, full_page=True)
            result.artifacts.append(Artifact("png", "landing page screenshot", landing.name))
        else:
            result.artifacts.extend(adapter.capture(run_dir))
        emit("capture", "ok", f"Saved {len(result.artifacts)} artifact(s)")

        result.status = "succeeded"

        # Keep the browser open for review if requested. Only meaningful with a
        # visible window, so headless runs always close.
        if settings.keep_open and not settings.headless and not dry_run and session_sink is not None:
            hand_off_session = True

        emit("done", "ok", "Finished")

    except AdapterStepError as exc:
        result.status = "failed"
        result.error = str(exc)
        emit(exc.step, "failed", str(exc))
        if adapter is not None:
            result.artifacts.extend(adapter.capture_failure(run_dir, exc.step))
        emit("done", "failed", str(exc))
    except Exception as exc:  # noqa: BLE001 - report any failure cleanly
        result.status = "failed"
        result.error = f"{type(exc).__name__}: {exc}"
        log.exception("Run %s failed", run_id)
        emit("error", "failed", result.error)
        if adapter is not None:
            result.artifacts.extend(adapter.capture_failure(run_dir, "error"))
        emit("done", "failed", result.error)
    finally:
        result.finished_at = time.time()
        try:
            (run_dir / "result.json").write_text(json.dumps(result.to_dict(), indent=2), encoding="utf-8")
        except Exception as exc:  # pragma: no cover
            log.debug("Could not write result.json: %s", exc)

        if session is not None:
            if hand_off_session and session_sink is not None:
                log.info("Leaving browser open for review (run %s).", run_id)
                session_sink(session)
            else:
                session.close()

        remove_handler(log_handler)

    return result
