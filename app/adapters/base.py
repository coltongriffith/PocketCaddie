"""The contract every site adapter implements, plus shared helpers.

The orchestrator depends only on this interface, never on a specific site.
Concrete adapters (e.g. ExplorationMapsAdapter) live alongside this file.
"""

from __future__ import annotations

import logging
from abc import ABC, abstractmethod
from pathlib import Path

from playwright.sync_api import Page

from ..config import Settings
from ..models import Artifact, Company

log = logging.getLogger(__name__)


class AdapterStepError(Exception):
    """A site step failed (usually a selector that no longer matches).

    Carries which step and which selector failed so the message points
    straight at what to re-calibrate.
    """

    def __init__(self, step: str, selector: str, message: str):
        self.step = step
        self.selector = selector
        super().__init__(f"[{step}] {message} (selector: {selector!r})")


class SiteAdapter(ABC):
    """Drives one website to search for a company and capture a map."""

    def __init__(self, page: Page, settings: Settings):
        self.page = page
        self.settings = settings

    @abstractmethod
    def open(self) -> None:
        """Navigate to the site and get it ready for searching."""

    @abstractmethod
    def search_company(self, company: Company) -> None:
        """Type the company's search term and run the search."""

    @abstractmethod
    def build_map(self, company: Company) -> None:
        """Turn the search result into a finished, rendered map view."""

    @abstractmethod
    def capture(self, out_dir: Path) -> list[Artifact]:
        """Save the finished map (at minimum a PNG screenshot)."""

    # ---- shared, non-abstract helpers -------------------------------------

    def screenshot(self, path: Path, full_page: bool = True) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        self.page.screenshot(path=str(path), full_page=full_page)

    def capture_failure(self, out_dir: Path, step: str) -> list[Artifact]:
        """Best-effort screenshot + HTML dump to aid re-calibration."""
        artifacts: list[Artifact] = []
        out_dir.mkdir(parents=True, exist_ok=True)
        png = out_dir / f"FAIL_{step}.png"
        html = out_dir / f"FAIL_{step}.html"
        try:
            self.page.screenshot(path=str(png), full_page=True)
            artifacts.append(Artifact(type="png", label=f"failure screenshot ({step})", location=png.name))
        except Exception as exc:  # pragma: no cover - page may be unusable
            log.debug("Could not screenshot failure: %s", exc)
        try:
            html.write_text(self.page.content(), encoding="utf-8")
            artifacts.append(Artifact(type="html", label=f"failure page HTML ({step})", location=html.name))
        except Exception as exc:  # pragma: no cover
            log.debug("Could not dump failure HTML: %s", exc)
        return artifacts
