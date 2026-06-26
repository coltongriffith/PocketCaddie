"""All explorationmaps.com-specific strings live here.

==> THIS IS THE ONE FILE YOU EDIT AFTER LOOKING AT THE LIVE SITE. <==

Every value tagged ``# CALIBRATE`` is a best guess made WITHOUT seeing the
real page (the site blocks non-browser inspection). Capture the real ones
with Playwright codegen -- see tools/calibrate.md -- and paste them in here.
Nothing else in the codebase should need to change.

Selectors use Playwright syntax. Prefer robust, human-meaningful selectors
(roles, placeholder text, visible text) over brittle CSS where you can:
    https://playwright.dev/python/docs/locators

Each selector may be a list of fallbacks; the adapter tries them in order
and uses the first one that exists.
"""

from __future__ import annotations

# The landing page. Confirm the exact path you start from.
BASE_PATH = "/"  # CALIBRATE: e.g. "/" or "/map" or "/search"

# Cookie / consent banner accept button (optional; absence is not fatal).
COOKIE_ACCEPT = [  # CALIBRATE
    "button:has-text('Accept')",
    "button:has-text('Agree')",
    "button:has-text('Got it')",
    "[aria-label='Accept cookies']",
]

# The search box you type a company name into.
SEARCH_INPUT = [  # CALIBRATE
    "input[type='search']",
    "input[placeholder*='Search' i]",
    "input[name*='search' i]",
    "[role='searchbox']",
]

# How the search is submitted. If pressing Enter in the box works, the
# adapter falls back to that automatically when no button matches.
SEARCH_SUBMIT = [  # CALIBRATE
    "button[type='submit']",
    "button:has-text('Search')",
    "[aria-label='Search']",
]

# A search result item to click (first one is used). Leave as-is if the
# search updates the map directly with no result list to click.
RESULT_ITEM = [  # CALIBRATE
    ".search-result",
    "[data-result]",
    "li[role='option']",
]

# The element that signals the map has rendered (waited on before capture).
MAP_READY = [  # CALIBRATE
    "canvas",
    "#map",
    ".map-container",
    "[class*='map' i]",
]
