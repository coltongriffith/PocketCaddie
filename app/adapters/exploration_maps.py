"""The explorationmaps.com adapter.

All site knowledge comes from selectors.py. The flow is: open -> search the
company name -> build (open the result/let the map render) -> capture a PNG.

Because the live DOM couldn't be inspected up front, every interaction:
  * tries a list of fallback selectors and uses the first that's visible,
  * waits explicitly (never sleeps),
  * raises a clear AdapterStepError naming the step + selector on failure.
Run the codegen calibration (tools/calibrate.md) and refine selectors.py.
"""

from __future__ import annotations

import logging
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import Locator, TimeoutError as PWTimeout

from ..models import Artifact, Company
from . import selectors as sel
from .base import AdapterStepError, SiteAdapter

log = logging.getLogger(__name__)


class ExplorationMapsAdapter(SiteAdapter):
    def open(self) -> None:
        if sel.BASE_PATH in ("", "/"):
            url = self.settings.base_url
        else:
            url = urljoin(self.settings.base_url.rstrip("/") + "/", sel.BASE_PATH.lstrip("/"))
        log.info("Opening %s", url)
        self.page.goto(url, wait_until="domcontentloaded")
        self._dismiss_cookies()

    def search_company(self, company: Company) -> None:
        term = company.primary_search_term
        log.info("Searching for %r", term)
        box = self._require(sel.SEARCH_INPUT, step="search")
        box.click()
        box.fill(term)

        submit = self._first_visible(sel.SEARCH_SUBMIT, timeout_ms=3000)
        if submit is not None:
            submit.click()
        else:
            # No explicit button found; pressing Enter is the common fallback.
            log.info("No search button matched; pressing Enter instead.")
            box.press("Enter")

        self._wait_network_idle()

    def build_map(self, company: Company) -> None:
        # If the site shows a list of results, click the first one. If the
        # search updates the map directly, there's nothing to click.
        result = self._first_visible(sel.RESULT_ITEM, timeout_ms=4000)
        if result is not None:
            log.info("Clicking first search result.")
            result.click()
            self._wait_network_idle()
        else:
            log.info("No result list to click; assuming the map updated directly.")

        # Wait for the map to actually render before we capture it.
        self._require(sel.MAP_READY, step="build")
        self._wait_network_idle()

    def capture(self, out_dir: Path) -> list[Artifact]:
        out_dir.mkdir(parents=True, exist_ok=True)
        artifacts: list[Artifact] = []

        png = out_dir / "map.png"
        map_el = self._first_visible(sel.MAP_READY, timeout_ms=3000)
        if map_el is not None:
            try:
                map_el.screenshot(path=str(png))
            except Exception as exc:
                log.warning("Map-element screenshot failed (%s); using full page.", exc)
                self.screenshot(png, full_page=True)
        else:
            self.screenshot(png, full_page=True)
        artifacts.append(Artifact(type="png", label="map screenshot", location=png.name))

        # The current URL is free to record and handy if it's a permalink.
        try:
            artifacts.append(Artifact(type="url", label="map page URL", location=self.page.url))
        except Exception:  # pragma: no cover
            pass

        log.info("Captured map -> %s", png)
        return artifacts

    # ---- internal helpers --------------------------------------------------

    def _dismiss_cookies(self) -> None:
        """Click a consent button if one shows up. Absence is fine."""
        btn = self._first_visible(sel.COOKIE_ACCEPT, timeout_ms=2500)
        if btn is not None:
            try:
                btn.click()
                log.info("Dismissed cookie/consent banner.")
            except Exception as exc:  # pragma: no cover
                log.debug("Cookie banner click failed (ignored): %s", exc)

    def _first_visible(self, candidates: list[str], timeout_ms: int) -> Locator | None:
        """Return the first selector that becomes visible, or None.

        The timeout budget is split across the candidates so a long list of
        fallbacks doesn't multiply the wait.
        """
        if not candidates:
            return None
        per = max(500, timeout_ms // len(candidates))
        for selector in candidates:
            loc = self.page.locator(selector).first
            try:
                loc.wait_for(state="visible", timeout=per)
                return loc
            except PWTimeout:
                continue
        return None

    def _require(self, candidates: list[str], step: str) -> Locator:
        """Like _first_visible but raises AdapterStepError if nothing matches."""
        loc = self._first_visible(candidates, timeout_ms=self.settings.default_timeout_ms)
        if loc is None:
            raise AdapterStepError(
                step,
                " | ".join(candidates),
                "none of the candidate selectors were found - the site may have "
                "changed; re-run calibration and update selectors.py",
            )
        return loc

    def _wait_network_idle(self) -> None:
        """Best-effort wait for the page to settle. Never fatal."""
        try:
            self.page.wait_for_load_state("networkidle", timeout=self.settings.default_timeout_ms)
        except PWTimeout:
            log.debug("networkidle wait timed out (continuing).")
