"""Thread-safe, in-memory registry of runs for the web UI.

The orchestrator runs in a worker thread; the web layer reads events/results
from here to stream progress and show artifacts. Kept-open browser sessions
are parked here so they can be closed later.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Optional

from .models import ProgressEvent, RunResult


@dataclass
class RunRecord:
    run_id: str
    company_name: str
    events: list[ProgressEvent] = field(default_factory=list)
    result: Optional[RunResult] = None
    session: object = None  # an open BrowserSession, if keep_open kicked in
    done: bool = False


class RunStore:
    def __init__(self) -> None:
        self._records: dict[str, RunRecord] = {}
        self._lock = threading.Lock()

    def create(self, run_id: str, company_name: str) -> RunRecord:
        with self._lock:
            record = RunRecord(run_id=run_id, company_name=company_name)
            self._records[run_id] = record
            return record

    def get(self, run_id: str) -> Optional[RunRecord]:
        with self._lock:
            return self._records.get(run_id)

    def add_event(self, event: ProgressEvent) -> None:
        with self._lock:
            record = self._records.get(event.run_id)
            if record is not None:
                record.events.append(event)

    def set_session(self, run_id: str, session: object) -> None:
        with self._lock:
            record = self._records.get(run_id)
            if record is not None:
                record.session = session

    def finish(self, run_id: str, result: RunResult) -> None:
        with self._lock:
            record = self._records.get(run_id)
            if record is not None:
                record.result = result
                record.done = True

    def close_session(self, run_id: str) -> bool:
        """Close a parked browser session, if any. Returns True if closed."""
        with self._lock:
            record = self._records.get(run_id)
            session = record.session if record else None
            if record is not None:
                record.session = None
        if session is not None and hasattr(session, "close"):
            session.close()
            return True
        return False
