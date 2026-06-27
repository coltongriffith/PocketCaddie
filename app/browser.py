"""Playwright Chromium launch helper.

Launches the *preinstalled* Chromium via an explicit ``executable_path`` so
startup never depends on auto-discovery. We never call ``playwright install``;
the browser binary already exists at the configured path.
"""

from __future__ import annotations

import dataclasses
import logging
from pathlib import Path

from playwright.sync_api import Page, sync_playwright

from .config import Settings

log = logging.getLogger(__name__)

# A generous desktop viewport so maps render with room to breathe.
_VIEWPORT = {"width": 1600, "height": 1000}


class BrowserSession:
    """Owns a Playwright + browser + context + page lifecycle.

    Use ``start()`` to get a page and ``close()`` when done. The caller
    decides whether to keep it open (e.g. so the user can review the map).
    """

    def __init__(self, settings: Settings):
        self.settings = settings
        self._pw = None
        self.browser = None
        self.context = None
        self.page: Page | None = None

    def start(self) -> Page:
        self._pw = sync_playwright().start()

        launch_kwargs: dict = {
            "headless": self.settings.headless,
            # Safe defaults for running Chromium inside containers.
            "args": ["--no-sandbox", "--disable-dev-shm-usage"],
        }
        if self.settings.slowmo_ms:
            launch_kwargs["slow_mo"] = self.settings.slowmo_ms

        configured_path = (self.settings.chromium_path or "").strip()
        if configured_path:
            chromium_path = Path(configured_path)
            if chromium_path.exists():
                launch_kwargs["executable_path"] = str(chromium_path)
            else:
                log.warning(
                    "CHROMIUM_PATH=%s not found; using Playwright's auto-discovered browser instead.",
                    chromium_path,
                )
        # No CHROMIUM_PATH set: Playwright finds the browser installed via
        # `playwright install chromium` (or PLAYWRIGHT_BROWSERS_PATH).

        log.info("Launching Chromium (headless=%s)", self.settings.headless)
        self.browser = self._pw.chromium.launch(**launch_kwargs)
        self.context = self.browser.new_context(viewport=_VIEWPORT)
        self.context.set_default_timeout(self.settings.default_timeout_ms)
        self.context.set_default_navigation_timeout(self.settings.nav_timeout_ms)
        self.page = self.context.new_page()
        return self.page

    def close(self) -> None:
        for closeable in (self.context, self.browser):
            try:
                if closeable is not None:
                    closeable.close()
            except Exception as exc:  # pragma: no cover - best effort cleanup
                log.debug("Error closing browser resource: %s", exc)
        try:
            if self._pw is not None:
                self._pw.stop()
        except Exception as exc:  # pragma: no cover
            log.debug("Error stopping Playwright: %s", exc)
        self._pw = self.browser = self.context = self.page = None

    def __enter__(self) -> "BrowserSession":
        self.start()
        return self

    def __exit__(self, *exc) -> None:
        self.close()


def browser_check(settings: Settings) -> Path:
    """Launch the browser headless and screenshot a blank page.

    Proves the launch path works in this environment without needing the
    target site or a display. Returns the screenshot path.
    """
    smoke_dir = settings.outputs_dir / "_smoke"
    smoke_dir.mkdir(parents=True, exist_ok=True)

    # Force headless: this is a pure launch test and may run on a server
    # with no display.
    headless_settings = dataclasses.replace(settings, headless=True, slowmo_ms=0)
    session = BrowserSession(headless_settings)
    try:
        page = session.start()
        page.goto("about:blank")
        out = smoke_dir / "smoke.png"
        page.screenshot(path=str(out))
        log.info("Browser smoke test OK -> %s", out)
        return out
    finally:
        session.close()
