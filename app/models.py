"""Plain data structures shared across the app. No behavior beyond parsing."""

from __future__ import annotations

import time
from dataclasses import dataclass, field
from typing import Any, Literal, Optional


@dataclass
class Site:
    """An individual project/site belonging to a company (all optional)."""

    site_name: str = ""
    location: str = ""
    lat: Optional[float] = None
    lon: Optional[float] = None
    commodity: str = ""


@dataclass
class Company:
    """A company the bot can build a map for.

    Only ``name`` is required. ``search_terms`` is what actually gets typed
    into explorationmaps.com's search box; it defaults to ``[name]``.
    """

    name: str
    aliases: list[str] = field(default_factory=list)
    search_terms: list[str] = field(default_factory=list)
    hq_location: str = ""
    commodities: list[str] = field(default_factory=list)
    sites: list[Site] = field(default_factory=list)
    map_notes: str = ""
    extra: dict[str, Any] = field(default_factory=dict)

    def __post_init__(self) -> None:
        # If the user didn't specify what to type into the site, use the name.
        if not self.search_terms:
            self.search_terms = [self.name]

    @property
    def primary_search_term(self) -> str:
        return self.search_terms[0] if self.search_terms else self.name


@dataclass
class Artifact:
    """An output produced by a run (a screenshot, a saved URL, etc.)."""

    type: Literal["png", "pdf", "url", "html"]
    label: str
    # For files this is a path (relative to outputs dir); for "url" it's the URL.
    location: str


ProgressStatus = Literal["started", "ok", "failed", "info"]


@dataclass
class ProgressEvent:
    """A single step update, streamed to the web UI."""

    run_id: str
    stage: str
    status: ProgressStatus
    message: str = ""
    ts: float = field(default_factory=time.time)

    def to_dict(self) -> dict[str, Any]:
        return {
            "run_id": self.run_id,
            "stage": self.stage,
            "status": self.status,
            "message": self.message,
            "ts": self.ts,
        }


RunStatus = Literal["running", "succeeded", "failed"]


@dataclass
class RunResult:
    """The outcome of one map job."""

    run_id: str
    company_name: str
    status: RunStatus = "running"
    artifacts: list[Artifact] = field(default_factory=list)
    error: str = ""
    started_at: float = field(default_factory=time.time)
    finished_at: Optional[float] = None

    @property
    def duration_s(self) -> Optional[float]:
        if self.finished_at is None:
            return None
        return round(self.finished_at - self.started_at, 2)

    def to_dict(self) -> dict[str, Any]:
        return {
            "run_id": self.run_id,
            "company_name": self.company_name,
            "status": self.status,
            "artifacts": [a.__dict__ for a in self.artifacts],
            "error": self.error,
            "started_at": self.started_at,
            "finished_at": self.finished_at,
            "duration_s": self.duration_s,
        }
