"""Command-line entry point.

Examples:
    python3 -m app.cli --list
    python3 -m app.cli --lookup "Northern"
    python3 -m app.cli --browser-check
    python3 -m app.cli --company "Northern Star Resources" --dry-run
    python3 -m app.cli --company "Northern Star Resources" --headed
"""

from __future__ import annotations

import argparse
import dataclasses
import sys

from .config import Settings, load_settings
from .logging_setup import configure_root


def _apply_overrides(settings: Settings, args: argparse.Namespace) -> Settings:
    changes = {}
    if args.headed:
        changes["headless"] = False
    if args.headless:
        changes["headless"] = True
    if args.no_keep_open:
        changes["keep_open"] = False
    return dataclasses.replace(settings, **changes) if changes else settings


def _cmd_list(settings: Settings) -> int:
    from .data_loader import CompanyStore

    store = CompanyStore.from_file(settings.companies_file)
    names = store.list_names()
    if not names:
        print("(no companies in data file)")
        return 1
    print(f"{len(names)} compan{'y' if len(names) == 1 else 'ies'}:")
    for name in names:
        print(f"  - {name}")
    return 0


def _cmd_lookup(settings: Settings, query: str) -> int:
    from .data_loader import CompanyNotFoundError, CompanyStore

    store = CompanyStore.from_file(settings.companies_file)
    try:
        company = store.find(query)
    except CompanyNotFoundError as exc:
        print(exc)
        return 1
    print(f"Match: {company.name}")
    if company.aliases:
        print(f"  aliases:      {', '.join(company.aliases)}")
    print(f"  search terms: {', '.join(company.search_terms)}")
    if company.hq_location:
        print(f"  HQ:           {company.hq_location}")
    if company.commodities:
        print(f"  commodities:  {', '.join(company.commodities)}")
    for site in company.sites:
        coords = f" ({site.lat}, {site.lon})" if site.lat is not None else ""
        print(f"  site:         {site.site_name} - {site.location}{coords}")
    if company.map_notes:
        print(f"  notes:        {company.map_notes}")
    return 0


def _cmd_browser_check(settings: Settings) -> int:
    from .browser import browser_check

    path = browser_check(settings)
    print(f"Browser launched OK. Screenshot saved to: {path}")
    return 0


def _cmd_calibrate(settings: Settings) -> int:
    """Open Playwright's codegen recorder against the site to capture selectors."""
    import os
    import subprocess

    env = dict(os.environ)
    env.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
    cmd = [sys.executable, "-m", "playwright", "codegen", settings.base_url, "--browser", "chromium"]
    print("Launching codegen recorder:", " ".join(cmd))
    print("Record yourself searching a company + building its map, then copy the")
    print("selectors into app/adapters/selectors.py. See tools/calibrate.md.")
    return subprocess.call(cmd, env=env)


def _cmd_run(settings: Settings, company: str, dry_run: bool) -> int:
    from .orchestrator import run_map_job

    held: dict = {}

    def printer(event):
        print(f"  [{event.stage:<8}] {event.status:<7} {event.message}")

    result = run_map_job(
        company,
        settings,
        progress_cb=printer,
        dry_run=dry_run,
        session_sink=lambda s: held.__setitem__("session", s),
    )
    print(f"\nRun {result.run_id}: {result.status.upper()}")
    if result.error:
        print(f"  error: {result.error}")
    for art in result.artifacts:
        print(f"  artifact ({art.type}): {art.location}")

    session = held.get("session")
    if session is not None:
        try:
            input("\nBrowser left open for review. Press Enter to close it… ")
        except (EOFError, KeyboardInterrupt):
            pass
        finally:
            session.close()
    return 0 if result.status == "succeeded" else 1


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="app.cli", description="explorationmaps.com map bot")
    p.add_argument("--list", action="store_true", help="list known companies and exit")
    p.add_argument("--lookup", metavar="QUERY", help="look up a company by name/alias")
    p.add_argument("--browser-check", action="store_true", help="launch Chromium and screenshot a blank page")
    p.add_argument("--calibrate", action="store_true", help="open Playwright codegen against the site to capture selectors")
    p.add_argument("--company", metavar="NAME", help="build a map for this company")
    p.add_argument("--dry-run", action="store_true", help="with --company: navigate only, skip search/build")
    p.add_argument("--headed", action="store_true", help="force a visible browser window")
    p.add_argument("--headless", action="store_true", help="force a hidden browser")
    p.add_argument("--no-keep-open", action="store_true", help="close the browser when done")
    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    settings = _apply_overrides(load_settings(), args)
    configure_root(settings.log_level)

    if args.list:
        return _cmd_list(settings)
    if args.lookup is not None:
        return _cmd_lookup(settings, args.lookup)
    if args.browser_check:
        return _cmd_browser_check(settings)
    if args.calibrate:
        return _cmd_calibrate(settings)
    if args.company is not None:
        return _cmd_run(settings, args.company, args.dry_run)

    build_parser().print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
